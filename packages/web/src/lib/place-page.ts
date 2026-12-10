/**
 * What a place-page address resolves to (#564 § 5), decided before anything
 * renders — Astro lets only a PAGE answer with a redirect or a rewrite, so the
 * two page files call this and act on it.
 */
import type { Lang } from "../site/pages.js";
import { isPlaceSlug, placePath, placesByName } from "../site/places.js";
import type { PlaceFragment } from "./place.js";
import { readPlaceIndex, type PlaceIndexEntry } from "./place-catalogue.js";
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
  // #892: the address is the place's stored slug (`/de/place/koeln`); anything that is not one — a typed name
  // ("Köln", "frankfurt") — is the name lookup of #739.
  if (!isPlaceSlug(slug)) return byName(lang, slug, o.index, within());
  const at = `slug:${slug}`;
  // The slug never moves: its overview names the place (GET /v1/places/{slug}/overview, the API's 404 the 404 page).
  // Its cards get the page's deadline and no longer: late (or failed) they are the placeholder the filler fetches.
  // Its fuel prices are asked by the page's own script (#564, #1065), as on every page with cards.
  const ask = { how: "page" as const, request: o.request ?? { method: "HEAD", headers: { get: () => null } }, ...(o.ev === undefined ? {} : { ev: o.ev }) };
  // Too little left for the cards' least wait AND the name index: no cards read at all, the placeholder at once.
  if (left() < CARDS_MIN_MS + PLACE_INDEX_RESERVE_MS) return deferredPage(lang, slug, placeCardsPlaceholder(at, lang, ask), o.index, within());
  const cardsMs = Math.min(o.deadlineMs ?? PLACE_PAGE_CARDS_MS, left() - PLACE_INDEX_RESERVE_MS);
  const r = await placeFirstRender(at, lang, { ...o, timeoutMs: within(), ...ask, deadlineMs: cardsMs, endsAt, deferFailed: true });
  if (r.kind === "deferred") return deferredPage(lang, slug, r.html, o.index, within());
  // Only the API's own 404 is a 404 (#1224): anything else that is no place is not known to be none.
  if (r.kind === "missing") return byName(lang, slug, o.index, within());
  if (r.kind !== "place") return { kind: "unavailable" };
  return { kind: "page", place: r.place, slug };
}

async function deferredPage(lang: Lang, slug: string, placeholder: string, index: ApiCache, timeoutMs: number): Promise<PlacePageAnswer> {
  // #1279: the name the place index gives (every Gemeinde, Release A `min_population=0`), so a small town's late cards
  // are its page with the placeholder, never a 503.
  const name = (await cachedPlaceIndex(index, timeoutMs))?.find((e) => e.slug === slug)?.name;
  if (name === undefined || name === "") return { kind: "unavailable" };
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
/** Every place page with its name and key (`lib/place-catalogue.ts`), kept by the catalogue's cache rule. */
export async function cachedPlaceIndex(index: ApiCache, timeoutMs?: number): Promise<readonly PlaceIndexEntry[] | null> {
  return readPlaceIndex(index, timeoutMs);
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
