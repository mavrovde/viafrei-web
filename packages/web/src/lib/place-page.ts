/**
 * What a place-page address resolves to (#564 § 5), decided before anything
 * renders — Astro lets only a PAGE answer with a redirect or a rewrite, so the
 * two page files call this and act on it.
 */
import type { Lang } from "../site/pages.js";
import { isPlaceSlug, placePath, placesByName } from "../site/places.js";
import type { PlaceFragment } from "./place.js";
import { readPlaceIndex, type PlaceIndexEntry } from "./place-catalogue.js";
import { apiLangOf } from "../api/client.js";
import { sitemapApiCache } from "./sitemap-api.js";
import { withDeadline } from "./fill.js";
import { openDeparturesSteps } from "./card-more.js";
import { CARDS_MIN_MS, placeCardsPlaceholder, placeFirstRender, type FirstRenderOptions } from "./place-first.js";
import { budgetLeft, pageBudgetMs } from "./page-budget.js";
import type { AskingRequest } from "./fuel-refresh.js";
import { esc } from "@viafrei/design";
import { t } from "../i18n/index.js";
import type { ApiCache } from "../api/cache.js";
import { SETTINGS } from "./settings.js";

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
/** The whole index's own read deadline (the places sitemap's: it lists every Gemeinde). */
const PLACE_INDEX_READ_MS = SETTINGS.sitemapPlacesIndexTimeoutMs;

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
  // Its cards get the page's deadline and no longer: late (or failed) they are the placeholder the filler fetches.
  // Its fuel prices are asked by the page's own script (#564, #1065), as on every page with cards.
  const ask = { how: "page" as const, request: o.request ?? { method: "HEAD", headers: { get: () => null } }, ...(o.ev === undefined ? {} : { ev: o.ev }) };
  // Too little left for the cards' least wait AND the name index: no cards read at all, the placeholder at once.
  if (left() < CARDS_MIN_MS + PLACE_INDEX_RESERVE_MS) return deferredPage(lang, slug, placeCardsPlaceholder(at, lang, ask), o, nameWait());
  const cardsMs = Math.min(o.deadlineMs ?? PLACE_PAGE_CARDS_MS, left() - PLACE_INDEX_RESERVE_MS);
  const r = await placeFirstRender(at, lang, { ...o, timeoutMs: within(), ...ask, deadlineMs: cardsMs, endsAt, deferFailed: true });
  if (r.kind === "deferred") return deferredPage(lang, slug, r.html, o, nameWait());
  // Only the API's own 404 is a 404 (#1224): anything else that is no place is not known to be none.
  if (r.kind === "missing") return byName(lang, slug, o.index, within());
  if (r.kind !== "place") return { kind: "unavailable" };
  // #938 E1 without a script: a stop's departures steps the address asks for, opened in place (no address, no read)
  const html = await openDeparturesSteps(r.place.html, o.open, { cache: o.api, timeoutMs: within() });
  return { kind: "page", place: html === r.place.html ? r.place : { ...r.place, html }, slug };
}

async function deferredPage(lang: Lang, slug: string, placeholder: string, o: { readonly api: ApiCache; readonly index: ApiCache }, waitMs: number): Promise<PlacePageAnswer> {
  // #1279: the place's name, so a small town's late cards are its page with the placeholder, never a 503: its overview's
  // (the cards' own first read, joined in the cache — no second request) or the place index's (held from the process's
  // first request, `warmPlaceIndex`). A cold process never waits for the whole index: both get the reserve alone.
  const name = await firstName([overviewName(o.api, lang, slug, waitMs), cachedPlaceIndex(o.index, waitMs).then((ix) => ix?.find((e) => e.slug === slug)?.name)]);
  if (name === null) return { kind: "unavailable" };
  const path = placePath(lang, slug);
  // Inside the placeholder's frame, so the filler's swap takes it away with the frame.
  const retry = `<noscript><p class="place-fill__note"><a href="${path}">${esc(t(lang, "place.reloadCards"))}</a></p></noscript>`;
  const html = placeholder.endsWith("</div>") ? `${placeholder.slice(0, -"</div>".length)}${retry}</div>` : `${placeholder}${retry}`;
  return { kind: "page", place: { html, at: `slug:${slug}`, label: name, point: false, slug }, slug };
}

/**
 * How long the shell keeps the digest's place index for the name lookup
 * (#739). The index changes when the gazetteer is reloaded, a few times a
 * year; ten minutes bounds a burst of guessed addresses to one digest read and
 * puts a reload on the site within ten minutes.
 */
/** The place's name from its overview (`GET /v1/places/{slug}/overview`, the cards' own lookup); null when not in time. */
async function overviewName(api: ApiCache, lang: Lang, slug: string, timeoutMs: number): Promise<string | null> {
  const ov = await api.get<unknown>("/v1/places/{placeId}/overview", { placeId: slug }, { apiLang: apiLangOf(lang), timeoutMs });
  if (ov.state !== "fresh" && ov.state !== "stale") return null;
  const d = ov.envelope.data;
  const place = typeof d === "object" && d !== null ? (d as { readonly place?: unknown }).place : undefined;
  const name = typeof place === "object" && place !== null ? (place as { readonly name?: unknown }).name : undefined;
  return typeof name === "string" && name.trim() !== "" ? name.trim() : null;
}

/** Per cache (one per API origin): the last whole place index read, and the read under way (one at a time). */
type HeldIndex = { entries: readonly PlaceIndexEntry[] | null; read: Promise<readonly PlaceIndexEntry[] | null> | null };
let held = new WeakMap<ApiCache, HeldIndex>();
/** The API origin whose index `warmPlaceIndex` has asked. */
let indexWarmed: string | null = null;

/** One read of the whole index at a time, with the index's own long deadline; a whole answer replaces the held one. */
function refreshPlaceIndex(index: ApiCache): { readonly h: HeldIndex; readonly read: Promise<readonly PlaceIndexEntry[] | null> } {
  let h = held.get(index);
  if (h === undefined) {
    h = { entries: null, read: null };
    held.set(index, h);
  }
  const box = h;
  box.read ??= readPlaceIndex(index, PLACE_INDEX_READ_MS)
    .then((entries) => {
      if (entries !== null) box.entries = entries;
      return box.entries;
    })
    .finally(() => {
      box.read = null;
    });
  return { h: box, read: box.read };
}

/**
 * Every place page with its name and key (`lib/place-catalogue.ts`). Each call asks the catalogue again in the
 * background (its cache rule decides whether that reaches the API), so the index stays fresh; a process that holds
 * one answers with it at once, a cold one waits for the read under way, `timeoutMs` at most when given.
 */
export async function cachedPlaceIndex(index: ApiCache, timeoutMs?: number): Promise<readonly PlaceIndexEntry[] | null> {
  const { h, read } = refreshPlaceIndex(index);
  if (h.entries !== null) return h.entries;
  return timeoutMs === undefined ? read : withDeadline(read, timeoutMs, null);
}

/**
 * Asks the place index once per process, from its first request (as `warmExitCatalogue` the exit list): a cold
 * replica's first late place page then finds the index held, never a 50 000-place read inside a page's budget.
 */
export function warmPlaceIndex(apiUrl: string): void {
  if (indexWarmed === apiUrl) return;
  indexWarmed = apiUrl;
  void refreshPlaceIndex(sitemapApiCache(apiUrl)).read;
}

/** Forget the held indexes and the warm-up (tests: each starts from an empty process). */
export function clearHeldPlaceIndex(): void {
  held = new WeakMap();
  indexWarmed = null;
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
