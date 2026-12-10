/**
 * What a motorway address resolves to (#715), decided before anything renders
 * — Astro lets only a PAGE answer with a redirect, so the route files call this.
 *
 * NO 404 on a motorway address (owner 2026-10-14):
 *   - the canonical address (`/de/autobahn/a7`, `/en/autobahn/a7`, #892) → the page;
 *   - a spelling of a motorway number (`A 3`, `a03`, `BAB3`, `A7` in capitals)
 *     → 301 to the canonical address;
 *   - a motorway the register does not hold (the digest's 404) and anything
 *     that is not a motorway number → 301 to the index;
 *   - the digest not answering → 503, never a redirect that would tell an
 *     index the page has moved.
 */
import type { Lang } from "../site/pages.js";
import { canonicalMotorway, motorwayExitPath, motorwayPath, motorwaySlug } from "../site/motorways.js";
import type { ApiCache } from "../api/cache.js";
import { fetchMotorwayIndexFromApi, indexQueryOf } from "../blocks/motorway-index.js";
import { fetchMotorwayPageFromApi } from "../blocks/motorway-page.js";
import { readBlock } from "../blocks/common.js";
import { LOCATION_PATH } from "../blocks/charging-page.js";
import { PLACE_CARDS_BUNDLE, placeCardsArea, readPlaceCardsBundle } from "../blocks/place-cards.js";
import { gemeindeOf } from "../blocks/place-fuel.js";
import { pathFor } from "../site/pages.js";
import { fetchMotorwayIndex, fetchMotorwayPage, MOTORWAY_LAYERS, motorwayChoice, motorwayIndexChoice, motorwaySearchText, motorwayViewQuery } from "./motorway.js";
import { segmentsAsk } from "./motorway-choice.js";
import type { TileFetchOptions } from "./tiles.js";
import { EXIT_SEGMENT } from "./motorway.js";
import { fetchArea, type ObjectArea } from "./object-area.js";
import { exitListed } from "./sitemap-api.js";

/** #1188: the query the around block's topic form writes (`topicsOf`): an exit page with it is still its junction's. */
const AROUND_TOPIC_KEYS: ReadonlySet<string> = new Set(["topics", "f"]);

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
 * The digest says which address the choice HAS (`Motorway-Path`); any other
 * spelling of it (a stretch read backwards, a segment that names nothing on
 * this road) is a 301 there, with the layers kept.
 */
/**
 * `api`: the API path (`WEB_API_SOURCES` `motorway` / `exit`, viafrei-web#13). The bare road page and an exit page with
 * no query render from the API when their group is on, and (#15) a stretch, a direction or a layer choice under
 * `motorway` (`apiChoicePage`); a card pager, a search on a stretch or another filter stays on the digest's path. An exit the API's junctions do not hold is a 301 to the road's page.
 * `catalogue`: the sitemaps' cache (`sitemapApiCache`), from which an exit page reads whether the API's exit catalogue
 * lists it (`exitListed`): its robots are `index` exactly then, so the page and the exit file answer from one list.
 */
export type MotorwayApiPath = {
  readonly cache: ApiCache;
  readonly catalogue: ApiCache;
  readonly motorway: boolean;
  readonly exit: boolean;
  readonly timeoutMs?: number;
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
  if (!(api.cardsBundle ?? PLACE_CARDS_BUNDLE)) return placeCardsArea(api.cache, lang, at, label, t);
  const place = readBlock(api.cache, lang, LOCATION_PATH, { at }, { ...t, first: true }).then((x) => gemeindeOf(x?.data, { nearest: true }));
  const reads = place.then((g) => readPlaceCardsBundle(api.cache, lang, at, { ...t, ...(g === null ? {} : { placeId: g.slug, town: g.label }) }));
  return reads.then((r) => placeCardsArea(api.cache, lang, at, label, { ...t, place, reads: r }));
}

/** The exit page's segment: one `exit-…` segment and no query but the block's own topic choice (#1188); null otherwise. */
function exitSegmentOf(segments: readonly string[], params: URLSearchParams): string | null {
  const one = segments.length === 1 ? (segments[0] ?? "") : "";
  return EXIT_SEGMENT.test(one) && [...params.keys()].every((k) => AROUND_TOPIC_KEYS.has(k)) ? one : null;
}

/** The bare road page or an exit page from the API, with the exit's place cards read at its junction's point. */
async function apiMotorwayPage(lang: Lang, road: string, exit: string | null, api: MotorwayApiPath, find: string | null = null): Promise<MotorwayPageAnswer> {
  const timeout = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  // an exit page's robots: index exactly when the API's exit catalogue lists it (the exit file's list), read beside the page
  const r = await fetchMotorwayPageFromApi(lang, road, api.cache, { ...timeout, ...(find === null || find === "" ? {} : { find }), ...(exit === null ? {} : { segment: exit, indexed: exitListed(api.catalogue, road, exit, api.timeoutMs) }) });
  if (r.kind === "unavailable") return { kind: "unavailable" };
  if (r.kind === "not-found") return { kind: "redirect", to: motorwayPath(lang, road) };
  // the exit's place cards from the API too, read at its junction's point once the page named it
  const area = r.exit === undefined ? undefined : await exitArea(lang, `${r.exit.lat.toFixed(5)},${r.exit.lon.toFixed(5)}`, `${road} ${r.exit.name}`, api, timeout);
  const path = exit === null ? motorwayPath(lang, road) : motorwayExitPath(lang, road, exit);
  // a search is a variant: an ordinary, shareable page, never indexed, whatever its text (a bare or junk `?find=` too)
  return { kind: "page", road, html: r.html, variant: find !== null, path, ...(area === undefined ? {} : { area }) };
}

/** #15: the query a stretch, direction or layer page from the API answers: the form's fields, the layers, the around block's radius. */
const CHOICE_KEYS: ReadonlySet<string> = new Set(["from", "to", "dir", "f", "layer", "r"]);

/**
 * #15: a stretch, a direction or a layer choice from the API (`WEB_API_SOURCES` `motorway`): the choice is read in the
 * web against the API's junctions (`lib/motorway-choice.ts`, the digest's `filterOf`/`filterPath`) and the conditions
 * asked for it; the form's submission is a 303 to the choice's own path, any other spelling a 301 there, the layers and
 * the view options kept; a segment that names no junction here is dropped, as the digest dropped it.
 */
async function apiChoicePage(lang: Lang, road: string, segments: readonly string[], params: URLSearchParams, api: MotorwayApiPath): Promise<MotorwayPageAnswer> {
  const choice = { ...segmentsAsk(segments), from: params.get("from"), to: params.get("to"), dir: params.get("dir") };
  const layers = params.get("f") === "1" ? new Set<string>(MOTORWAY_LAYERS.filter((l) => params.getAll("layer").includes(l))) : null;
  const r = await fetchMotorwayPageFromApi(lang, road, api.cache, { ...(api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs }), choice, layers });
  if (r.kind === "unavailable") return { kind: "unavailable" };
  if (r.kind === "not-found") return { kind: "redirect", to: pathFor("motorways", lang) };
  const path = `${motorwayPath(lang, road)}${r.choicePath ?? ""}` as `/${string}`;
  const asked = `${motorwayPath(lang, road)}${segments.map((s) => `/${s}`).join("")}`;
  const view = motorwayViewQuery(params);
  const form = params.has("from") || params.has("to") || params.has("dir");
  if (form || path !== asked) return { kind: "redirect", to: `${path}${view === "" ? "" : `?${view}`}` as `/${string}`, status: form ? 303 : 301 };
  return { kind: "page", road, html: r.html, variant: true, path };
}

/** The page from the digest: a stretch, a direction, a layer or a query; an address not the page's own is redirected. */
async function digestMotorwayPage(lang: Lang, road: string, segments: readonly string[], exit: string | null, o: TileFetchOptions, params: URLSearchParams): Promise<MotorwayPageAnswer> {
  const choice = motorwayChoice(params, segments);
  const [r, area] = await Promise.all([fetchMotorwayPage(road, lang, o, choice), exit === null ? Promise.resolve(undefined) : fetchArea({ kind: "exit", road, segment: exit }, lang, o)]);
  if (r.kind === "missing") return { kind: "redirect", to: pathFor("motorways", lang) };
  if (r.kind === "failed") return { kind: "unavailable" };
  const asked = `${motorwayPath(lang, road)}${segments.map((s) => `/${s}`).join("")}`;
  const path = (r.path ?? motorwayPath(lang, road)) as `/${string}`;
  const view = motorwayViewQuery(params);
  const form = params.has("from") || params.has("to") || params.has("dir");
  if (form || path !== asked) return { kind: "redirect", to: `${path}${view === "" ? "" : `?${view}`}` as `/${string}`, status: form ? 303 : 301 };
  return { kind: "page", road, html: r.html, variant: segments.length > 0 || [...params.keys()].length > 0, path, ...(area === undefined ? {} : { area }) };
}

export async function resolveMotorwayPage(lang: Lang, raw: string, rest: string | undefined, o: TileFetchOptions, params: URLSearchParams = new URLSearchParams(), api?: MotorwayApiPath): Promise<MotorwayPageAnswer> {
  const a = motorwayAddress(lang, raw);
  if (a.kind === "redirect") return a;
  const segments = rest === undefined || rest === "" ? [] : rest.split("/");
  if (segments.length > 2) return { kind: "redirect", to: motorwayPath(lang, a.road) };
  // an exit page asks its junction's cards beside the page, under the same deadline
  const exit = exitSegmentOf(segments, params);
  // the road page's search (`?find=`, today's box) is the API page's own: answered there, on the bare road page alone
  const searchOnly = segments.length === 0 && [...params.keys()].length > 0 && [...params.keys()].every((k) => k === "find");
  const viaApi = api !== undefined && ([...params.keys()].length === 0 || searchOnly) && (segments.length === 0 ? api.motorway : exit !== null && api.exit);
  const keys = [...params.keys()];
  const choiceViaApi = !viaApi && api?.motorway === true && exit === null && (segments.length > 0 || keys.length > 0) && keys.every((k) => CHOICE_KEYS.has(k));
  if (choiceViaApi) return apiChoicePage(lang, a.road, segments, params, api);
  if (!viaApi) return digestMotorwayPage(lang, a.road, segments, exit, o, params);
  return apiMotorwayPage(lang, a.road, exit, api, searchOnly ? motorwaySearchText(params) : null);
}

export type MotorwayIndexAnswer = { readonly kind: "unavailable" } | { readonly kind: "redirect"; readonly to: `/${string}` } | { readonly kind: "page"; readonly html: string; readonly variant: boolean };

/**
 * `params`: the address's query (#716 C1). A search or an order renders the
 * same index for that choice, is never kept, and is marked `noindex` with the
 * bare index as its canonical (`MotorwaysPage.astro`).
 *
 * `api`: the index from viafrei-api when the `motorway` group is on (`blocks/motorway-index.ts`); a town or junction
 * search, which the API cannot answer yet, stays on the digest's path, as every index does with the group off.
 */
export async function resolveMotorwayIndex(lang: Lang, o: TileFetchOptions, params: URLSearchParams = new URLSearchParams(), api?: { readonly cache: ApiCache; readonly timeoutMs?: number }): Promise<MotorwayIndexAnswer> {
  const choice = motorwayIndexChoice(params);
  if (api !== undefined) {
    const html = await fetchMotorwayIndexFromApi(lang, api.cache, indexQueryOf(params), api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs });
    if (html !== undefined) return html === null ? { kind: "unavailable" } : { kind: "page", html, variant: choice !== "" || [...params.keys()].length > 0 };
  }
  const r = await fetchMotorwayIndex(lang, o, choice);
  return r.kind === "ok" ? { kind: "page", html: r.html, variant: choice !== "" || [...params.keys()].length > 0 } : { kind: "unavailable" };
}
