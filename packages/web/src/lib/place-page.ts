/** What a place-page address resolves to (#564 § 5), decided before anything renders (`lib/page-answer.ts`). */
import type { Lang } from "../site/pages.js";
import { isPlaceSlug, placePath, placesByName } from "../site/places.js";
import type { PlaceFragment } from "./place.js";
import { cachedPlaceIndex } from "./place-catalogue.js";
import { apiLangOf } from "../api/client.js";
import { openDeparturesSteps } from "./card-more.js";
import { CARDS_MIN_MS, placeFirstRender, type FirstRenderOptions } from "./place-first.js";
import { budgetLeft, pageBudgetMs, withinBudget } from "./page-budget.js";
import type { AskingRequest } from "./fuel-refresh.js";
import { lateCardsHtml } from "./late-reload.js";
import { LIMITER_PROBLEM, apiProblemsNow } from "./api-problems.js";
import { notePageLate } from "./page-timing.js";
import type { ApiCache, CachedAnswer } from "../api/cache.js";
import { lastReportedOf, movedOf, type NoPage, type PageAnswer } from "./page-answer.js";
import { SETTINGS } from "./settings.js";
import { currentAgentClass } from "./agent-class.js";
import { notAPerson } from "./degraded.js";

// the held place index lives beside its read (`place-catalogue.ts`), so the cards' own reads can take a key from it
export { cachedPlaceIndex, clearHeldPlaceIndex, warmPlaceIndex } from "./place-catalogue.js";

/**
 * #1166: when the cards were late or did not arrive, `place.html` is the placeholder the page's filler fetches
 * (`placeFill`) and `place.label` the place index's name. Such a page is never kept (`PlacePage.astro`: no-store).
 */
export type PlacePageAnswer = PageAnswer<{ readonly place: PlaceFragment; readonly slug: string }>;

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
  // a verified crawler's reads run as long as its budget, everybody else's to their own deadline (`withinBudget`)
  const within = (): number => Math.max(1, withinBudget({ timeoutMs: o.timeoutMs }, endsAt).timeoutMs);
  // the late cards' page waits for its name no longer than the reserve kept for it
  const nameWait = (): number => Math.max(1, Math.min(PLACE_INDEX_RESERVE_MS, left()));
  // #892: the address is the place's stored slug (`/de/place/koeln`); anything that is not one — a typed name
  // ("Köln", "frankfurt") — is no page; the 404 page offers the places of that name (#739).
  if (!isPlaceSlug(slug)) return withNear(lang, slug, o.index, within());
  const at = `slug:${slug}`;
  // The slug never moves: its overview names the place (GET /v1/places/{slug}/overview, the API's 404 the 404 page).
  // Its cards get the page's deadline and no longer: late (or failed) they are the late block, and the page loads
  // itself again once (`lib/late-reload.ts`).
  // Its fuel prices are asked by the page's own script (#564, #1065), as on every page with cards.
  const ask = askOf(o);
  // whoever keeps the answer waits for the cards as long as the budget lasts and gets no page without them
  if (o.request === undefined ? currentAgentClass() !== null : notAPerson(o.request.headers)) {
    const read = () => placeFirstRender(at, lang, { ...o, timeoutMs: within(), ...ask, deadlineMs: left(), endsAt, deferFailed: true });
    let r = await read();
    // a call ends at the API's own deadline, before a verified crawler's budget: what the first round kept makes the second a short one
    if (r.kind === "deferred" && !cardsRefused() && left() > CARDS_MIN_MS) r = await read();
    if (r.kind !== "deferred") return pageOf(lang, slug, o, r, within, endsAt);
    notePageLate(cardsRefused() ? "refused" : r.running ? "late" : "failed");
    return { state: "untold" };
  }
  // Too little left for the cards' least wait AND the name index: no cards read at all, the placeholder at once.
  if (left() < CARDS_MIN_MS + PLACE_INDEX_RESERVE_MS) return deferredPage(lang, slug, o, nameWait(), false);
  const cardsMs = Math.min(o.deadlineMs ?? PLACE_PAGE_CARDS_MS, left() - PLACE_INDEX_RESERVE_MS);
  const r = await placeFirstRender(at, lang, { ...o, timeoutMs: within(), ...ask, deadlineMs: cardsMs, endsAt, deferFailed: true });
  if (r.kind === "deferred") return deferredPage(lang, slug, o, nameWait(), r.running);
  return pageOf(lang, slug, o, r, within, endsAt);
}

/** The page of cards that came, or what the API said in their place. */
async function pageOf(lang: Lang, slug: string, o: Parameters<typeof resolvePlacePage>[2], r: Exclude<Awaited<ReturnType<typeof placeFirstRender>>, { kind: "deferred" }>, within: () => number, endsAt: number): Promise<PlacePageAnswer> {
  // Only the API's own word is one (#1224): anything else that is no place is not known to be none.
  if (r.kind === "missing" && r.told !== undefined) return r.told.state === "unknown" ? withNear(lang, slug, o.index, within()) : r.told;
  if (r.kind !== "place") return { state: "untold" };
  // #938 E1 without a script: a stop's departures steps the address asks for, opened in place (no address, no read)
  const html = await openDeparturesSteps(r.place.html, o.open, { cache: o.api, timeoutMs: within(), endsAt });
  return { state: "current", path: placePath(lang, slug), place: html === r.place.html ? r.place : { ...r.place, html }, slug };
}

/** What a place page's head is written from before its cards: the place's own read (its overview) alone. */
export type PlaceHead = { readonly label: string; readonly slug: string; readonly at: `slug:${string}` };

/**
 * A place page that streams: the head and the H1 from the place's own read (its overview, `GET /v1/places/{slug}/overview`,
 * the first read the cards make too — joined in the cache, never asked twice), the cards after, in the same answer.
 * Anything the overview does not decide alone — no slug, a 404 (the places of that name), a late or failed overview — is
 * `resolvePlacePage`'s whole answer, as before. A late or failed card read is that resolver's own placeholder (the
 * filler fetches it); its rejection is the page body's to log and show (`streamedBlock`).
 */
export async function resolvePlacePageStreamed(
  lang: Lang,
  slug: string,
  o: Parameters<typeof resolvePlacePage>[2],
): Promise<PageAnswer<{ readonly head: PlaceHead; readonly cards: Promise<PlaceFragment> }>> {
  const whole = async (): Promise<PageAnswer<{ readonly head: PlaceHead; readonly cards: Promise<PlaceFragment> }>> => {
    const a = await resolvePlacePage(lang, slug, o);
    return a.state === "current" ? { state: "current", path: a.path, head: { label: a.place.label, slug, at: `slug:${slug}` }, cards: Promise.resolve(a.place) } : a;
  };
  if (!isPlaceSlug(slug)) return whole();
  const endsAt = Math.min(Date.now() + Math.max(PLACE_PAGE_BUDGET_MS, pageBudgetMs()), o.endsAt ?? Number.POSITIVE_INFINITY);
  // the place's own read gets what the cards would leave for it: their least wait and the name's reserve stay theirs
  const ownMs = Math.max(1, Math.min(o.timeoutMs, budgetLeft(endsAt) - CARDS_MIN_MS - PLACE_INDEX_RESERVE_MS));
  const ov = await overviewOf(o.api, lang, slug, ownMs, true);
  if (ov.state !== "fresh" && ov.state !== "stale") return whole();
  const moved = movedOf(ov, "place", lang, { slug });
  if (moved !== null) return moved;
  const label = nameOf(ov);
  if (label === null) return whole();
  const head: PlaceHead = { label, slug, at: `slug:${slug}` };
  const cards = resolvePlacePage(lang, slug, o).then((a) => {
    if (a.state !== "current") throw new Error(`the place's cards answered ${a.state} after its overview named it`);
    return a.place;
  });
  // its failure is the page body's to log and show (`streamedBlock`): marked handled until the body awaits it
  cards.catch(() => undefined);
  return { state: "current", ...lastReportedOf(ov), path: placePath(lang, slug), head, cards, whole: cards };
}

async function deferredPage(lang: Lang, slug: string, o: { readonly api: ApiCache; readonly index: ApiCache }, waitMs: number, running: boolean): Promise<PlacePageAnswer> {
  // #1279: the place's name, so a small town's late cards are its page with the placeholder, never a 503: its overview's
  // (the cards' own first read, joined in the cache — no second request) or the place index's (held from the process's
  // first request, `warmPlaceIndex`). A cold process never waits for the whole index: both get the reserve alone.
  const name = await firstName([overviewOf(o.api, lang, slug, waitMs).then(nameOf), cachedPlaceIndex(o.index, waitMs).then((ix) => ix?.find((e) => e.slug === slug)?.name)]);
  if (name === null) return { state: "untold" };
  return { state: "current", path: placePath(lang, slug), place: latePlace(lang, slug, name, running), slug };
}

/**
 * A person's page without its cards (owner 2026-12-22): it loads itself again, once, and the server composes it whole;
 * the filler fills no place page (`lib/late-reload.ts`). Only cards whose read was still running when the page stopped
 * waiting are worth that reload (its answer is kept); cards that were refused, that failed, or that were never asked (no
 * budget left for them) are not asked again by it. A refusal on any read of the page counts: no reload into an API that
 * is refusing. The page's line (`page_timing`) says which it was.
 */
function latePlace(lang: Lang, slug: string, name: string, running: boolean): PlaceFragment {
  const reason = cardsRefused() ? "refused" : running ? "late" : "failed";
  notePageLate(reason);
  return { html: lateCardsHtml(lang, placePath(lang, slug), reason), at: `slug:${slug}`, label: name, point: false, slug };
}

/** The place's overview (`GET /v1/places/{slug}/overview`), the cards' own lookup. `first`: the page's own read, in the cache's first lane, as the cards' is (`slugCardsFromApi`). */
const overviewOf = (api: ApiCache, lang: Lang, slug: string, timeoutMs: number, first = false): Promise<CachedAnswer<unknown>> =>
  api.get<unknown>("/v1/places/{placeId}/overview", { placeId: slug }, { apiLang: apiLangOf(lang), timeoutMs, ...(first ? { first: true } : {}) });

/** The place's name from its overview; null when it names none. */
function nameOf(ov: CachedAnswer<unknown>): string | null {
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

/**
 * No place at the address, with the places its name may mean (#739), never the address itself. Without the index only a
 * slug, which the API has denied by then, is known to be none: a typed name or an old key may name a place, untold.
 */
export async function withNear(lang: Lang, asked: string, cache: ApiCache, timeoutMs: number): Promise<Extract<NoPage, { state: "unknown" | "untold" }>> {
  const index = await cachedPlaceIndex(cache, timeoutMs);
  if (index === null && !isPlaceSlug(asked)) return { state: "untold" };
  const found = placesByName(index ?? [], asked).filter((e) => e.slug !== asked);
  return { state: "unknown", near: found.map((e) => ({ name: e.name, path: placePath(lang, e.slug) })) };
}
