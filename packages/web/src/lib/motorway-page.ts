/**
 * What a motorway address resolves to (#715), decided before anything renders
 * — Astro lets only a PAGE answer with a redirect, so the route files call this.
 *
 * NO 404 on a motorway address (owner 2026-10-14):
 *   - the canonical address (`/de/autobahn/a7`, `/en/autobahn/a7`, #892) → the page;
 *   - a spelling of a motorway number (`A 3`, `a03`, `BAB3`, `A7` in capitals)
 *     → 301 to the canonical address;
 *   - a motorway the API does not hold and anything that is not a motorway
 *     number → 301 to the index;
 *   - the API not answering → 503, never a redirect that would tell an
 *     index the page has moved.
 *
 * Every page reads viafrei-api alone (the main app's digest path is gone).
 */
import type { Lang } from "../site/pages.js";
import { canonicalMotorway, motorwayExitPath, motorwayPath, motorwaySlug } from "../site/motorways.js";
import type { ApiCache } from "../api/cache.js";
import { fetchMotorwayIndexFromApi, indexQueryOf } from "../blocks/motorway-index.js";
import { fetchMotorwayPageStreamed } from "../blocks/motorway-page.js";
import { readBlock } from "../blocks/common.js";
import { LOCATION_PATH } from "../blocks/charging-page.js";
import { PLACE_CARDS_BUNDLE, placeCardsArea, readObjectCardsBundle } from "../blocks/place-cards.js";
import { cardsLater, cardsLaterArea } from "./place-cards-later.js";
import { gemeindeOf } from "../blocks/place-fuel.js";
import { pathFor } from "../site/pages.js";
import { chargingAskOf, MOTORWAY_PAGER_PAGES_MAX } from "../blocks/motorway-pager.js";
import { cardOpenOf, type CardPaging } from "../blocks/motorway-card-pager.js";
import { chargingFilterOf } from "../blocks/charging-filter-bar.js";
import { CHARGING_FILTER_KEYS } from "./charging-filter.js";
import { MOTORWAY_FILTER_KINDS } from "./motorway-filter.js";
import { EXIT_SEGMENT, MOTORWAY_LAYERS, motorwayIndexChoice, motorwaySearchText, motorwayViewQuery } from "./motorway.js";
import { segmentsAsk } from "./motorway-choice.js";
import type { ObjectArea } from "./object-area.js";
import { exitVerdict } from "./sitemap-api.js";
import { notAPerson } from "./degraded.js";


export type MotorwayPageAnswer =
  | { readonly kind: "unavailable" }
  /** `status` (#892): 301 for an address that moved, 303 for the filter form's submission, whose answer is the stretch's own address. */
  | { readonly kind: "redirect"; readonly to: `/${string}`; readonly status?: 301 | 303 }
  | {
      readonly kind: "page";
      readonly road: string;
      readonly html: string;
      readonly variant: boolean;
      readonly path: `/${string}`;
      /** #1188: an exit page's "In der Nähe" — the cards around its junction; absent on every other view. */
      readonly area?: ObjectArea;
    };

/** A motorway page's parts that rest on its cards' reads: the fragment with every card, an exit page's place cards. */
export type MotorwayLate = { readonly html: string; readonly area?: ObjectArea };

/**
 * A motorway page whose status and head were decided by its own reads (`fetchMotorwayPageStreamed`): `head` the fragment
 * written from them alone (its root's title, description, robots and exit, and its lead, are the whole page's), `late`
 * the whole fragment and an exit page's place cards once read, written after the head and the H1 have left.
 */
export type MotorwayStreamAnswer =
  | Exclude<MotorwayPageAnswer, { kind: "page" }>
  | { readonly kind: "page"; readonly road: string; readonly head: string; readonly variant: boolean; readonly path: `/${string}`; readonly late: Promise<MotorwayLate>; /** An exit page whose exit list nobody has read yet (`exitVerdict`: unknown). */ readonly undecided?: true };

/**
 * Whether this answer is an exit page nobody can call listed or not yet, asked by a client that is no person: the route
 * answers it as a page whose own read failed (`unavailableAnswer`: the 503 with `Retry-After`, "come back, keep what
 * you indexed", or the copy a verified crawler was last served). A person gets the page, with no robots mark. An
 * address with a query is a variant, noindex whatever the list says, so it waits for no verdict.
 */
export const exitUndecidedFor = (a: MotorwayStreamAnswer, headers: Headers): boolean => a.kind === "page" && a.undecided === true && !a.variant && notAPerson(headers);

/** Its failure is the page body's to log and show (`streamedBlock`): marked handled until the body awaits it. */
function handled<T>(p: Promise<T>): Promise<T> {
  p.catch(() => undefined);
  return p;
}

/** The pure half: which canonical road an address names, or the index. */
export function motorwayAddress(lang: Lang, raw: string): { readonly kind: "canonical"; readonly road: string } | { readonly kind: "redirect"; readonly to: `/${string}` } {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = "";
  }
  const road = canonicalMotorway(decoded);
  if (road === null) return { kind: "redirect", to: pathFor("motorways", lang) };
  if (raw !== motorwaySlug(road)) return { kind: "redirect", to: motorwayPath(lang, road) };
  return { kind: "canonical", road };
}

/**
 * `rest` (#892): the path below the road (`nesselwang-to-kempten`,
 * `nesselwang-to-kempten/towards-wuerzburg`, `exit-138-nesselwang`) — the
 * stretch and the direction are PAGES. `params`: the address's query — the
 * form's fields, answered with a 303 to the stretch's path, and the layers,
 * which stay a query (#716: a layer choice is never kept and is `noindex`).
 *
 * The choice read against the API's junctions says which address it HAS; any
 * other spelling of it (a stretch read backwards, a segment that names nothing
 * on this road) is a 301 there, with the layers kept.
 */
/**
 * `api`: the API path (viafrei-web#13). The bare road page and an exit page render from it, and (#15) a stretch, a
 * direction, a layer choice, a search, the type and charging filters and a card's pager (`apiChoicePage`). An exit the
 * API's junctions do not hold is a 301 to the road's page.
 * `catalogue`: the sitemaps' cache (`sitemapApiCache`), from which an exit page reads what the API's exit catalogue
 * says of it (`exitVerdict`): its robots are `index` exactly when it is listed, so the page and the exit file answer
 * from one list.
 */
export type MotorwayApiPath = {
  readonly cache: ApiCache;
  readonly catalogue: ApiCache;
  readonly timeoutMs?: number;
  /** The request's deadline (epoch ms, `locals.budgetEndsAt`), for the conditions' later pages. */
  readonly endsAt?: number;
  /** An exit page's place cards in one bundled read, or one read each (default `PLACE_CARDS_BUNDLE`, `WEB_PLACE_CARDS_BUNDLE`). */
  readonly cardsBundle?: boolean;
};

/**
 * An exit page's "In der Nähe": the place cards at its junction's point, as the station page reads them. The point is
 * described once, as the page's own read (`first`); bundled (`cardsBundle`), the cards are one read
 * (`readPlaceCardsBundle`) asked for the point's Gemeinde as soon as that is known, with its neighbouring towns and
 * zone in it, so the area asks the API twice, not once per card; else one read per card (`placeCardsArea`'s own).
 */
function exitArea(lang: Lang, at: string, label: string, api: MotorwayApiPath, t: { readonly timeoutMs?: number }): Promise<ObjectArea> {
  // owner 2026-12-21: anyone but a verified crawler gets the cards in the browser (`lib/place-cards-later.ts`): the frames, the point's Gemeinde alone read
  if (cardsLater()) return cardsLaterArea({ lang, kind: "exit", at, label }, readBlock(api.cache, lang, LOCATION_PATH, { at }, { ...t, first: true }).then((x) => gemeindeOf(x?.data, { nearest: true })));
  if (!(api.cardsBundle ?? PLACE_CARDS_BUNDLE)) return placeCardsArea(api.cache, lang, at, label, t);
  const place = readBlock(api.cache, lang, LOCATION_PATH, { at }, { ...t, first: true }).then((x) => gemeindeOf(x?.data, { nearest: true }));
  const reads = place.then((g) => readObjectCardsBundle(api.cache, lang, at, { ...t, ...(g === null ? {} : { placeId: g.slug, town: g.label }) }));
  return reads.then((r) => placeCardsArea(api.cache, lang, at, label, { ...t, place, reads: r }));
}

/**
 * The exit page's segment: one `exit-…` segment; null otherwise. Any query on it (the block's own topic choice, #1188,
 * or another) leaves it the junction's page, answered as a variant (noindex, the bare exit page its canonical), as 0.11.7.
 */
function exitSegmentOf(segments: readonly string[]): string | null {
  const one = segments.length === 1 ? (segments[0] ?? "") : "";
  return EXIT_SEGMENT.test(one) ? one : null;
}

/**
 * The pages of the conditions a road page or an exit page reads: the whole list (`MOTORWAY_PAGER_PAGES_MAX`) for a card
 * opened by `?<card>=N` (a card's fold) or a search over the rows, else 1 (one read of web 0.12.8's size).
 */
export function wholeListOf(open: CardPaging["open"], find: string | null): number {
  return open !== null || (find !== null && find !== "") ? MOTORWAY_PAGER_PAGES_MAX : 1;
}

/** The bare road page or an exit page from the API, with the exit's place cards read at its junction's point. */
async function apiMotorwayPage(lang: Lang, road: string, exit: string | null, api: MotorwayApiPath, find: string | null = null, open: CardPaging["open"] = null): Promise<MotorwayStreamAnswer> {
  const timeout = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  // an exit page's robots: what the API's exit catalogue says of it (the exit file's list), read beside the page
  const verdict = exit === null ? undefined : exitVerdict(api.catalogue, road, exit, api.timeoutMs);
  // the cards' pager (#1061): their first rows, a `?<card>=N` card opened to its first N pages; that page and a search
  // read the whole list, the bare page one read (`wholeListOf`)
  // the exit's place cards from the API too, read at its junction's point as soon as the junction list names it, beside
  // the page's own reads (web 0.12.12; after the whole page they held the exit pages at 3.0 to 3.5 s)
  let areaP: Promise<ObjectArea> | undefined;
  const onExit = (e: { readonly name: string; readonly lat: number; readonly lon: number }): void => {
    areaP = exitArea(lang, `${e.lat.toFixed(5)},${e.lon.toFixed(5)}`, `${road} ${e.name}`, api, timeout);
  };
  const r = await fetchMotorwayPageStreamed(lang, road, api.cache, { ...timeout, ...(api.endsAt === undefined ? {} : { endsAt: api.endsAt }), ...(exit === null ? {} : { onExit }), paging: { open }, pages: wholeListOf(open, find), ...(find === null || find === "" ? {} : { find }), ...(exit === null || verdict === undefined ? {} : { segment: exit, verdict }) });
  if (r.kind === "unavailable") return { kind: "unavailable" };
  // an exit the road does not hold is the road's page; a road the register does not hold is the index
  if (r.kind === "not-found") return { kind: "redirect", to: exit === null ? pathFor("motorways", lang) : motorwayPath(lang, road) };
  // the area asked when the junction list named the exit (`onExit`), the same junction the head names (`r.head.exit`)
  const area = r.head.exit === undefined ? undefined : areaP;
  const late = handled(Promise.all([r.page, area]).then(([p, a]): MotorwayLate => ({ html: p.html, ...(a === undefined ? {} : { area: a }) })));
  const path = exit === null ? motorwayPath(lang, road) : motorwayExitPath(lang, road, exit);
  // a search is a variant: an ordinary, shareable page, never indexed, whatever its text (a bare or junk `?find=` too)
  return { kind: "page", road, head: r.head.html, variant: find !== null, path, late, ...((await verdict) === "unknown" ? { undecided: true as const } : {}) };
}

/**
 * #15: the query a stretch, direction or layer page from the API answers: the form's fields, the layers, the around
 * block's radius, the type filter (`show`, the layout's own bar), the search (`find`), the charging filter (`ev_*`) and
 * a card's no-script pager (`?<card>=N`). A key outside these is dropped by a 301 to the page's own address.
 */
const CHOICE_KEYS: ReadonlySet<string> = new Set(["from", "to", "dir", "f", "layer", "r", "show", "find", "at", "scope", ...CHARGING_FILTER_KEYS, ...MOTORWAY_FILTER_KINDS]);

/**
 * #15: a stretch, a direction or a choice on the road from the API: the choice is read in the web against the API's
 * junctions (`lib/motorway-choice.ts`, the digest's `filterOf`/`filterPath`) and the conditions asked for it (every page
 * a pager asks, `readConditionsPages`), the charging read with the address's filter (`chargingAskOf`); the form's
 * submission is a 303 to the choice's own path, any other spelling or an unknown key a 301 there, the layers and the
 * view options kept; a segment that names no junction here is dropped, as the digest dropped it.
 */
async function apiChoicePage(lang: Lang, road: string, segments: readonly string[], params: URLSearchParams, api: MotorwayApiPath): Promise<MotorwayStreamAnswer> {
  const choice = { ...segmentsAsk(segments), from: params.get("from"), to: params.get("to"), dir: params.get("dir") };
  const layers = params.get("f") === "1" ? new Set<string>(MOTORWAY_LAYERS.filter((l) => params.getAll("layer").includes(l))) : null;
  const find = motorwaySearchText(params);
  const charging = chargingAskOf(params);
  // the road's own rows (no stretch, no charging filter) are paged as the bare page's (#1061): its fold's steps read that page
  const paged = segments.length === 0 && Object.keys(charging).length === 0;
  const r = await fetchMotorwayPageStreamed(lang, road, api.cache, {
    ...(paged ? { paging: { open: cardOpenOf(params) } } : {}),
    ...(api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs }),
    ...(api.endsAt === undefined ? {} : { endsAt: api.endsAt }),
    choice,
    layers,
    ...(find === "" ? {} : { find }),
    // a paged page reads the whole list for a `?<card>=N` or a search, else one read; a stretch the whole list (no fold)
    pages: paged ? wholeListOf(cardOpenOf(params), find) : MOTORWAY_PAGER_PAGES_MAX,
    charging,
    chargingFilter: chargingFilterOf(params),
  });
  if (r.kind === "unavailable") return { kind: "unavailable" };
  if (r.kind === "not-found") return { kind: "redirect", to: pathFor("motorways", lang) };
  const path = `${motorwayPath(lang, road)}${r.head.choicePath ?? ""}` as `/${string}`;
  const asked = `${motorwayPath(lang, road)}${segments.map((s) => `/${s}`).join("")}`;
  const view = motorwayViewQuery(params);
  const form = params.has("from") || params.has("to") || params.has("dir");
  const unknown = [...params.keys()].some((k) => !CHOICE_KEYS.has(k));
  if (form || unknown || path !== asked) return { kind: "redirect", to: `${path}${view === "" ? "" : `?${view}`}` as `/${string}`, status: form ? 303 : 301 };
  return { kind: "page", road, head: r.head.html, variant: true, path, late: handled(r.page.then((p): MotorwayLate => ({ html: p.html }))) };
}

export async function resolveMotorwayPage(lang: Lang, raw: string, rest: string | undefined, params: URLSearchParams, api: MotorwayApiPath): Promise<MotorwayPageAnswer> {
  const a = await resolveMotorwayPageStreamed(lang, raw, rest, params, api);
  if (a.kind !== "page") return a;
  const late = await a.late;
  return { kind: "page", road: a.road, html: late.html, variant: a.variant, path: a.path, ...(late.area === undefined ? {} : { area: late.area }) };
}

/** The same page, its status and head decided by the page's own reads; its cards are awaited by the page's body. */
export async function resolveMotorwayPageStreamed(lang: Lang, raw: string, rest: string | undefined, params: URLSearchParams, api: MotorwayApiPath): Promise<MotorwayStreamAnswer> {
  const a = motorwayAddress(lang, raw);
  if (a.kind === "redirect") return a;
  const segments = rest === undefined || rest === "" ? [] : rest.split("/");
  if (segments.length > 2) return { kind: "redirect", to: motorwayPath(lang, a.road) };
  const keys = [...params.keys()];
  // an exit page asks its junction's cards beside the page, under the same deadline; with a query it is a variant of it
  const exit = exitSegmentOf(segments);
  if (exit !== null) {
    const p = await apiMotorwayPage(lang, a.road, exit, api, null, cardOpenOf(params));
    return p.kind === "page" && keys.length > 0 ? { ...p, variant: true } : p;
  }
  // the road page's search (`?find=`, today's box) is the bare page's own
  // …and so is the place the address names for the around block (`?at=`, `?scope=de`, 2.4.6), read by the layout: a
  // variant of the bare page, never redirected away
  const PLACE_KEYS = ["find", "at", "scope"];
  const bareOnly = segments.length === 0 && keys.length > 0 && keys.every((k) => PLACE_KEYS.includes(k));
  if (segments.length === 0 && (keys.length === 0 || bareOnly)) {
    const p = await apiMotorwayPage(lang, a.road, null, api, params.has("find") ? motorwaySearchText(params) : null);
    return p.kind === "page" && keys.some((k) => k !== "find") ? { ...p, variant: true } : p;
  }
  return apiChoicePage(lang, a.road, segments, params, api);
}

export type MotorwayIndexAnswer = { readonly kind: "unavailable" } | { readonly kind: "redirect"; readonly to: `/${string}` } | { readonly kind: "page"; readonly html: string; readonly variant: boolean };

/**
 * `params`: the address's query (#716 C1). A search or an order renders the
 * same index for that choice, is never kept, and is marked `noindex` with the
 * bare index as its canonical (`MotorwaysPage.astro`).
 *
 * `api`: the index from viafrei-api (`blocks/motorway-index.ts`), a town or junction search too (`listMotorways` `q`).
 */
export async function resolveMotorwayIndex(lang: Lang, params: URLSearchParams, api: { readonly cache: ApiCache; readonly timeoutMs?: number }): Promise<MotorwayIndexAnswer> {
  const choice = motorwayIndexChoice(params);
  const html = await fetchMotorwayIndexFromApi(lang, api.cache, indexQueryOf(params), api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs });
  return html === null ? { kind: "unavailable" } : { kind: "page", html, variant: choice !== "" || [...params.keys()].length > 0 };
}
