/**
 * What a station address resolves to (#1041), decided before anything renders
 * — Astro lets only a PAGE answer with a redirect, so the route files call this.
 *
 *   - the stored slug (`/de/station/koeln-hbf`) → the page;
 *   - another spelling of a slug (`Köln Hbf`, capitals) → 301 to the folded one;
 *   - a renamed station's old slug (the digest's `moved`) → 301 to its new page;
 *   - a slug the digest does not hold → the 404 page (a station is not a place
 *     an address can be guessed into);
 *   - the digest not answering → 503, never a redirect that would tell an
 *     index the page has moved — 2.4.6: ONLY when this shell cannot vouch for
 *     the slug. A station page is never a 503 because a part of it is slow
 *     (prod 2026-10-28: Frankfurt and Hamburg Hbf, cold): the static part
 *     falls back to the last copy this shell was sent, else to its loading
 *     frame named from the held station list (`station-names.ts`); the live
 *     part and the place cards to their loading blocks. The page's script
 *     asks for the page again and puts each part in its place.
 */
import type { Lang } from "../site/pages.js";
import { stationAddress, stationPath } from "../site/stations.js";
import { fetchStationIndex, fetchStationLive, fetchStationPage, stationIndexChoice, stationLiveChoice, type StationFacts, type StationFetchOptions } from "./station.js";
import { stationPageLoading, withStationLive } from "./station-live.js";
import { heldStationName, primeStationNames } from "./station-names.js";
import { fetchArea, type ObjectArea } from "./object-area.js";
import type { ApiCache } from "../api/cache.js";
import { PLACE_CARDS_BUNDLE, placeCardsArea, readPlaceCardsBundle, type PlaceCardReads } from "../blocks/place-cards.js";
import { headerOf, pointOf, readStationParts, renderStationSections, sectionsOf, STATION_NEARBY, stationOsmOf, STOP_VIEW, stopViewHtml } from "../blocks/station-page.js";
import { boardFilterOf } from "../blocks/station-board-filter.js";
import { readStationIndex, renderStationIndex } from "../blocks/station-index.js";
import { linkedStationSlugs, OSM_STATION_MARKER, withLinkedOsmNotice } from "../blocks/osm-station-notice.js";
import { chargingFilterOf } from "../blocks/charging-filter-bar.js";
import { withRefreshHooks } from "./card-hooks.js";

import { readBlock, type BlockRead } from "../blocks/common.js";
import { LOCATION_PATH } from "../blocks/charging-page.js";
import { metaOf } from "../home/germany-now.js";
import { keyNotFound } from "../api/pending-operations.js";
import { gemeindeOf } from "../blocks/place-fuel.js";
import { apiLangOf } from "../api/client.js";

export type StationPageAnswer =
  | { readonly kind: "unavailable" }
  | { readonly kind: "missing" }
  | { readonly kind: "redirect"; readonly to: `/${string}` }
  | {
      readonly kind: "page";
      readonly slug: string;
      /** The static page with its live part (#1042) — or, when that did not answer, the one-sentence error block. */
      readonly html: string;
      readonly path: `/${string}`;
      /** #1044: StaDa's facts for the title and the structured data; null when the digest sent none. */
      readonly facts: StationFacts | null;
      /** A person's choice in the address (`platform`, `to`, `access`): noindex, the canonical the bare page. */
      readonly variant: boolean;
      /** #1084: the place cards of the station's position; `none` for a station with no point. */
      readonly area: ObjectArea;
      /** 2.4.6: a part is in its loading state (the page's script fills it in place); `static`: the static part is its frame. */
      readonly loading: { readonly any: boolean; readonly static: boolean };
    };

export async function resolveStationPage(lang: Lang, raw: string, o: StationFetchOptions, params: URLSearchParams = new URLSearchParams()): Promise<StationPageAnswer> {
  const a = stationAddress(raw);
  if (a.kind === "none") return { kind: "missing" };
  if (a.kind === "respell") return { kind: "redirect", to: stationPath(lang, a.slug) };
  const choice = stationLiveChoice(params);
  // the static page, the live part and the place cards of its position (#1084) are asked together, each under the same
  // deadline (the two-second ceiling)
  void primeStationNames(o);
  const [r, live, area] = await Promise.all([fetchStationPage(a.slug, lang, o), fetchStationLive(a.slug, lang, o, choice), fetchArea({ kind: "station", slug: a.slug }, lang, o, params)]);
  if (r.kind === "moved") return { kind: "redirect", to: stationPath(lang, r.to) };
  if (r.kind === "missing") return { kind: "missing" };
  const variant = choice !== "" || [...params.keys()].length > 0;
  const liveHtml = live.kind === "ok" ? live.html : null;
  const liveMissing = live.kind === "failed" && isTransient(live.reason) ? "loading" : "error";
  if (r.kind === "failed") {
    // only a part that may be ready on the next ask is a loading frame; an answer that is not the page stays a 503
    const name = isTransient(r.reason) ? heldStationName(a.slug) : null;
    if (name === undefined || name === null) return { kind: "unavailable" };
    return { kind: "page", slug: a.slug, html: withStationLive(stationPageLoading(lang, name), liveHtml, lang, liveMissing), path: stationPath(lang, a.slug), facts: null, variant, area, loading: { any: true, static: true } };
  }
  const any = (liveHtml === null && liveMissing === "loading") || area.kind === "loading";
  return { kind: "page", slug: a.slug, html: withStationLive(r.html, liveHtml, lang, liveMissing), path: stationPath(lang, a.slug), facts: r.facts ?? null, variant, area, loading: { any, static: false } };
}

export type StationApiPath = {
  readonly cache: ApiCache;
  readonly timeoutMs?: number;
  readonly now?: () => Date;
  /** The place cards in one bundled read, or one read each (default `PLACE_CARDS_BUNDLE`, `WEB_PLACE_CARDS_BUNDLE`). */
  readonly cardsBundle?: boolean;
};

/**
 * viafrei-web#13: the station page from the API (`WEB_API_SOURCES` `station`), the same answers as the digest's:
 *   - another spelling of a slug → 301 to the folded one; no slug at all → the 404 page;
 *   - the board's choices in the address (`boardFilterOf`: side, mode, platform, to, line, time, issues, stepfree) are
 *     the board filters of `listStationDepartures`; a page under a choice is a variant (noindex, the bare page
 *     its canonical), as the digest's is;
 *   - `getStationPage` by the slug (`getStationPage.stationId` takes it), the page's essential read (it starts before
 *     any card read, and a refusal with nothing held is asked again): the API's 404 is the 404 page
 *     (`keyNotFound`; the operation takes the slug since the contract at ecee25e5); any other
 *     failure (or an answer that names no station) a 503 — never a page that claims what it could not read;
 *   - the register's slug of the answer is another one (a renamed station) → 301 to its page;
 *   - else the page: its cards from `getStationPage`, `listStationDepartures`, `listStationFacilities` and the
 *     reads at its point (`blocks/station-page.ts`), the place cards of its point (`placeCardsArea`). The point is
 *     described once, as the page's own read (`first`); bundled (`cardsBundle`), the place cards are one read
 *     (`readPlaceCardsBundle`) asked for the point's Gemeinde as soon as that is known, and its `listNearby` card is
 *     the station's own around read, so a page asks the API 12 times, not 23 (the cards' 11 single reads and the
 *     station's own `listNearby` become one read).
 * A part that failed says so in its card; the page itself stands with the station's own answer.
 */
export async function resolveStationPageFromApi(lang: Lang, raw: string, api: StationApiPath, params: URLSearchParams = new URLSearchParams()): Promise<StationPageAnswer> {
  const a = stationAddress(raw);
  if (a.kind === "none") return { kind: "missing" };
  if (a.kind === "respell") return { kind: "redirect", to: stationPath(lang, a.slug) };
  const t = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  const r = await api.cache.get<unknown>("/v1/stations/{stationId}/page", { stationId: a.slug, departures: 1 }, { apiLang: apiLangOf(lang), essential: true, ...t });
  // the API takes the slug, so its 404 is the 404 page (keyNotFound: the operation takes the slug since the contract at ecee25e5)
  if (r.state === "not-found") return { kind: keyNotFound("getStationPage") };
  if (r.state !== "fresh" && r.state !== "stale") return { kind: "unavailable" };
  const e = r.envelope as { data?: unknown; meta?: unknown };
  const meta = metaOf(e.meta);
  const s = sectionsOf(e.data);
  if (meta === null || s === null) return { kind: "unavailable" };
  const h = headerOf(s);
  if (h.slug !== null && h.slug !== a.slug) return { kind: "redirect", to: stationPath(lang, h.slug) };
  const page: BlockRead = { data: e.data, meta, heldMs: r.ageMs, stale: r.state === "stale" };
  // a station the OpenStreetMap match alone decided is shown only with its ODbL notice, so only with its credit
  if (stationOsmOf(page) === "unshowable") return { kind: "unavailable" };
  const p = pointOf(s);
  const filter = boardFilterOf(params);
  const now = api.now?.() ?? new Date();
  const at = p === null ? null : `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  // the point described once, the page's own read: the connections card's town, and the Gemeinde the cards are read for
  const location = at === null ? Promise.resolve(null) : readBlock(api.cache, lang, LOCATION_PATH, { at }, { ...t, first: true });
  const placeOf = (x: BlockRead | null | undefined) => gemeindeOf(x?.data, { nearest: true });
  // bundled: the cards are one read, asked as soon as the point's Gemeinde is known; its nearby card is the station's own
  const cards = at === null || !(api.cardsBundle ?? PLACE_CARDS_BUNDLE) ? undefined : location.then(placeOf).then((g) => readPlaceCardsBundle(api.cache, lang, at, { ...t, ...(g === null ? {} : { placeId: g.slug, town: g.label }) }));
  const reading = readStationParts(api.cache, lang, a.slug, { ...t, at, eva: h.eva, filter, ev: chargingFilterOf(params), now, location, ...(cards === undefined ? {} : { nearby: cards.then((c) => c.nearby) }) });
  // the cards link the page of the station's Gemeinde from the one description of the point
  const place = cards === undefined ? reading.then((x) => placeOf(x.location)) : location.then(placeOf);
  const areaOf = (point: string, reads?: PlaceCardReads): Promise<ObjectArea> => placeCardsArea(api.cache, lang, point, h.name, { ...t, place, ...(reads === undefined ? {} : { reads }), ...(api.now === undefined ? {} : { now: api.now() }) });
  const area = at === null ? Promise.resolve<ObjectArea>({ kind: "none" }) : cards === undefined ? areaOf(at) : cards.then((reads) => areaOf(at, reads));
  const [parts, placeArea] = await Promise.all([reading, area]);
  const out = renderStationSections(lang, s, { page, ...parts }, now, filter, chargingFilterOf(params));
  // a neighbour linked whose page only the OpenStreetMap match decided brings the notice: which one is, and the
  // match's credit, the held catalogue says; unread, the page cannot tell it owes none, so it is not shown
  let html = out.html;
  if (!html.includes(OSM_STATION_MARKER) && linkedStationSlugs(lang, html).some((x) => x !== a.slug)) {
    const catalogue = await readStationIndex(api.cache, api.timeoutMs);
    const linked = catalogue === null ? null : withLinkedOsmNotice(lang, html, meta, catalogue);
    if (linked === null) return { kind: "unavailable" };
    html = linked;
  }
  // rows #26: the live cards and the cards of the station's position refresh in place from the API (`/fragment/card`),
  // a live card with the board's choices of the address
  const choice = stationLiveChoice(params);
  const hooked = withRefreshHooks(lang, html, { station: a.slug, ...(choice === "" ? {} : { choice }) });
  const hookedArea = placeArea.kind === "ok" ? { kind: "ok" as const, html: withRefreshHooks(lang, placeArea.html, { station: a.slug, area: true }) } : placeArea;
  return { kind: "page", slug: a.slug, html: hooked, path: stationPath(lang, a.slug), facts: out.facts, variant: [...params.keys()].length > 0, area: hookedArea, loading: { any: false, static: false } };
}

/**
 * 2.4.6: whether a failed fragment may be ready on the next ask — a deadline, a refused connection or a 5xx (the
 * digest's pool was busy) — rather than an answer that is not the fragment (another shape, a script, a 4xx).
 */
export function isTransient(reason: string): boolean {
  return /^timeout after /.test(reason) || /^HTTP 5\d\d$/.test(reason) || !/^(?:HTTP \d{3}|not |a 301)/.test(reason);
}

export type StationIndexAnswer = { readonly kind: "unavailable" } | { readonly kind: "page"; readonly html: string; readonly variant: boolean };

/** `params`: a search or one Land's list renders that choice, is never kept, and is `noindex` with the bare catalogue as its canonical. */
export async function resolveStationIndex(lang: Lang, o: StationFetchOptions, params: URLSearchParams = new URLSearchParams()): Promise<StationIndexAnswer> {
  const choice = stationIndexChoice(params);
  const r = await fetchStationIndex(lang, o, choice);
  return r.kind === "ok" ? { kind: "page", html: r.html, variant: choice !== "" || [...params.keys()].length > 0 } : { kind: "unavailable" };
}

/**
 * viafrei-web#13: the station catalogue from the API (`WEB_API_SOURCES` `station`): the person's choice read as the
 * digest's catalogue reads it (`stationIndexChoice`: the cleaned search, a Land's key), the list from
 * GET /v1/catalogue/stations (`blocks/station-index.ts`). A choice is a variant, as the digest's is; no catalogue, or
 * one listing a matched station it does not credit, is the 503.
 */
export async function resolveStationIndexFromApi(lang: Lang, api: StationApiPath, params: URLSearchParams = new URLSearchParams()): Promise<StationIndexAnswer> {
  const choice = new URLSearchParams(stationIndexChoice(params));
  const r = await readStationIndex(api.cache, api.timeoutMs);
  const html = r === null ? null : renderStationIndex(lang, r, { q: choice.get("q") ?? "", land: choice.get("land") });
  return html === null ? { kind: "unavailable" } : { kind: "page", html, variant: [...params.keys()].length > 0 };
}

/** #1043 (c): a stop around a station on its own address — its view, its names and its addresses; never indexed. */
export type StationStopAnswer =
  | { readonly kind: "unavailable" }
  | { readonly kind: "missing" }
  | { readonly kind: "redirect"; readonly to: `/${string}` }
  | { readonly kind: "page"; readonly slug: string; readonly html: string; readonly path: `/${string}`; readonly back: `/${string}`; readonly stop: string; readonly station: string };

/** A stop's view address (`/<lang>/station/<slug>/stop/<key>`). */
export const stationStopPath = (lang: Lang, slug: string, key: string): `/${string}` => `${stationPath(lang, slug)}/stop/${key}`;

/** The stop view: a respelled or renamed station's slug is a 301 to the same stop; a key naming no stop around it is a 404. */
/**
 * A stop around a station, on viafrei-api (row #27): the station's page read (its name, its point, a respelt or moved
 * slug's address), the stop boards within the walk (`/v1/stop-boards`, every departure of the window up to the
 * `per_stop` ceiling) and the station's own stop place (its board's `stopCode`, left out of the list as on the
 * station's card); the stop is the one whose family the key folds. 404 for a key naming no stop of the walk.
 */
export async function resolveStationStop(lang: Lang, raw: string, key: string, api: StationApiPath): Promise<StationStopAnswer> {
  const a = stationAddress(raw);
  if (a.kind === "none" || !/^[a-z]{2}-\d{5}-[A-Za-z0-9_.-]{1,60}$/u.test(key)) return { kind: "missing" };
  if (a.kind === "respell") return { kind: "redirect", to: stationStopPath(lang, a.slug, key) };
  const t = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  const r = await api.cache.get<unknown>("/v1/stations/{stationId}/page", { stationId: a.slug, departures: 1 }, { apiLang: apiLangOf(lang), essential: true, ...t });
  if (r.state === "not-found") return { kind: keyNotFound("getStationPage") };
  if (r.state !== "fresh" && r.state !== "stale") return { kind: "unavailable" };
  const s = sectionsOf((r.envelope as { data?: unknown }).data);
  if (s === null) return { kind: "unavailable" };
  const h = headerOf(s);
  if (h.slug !== null && h.slug !== a.slug) return { kind: "redirect", to: stationStopPath(lang, h.slug, key) };
  const p = pointOf(s);
  if (p === null) return { kind: "missing" };
  const at = `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  const n = STATION_NEARBY;
  const [stops, board] = await Promise.all([
    readBlock(api.cache, lang, "/v1/stop-boards", { at, radius_m: n.stopsM, limit: n.stops + 1, per_stop: STOP_VIEW.perStop, duration_min: STOP_VIEW.durationMin, modes: n.modes.join(",") }, t),
    readBlock(api.cache, lang, "/v1/stations/{stationId}/departures", { stationId: a.slug, limit: 1 }, t),
  ]);
  if (stops === null) return { kind: "unavailable" };
  const st = board !== null && isRecord(board.data) && isRecord(board.data["station"]) ? board.data["station"]["stopCode"] : null;
  const view = stopViewHtml(lang, { slug: a.slug, name: h.name, family: typeof st === "string" ? st : null }, stops, key, api.now?.() ?? new Date());
  if (view === null) return { kind: "missing" };
  return { kind: "page", slug: a.slug, html: view.html, path: stationStopPath(lang, a.slug, key), back: `${stationPath(lang, a.slug)}#pcard-station-nearby`, stop: view.stop, station: h.name };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
