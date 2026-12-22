/**
 * What a place-page address resolves to (#564 § 5), decided before anything
 * renders — Astro lets only a PAGE answer with a redirect or a rewrite, so the
 * two page files call this and act on it.
 */
import type { Lang } from "../site/pages.js";
import { isPlaceSlug, placePath, placesByName } from "../site/places.js";
import type { PlaceFragment } from "./place.js";
import { cachedPlaceIndex } from "./place-catalogue.js";
import { apiLangOf } from "../api/client.js";
import { openDeparturesSteps } from "./card-more.js";
import { CARDS_MIN_MS, placeCardsPlaceholder, placeFirstRender, type FirstRenderOptions } from "./place-first.js";
import { budgetLeft, pageBudgetMs } from "./page-budget.js";
import type { AskingRequest } from "./fuel-refresh.js";
import { esc } from "@viafrei/design";
import { lateCardsHtml } from "./late-reload.js";
import { LIMITER_PROBLEM, apiProblemsNow } from "./api-problems.js";
import { notePageLate } from "./page-timing.js";
import { t } from "../i18n/index.js";
import type { ApiCache } from "../api/cache.js";
import { readSetting, SETTINGS } from "./settings.js";
import { currentAgentClass } from "./agent-class.js";
import { BLOCKS_COPY } from "../blocks/copy.js";

// the held place index lives beside its read (`place-catalogue.ts`), so the cards' own reads can take a key from it
export { cachedPlaceIndex, clearHeldPlaceIndex, warmPlaceIndex } from "./place-catalogue.js";

export type PlacePageAnswer =
  | { readonly kind: "missing" }
  /** The place could not be identified (the slug's key did not arrive in time): a 503, never a 404 that would tell an index the place is gone. */
  | { readonly kind: "unavailable" }
  /** `temporary`: a name-only match (#739), a 302, because a second place of that name may join the index later and a cached 301 would hide the choice for ever. */
  | { readonly kind: "redirect"; readonly to: `/${string}`; readonly temporary?: true }
  /** A name alone that several place pages carry (#739): the 404 page lists them, in the page's language. */
  | { readonly kind: "choice"; readonly options: readonly { readonly name: string; readonly path: `/${string}` }[] }
  /**
   * #1166: when the cards were late or did not arrive, `place.html` is the placeholder the page's filler fetches
   * (`placeFill`) and `place.label` the place index's name. Such a page is never kept (`PlacePage.astro`: no-store).
   */
  | { readonly kind: "page"; readonly place: PlaceFragment; readonly slug: string };

/**
 * #1166 (owner 2026-10-26: no visitor waits above two seconds): the most a place page waits on the digest in all —
 * the slug's key, the cards, and when the cards are late the place index's name. A late digest is a page whose
 * cards load in the browser, never a page that waits; only a place that cannot be identified in time is a 503.
 */
export const PLACE_PAGE_BUDGET_MS = SETTINGS.placePageBudgetMs;
/** How long a place page's first render waits for its cards before it renders them as loading (#1166). */
export const PLACE_PAGE_CARDS_MS = SETTINGS.placePageCardsMs;
/** The part of the budget kept for the name index when the cards are late (the digest holds it in memory: no pool). */
const PLACE_INDEX_RESERVE_MS = SETTINGS.placeIndexReserveMs;

/**
 * Behind a switch that is OFF by default (`WEB_PLACE_PAGE_CARDS_LATER` 0: every document waits for its cards, as before).
 * With it on (owner 2026-12-22), a place page's cards are read in the BROWSER for everyone but a verified search engine or AI
 * assistant, as an object page's are since 2026-12-21 (`lib/place-cards-later.ts` `cardsLater`: the same decision, the
 * request's class `search` keeps the cards in its document). The document then waits for the place's own read alone
 * (its overview: the name, the head) and carries the cards' placeholder, which the page's filler fetches whole from
 * `/fragment/place`, the road a place page's late cards have taken since #1166 (`placeFill`). Before, every place page
 * waited `PLACE_PAGE_CARDS_MS` for its cards and three in four answered the placeholder anyway (prod 2026-12-22: 76 %
 * of place pages ended at 1,250 to 1,750 ms). Read per request (`readSetting`), so the switch is the process
 * environment's at that moment.
 *
 * Why it is off (the browser round of 2026-12-22): the filler was built for the rare late render, and the page it
 * leaves is not the whole page: the first block the layout lifts under the H1 (the lamp, the sentence, the jump
 * links) stays inside the filled section, the desktop fold does not run on the filled cards, the visitor's own place
 * pill is renamed to the page's town (`vf:filled`), and a reader without script gets no cards and no Ampel.
 *
 * Only a page whose overview named the place takes this road (`resolvePlacePageStreamed`). An overview that is late,
 * failed or a 404 is `resolvePlacePage`'s to answer, as before: the 404 page, the name lookup, or the late placeholder.
 */
export const placeCardsInBrowser = (): boolean => readSetting("placePageCardsLater", process.env) === 1 && currentAgentClass() !== "search";

/** Whether a read of this request was refused: by the API (a 429 or a 503) or by the site's own limiter (no permit). */
function cardsRefused(): boolean {
  const seen = apiProblemsNow();
  return seen !== undefined && Object.keys(seen).some((k) => k === LIMITER_PROBLEM || k.startsWith("429 ") || k.startsWith("503 "));
}

/** What a place page's cards are asked with, by its document and by its placeholder's fill. */
const askOf = (o: { readonly request?: AskingRequest; readonly ev?: string }) => ({ how: "page" as const, request: o.request ?? { method: "HEAD", headers: { get: () => null } }, ...(o.ev === undefined ? {} : { ev: o.ev }) });

export async function resolvePlacePage(
  lang: Lang,
  slug: string,
  o: FirstRenderOptions & { readonly index: ApiCache; readonly request?: AskingRequest; readonly open?: string | null; readonly ev?: string },
): Promise<PlacePageAnswer> {
  // #1166: ONE deadline for the whole resolve — the page's own two seconds, or less when the request's budget
  // (`o.endsAt`, `lib/page-budget.ts`: a legacy lookup before it) ends first. Every read below gets what is left of it.
  // #1310 A2: a verified crawler's resolve gets its own budget (`pageBudgetMs`, eight seconds).
  const endsAt = Math.min(Date.now() + Math.max(PLACE_PAGE_BUDGET_MS, pageBudgetMs()), o.endsAt ?? Number.POSITIVE_INFINITY);
  const left = (): number => budgetLeft(endsAt);
  const within = (): number => Math.max(1, Math.min(o.timeoutMs, left()));
  // the late cards' page waits for its name no longer than the reserve kept for it
  const nameWait = (): number => Math.max(1, Math.min(PLACE_INDEX_RESERVE_MS, left()));
  // #892: the address is the place's stored slug (`/de/place/koeln`); anything that is not one — a typed name
  // ("Köln", "frankfurt") — is the name lookup of #739.
  if (!isPlaceSlug(slug)) return byName(lang, slug, o.index, within());
  const at = `slug:${slug}`;
  // The slug never moves: its overview names the place (GET /v1/places/{slug}/overview, the API's 404 the 404 page).
  // Its cards get the page's deadline and no longer: late (or failed) they are the late block, and the page loads
  // itself again once (`lib/late-reload.ts`); a verified crawler's are the placeholder it had before.
  // Its fuel prices are asked by the page's own script (#564, #1065), as on every page with cards.
  const ask = askOf(o);
  // Too little left for the cards' least wait AND the name index: no cards read at all, the placeholder at once.
  if (left() < CARDS_MIN_MS + PLACE_INDEX_RESERVE_MS) return deferredPage(lang, slug, placeCardsPlaceholder(at, lang, ask), o, nameWait(), false);
  const cardsMs = Math.min(o.deadlineMs ?? PLACE_PAGE_CARDS_MS, left() - PLACE_INDEX_RESERVE_MS);
  const r = await placeFirstRender(at, lang, { ...o, timeoutMs: within(), ...ask, deadlineMs: cardsMs, endsAt, deferFailed: true });
  if (r.kind === "deferred") return deferredPage(lang, slug, r.html, o, nameWait(), r.running);
  // Only the API's own 404 is a 404 (#1224): anything else that is no place is not known to be none.
  if (r.kind === "missing") return byName(lang, slug, o.index, within());
  if (r.kind !== "place") return { kind: "unavailable" };
  // #938 E1 without a script: a stop's departures steps the address asks for, opened in place (no address, no read)
  const html = await openDeparturesSteps(r.place.html, o.open, { cache: o.api, timeoutMs: within(), endsAt });
  return { kind: "page", place: html === r.place.html ? r.place : { ...r.place, html }, slug };
}

/** What a place page's head is written from before its cards: the place's own read (its overview) alone. */
export type PlaceHead = { readonly label: string; readonly slug: string; readonly at: `slug:${string}` };

/**
 * A place page that streams: the head and the H1 from the place's own read (its overview, `GET /v1/places/{slug}/overview`,
 * the first read the cards make too — joined in the cache, never asked twice), the cards after, in the same answer.
 * Anything the overview does not decide alone — no slug, a 404 (the name lookup), a late or failed overview — is
 * `resolvePlacePage`'s whole answer, as before. A late or failed card read is that resolver's own placeholder (the
 * filler fetches it); its rejection is the page body's to log and show (`streamedBlock`).
 */
export async function resolvePlacePageStreamed(
  lang: Lang,
  slug: string,
  o: Parameters<typeof resolvePlacePage>[2],
): Promise<PlacePageAnswer | { readonly kind: "streamed"; readonly head: PlaceHead; readonly cards: Promise<PlaceFragment> }> {
  if (!isPlaceSlug(slug)) return resolvePlacePage(lang, slug, o);
  const endsAt = Math.min(Date.now() + Math.max(PLACE_PAGE_BUDGET_MS, pageBudgetMs()), o.endsAt ?? Number.POSITIVE_INFINITY);
  // the place's own read gets what the cards would leave for it: their least wait and the name's reserve stay theirs
  const ownMs = Math.max(1, Math.min(o.timeoutMs, budgetLeft(endsAt) - CARDS_MIN_MS - PLACE_INDEX_RESERVE_MS));
  const label = await overviewName(o.api, lang, slug, ownMs, true);
  if (label === null) return resolvePlacePage(lang, slug, o);
  const head: PlaceHead = { label, slug, at: `slug:${slug}` };
  // a person's page: no card is read for the document; its placeholder asks them (`placeCardsInBrowser`)
  if (placeCardsInBrowser()) return { kind: "streamed", head, cards: Promise.resolve(placeholderPlace(lang, slug, label, placeCardsPlaceholder(head.at, lang, askOf(o)), "script")) };
  const cards = resolvePlacePage(lang, slug, o).then((a) => {
    if (a.kind !== "page") throw new Error(`the place's cards answered ${a.kind} after its overview named it`);
    return a.place;
  });
  // its failure is the page body's to log and show (`streamedBlock`): marked handled until the body awaits it
  cards.catch(() => undefined);
  return { kind: "streamed", head, cards };
}

async function deferredPage(lang: Lang, slug: string, placeholder: string, o: { readonly api: ApiCache; readonly index: ApiCache }, waitMs: number, running: boolean): Promise<PlacePageAnswer> {
  // #1279: the place's name, so a small town's late cards are its page with the placeholder, never a 503: its overview's
  // (the cards' own first read, joined in the cache — no second request) or the place index's (held from the process's
  // first request, `warmPlaceIndex`). A cold process never waits for the whole index: both get the reserve alone.
  const name = await firstName([overviewName(o.api, lang, slug, waitMs), cachedPlaceIndex(o.index, waitMs).then((ix) => ix?.find((e) => e.slug === slug)?.name)]);
  if (name === null) return { kind: "unavailable" };
  return { kind: "page", place: placeholderPlace(lang, slug, name, placeholder, "reload", running), slug };
}

/**
 * A place's cards as their placeholder. What a reader without script is told stands inside the placeholder's frame, so
 * the filler's swap takes it away with the frame: `reload`, cards that were late, a link to load the page again (it may
 * have them then); `script`, cards read in the browser alone (`placeCardsInBrowser`), the sentence an object page's
 * card frames say (`laterNoScript`), since loading the page again would bring the same placeholder.
 */
function placeholderPlace(lang: Lang, slug: string, name: string, placeholder: string, without: "reload" | "script", running = false): PlaceFragment {
  // Late cards (owner 2026-12-22): the page loads itself again, once, and the server composes it whole; the filler no
  // longer fills a place page (`lib/late-reload.ts`). A verified crawler's answer stays as it was: it runs no script,
  // and its placeholder is the one its own retry and answer were built around.
  // why the page has no cards, for its line (`page_timing`): a verified crawler's too
  const reason = without !== "reload" ? null : cardsRefused() ? "refused" : running ? "late" : "failed";
  if (reason !== null) notePageLate(reason);
  if (reason !== null && currentAgentClass() !== "search") {
    // only cards whose read was still running when the page stopped waiting are worth the page's one reload (its
    // answer is kept); cards that were refused, that failed, or that were never asked (no budget left for them) are not
    // asked again by it. A refusal on any read of the page counts: no reload into an API that is refusing. The page's
    // line says which it was
    return { html: lateCardsHtml(lang, placePath(lang, slug), reason), at: `slug:${slug}`, label: name, point: false, slug };
  }
  const note = without === "reload" ? `<a href="${placePath(lang, slug)}">${esc(t(lang, "place.reloadCards"))}</a>` : esc(BLOCKS_COPY[lang].place.laterNoScript);
  const noScript = `<noscript><p class="place-fill__note">${note}</p></noscript>`;
  const html = placeholder.endsWith("</div>") ? `${placeholder.slice(0, -"</div>".length)}${noScript}</div>` : `${placeholder}${noScript}`;
  return { html, at: `slug:${slug}`, label: name, point: false, slug };
}

/** The place's name from its overview (`GET /v1/places/{slug}/overview`, the cards' own lookup); null when not in time. */
async function overviewName(api: ApiCache, lang: Lang, slug: string, timeoutMs: number, first = false): Promise<string | null> {
  // `first`: the page's own read, in the cache's first lane, as the cards' own lookup of it is (`slugCardsFromApi`)
  const ov = await api.get<unknown>("/v1/places/{placeId}/overview", { placeId: slug }, { apiLang: apiLangOf(lang), timeoutMs, ...(first ? { first: true } : {}) });
  if (ov.state !== "fresh" && ov.state !== "stale") return null;
  const d = ov.envelope.data;
  const place = typeof d === "object" && d !== null ? (d as { readonly place?: unknown }).place : undefined;
  const name = typeof place === "object" && place !== null ? (place as { readonly name?: unknown }).name : undefined;
  return typeof name === "string" && name.trim() !== "" ? name.trim() : null;
}

/** The first of the names that is one; null when none is. */
function firstName(names: readonly Promise<string | null | undefined>[]): Promise<string | null> {
  return new Promise((resolve) => {
    let left = names.length;
    for (const n of names) {
      void n.then(
        (x) => {
          if (typeof x === "string" && x !== "") resolve(x);
          else if (--left === 0) resolve(null);
        },
        () => {
          if (--left === 0) resolve(null);
        },
      );
    }
  });
}

async function byName(lang: Lang, asked: string, cache: ApiCache, timeoutMs: number): Promise<PlacePageAnswer> {
  const index = await cachedPlaceIndex(cache, timeoutMs);
  if (index === null) return { kind: "unavailable" };
  const found = placesByName(index, asked);
  if (found.length === 0) return { kind: "missing" };
  // The one match IS the address asked (a slug the digest no longer answers for): a 404, never a redirect to itself.
  if (found.length === 1 && found[0]!.slug === asked) return { kind: "missing" };
  if (found.length === 1) return { kind: "redirect", to: placePath(lang, found[0]!.slug), temporary: true };
  return { kind: "choice", options: found.map((e) => ({ name: e.name, path: placePath(lang, e.slug) })) };
}
