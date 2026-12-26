/**
 * What a station address resolves to (#1041), decided before anything renders — Astro lets only a PAGE answer with a
 * redirect, so the route files call this. Every part is read from viafrei-api (viafrei-web#13):
 *
 *   - the stored slug (`/de/station/koeln-hbf`) → the page;
 *   - another spelling of a slug (`Köln Hbf`, capitals) → 301 to the folded one;
 *   - a slug the API does not hold → the 404 page (a station is not a place an address can be guessed into);
 *   - the API not answering → 503, never a redirect that would tell an index the page has moved.
 */
import type { ApiCache } from "../../api/cache.js";
import { apiLangFor } from "../../api/client.js";
import { keyNotFound } from "../../api/pending-operations.js";
import { chargingFilterOf } from "../../blocks/charging-filter-bar.js";
import { LOCATION_PATH, whereaboutsReadOf } from "../../blocks/charging-page.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import { gemeindeOf } from "../../blocks/place-fuel.js";
import { readStationIndex } from "../../blocks/station-index.js";
import { metaOf } from "../../home/germany-now.js";
import { withRefreshHooks } from "../../lib/card-hooks.js";
import { chargingFilterForward } from "../../lib/charging-filter.js";
import type { ObjectArea } from "../../lib/object-area.js";
import { noteLocationAsked } from "../../lib/page-timing.js";
import { cardsLater, cardsLaterArea } from "../../lib/place-cards-later.js";
import type { Lang } from "../../site/pages.js";
import { stationAddress, stationPath } from "../../site/stations.js";
import { type PlaceCardReads, readPlaceCardsBundle } from "../place/reads.js";
import { placeCardsArea, STATION_CARDS_OPEN } from "../place/set.js";
import { boardFilterOf } from "./board-filter.js";
import { stationLiveChoice } from "./choice.js";
import type { StationFacts } from "./facts.js";
import { stationHeadOf, stationNameHtml } from "./name.js";
import { linkedStationSlugs, OSM_STATION_MARKER, withLinkedOsmNotice } from "./osm-notice.js";
import { renderStationSections } from "./page.js";
import { readStationParts } from "./read.js";
import { headerOf, pointOf, sectionsOf, stationFactsOf, stationOsmOf, type StationSections } from "./sections.js";

type StationPageAnswer =
  | { readonly kind: "unavailable" }
  | { readonly kind: "missing"; readonly gonePath?: `/${string}` }
  /** The API's 410: the station of this address has been closed for good (viafrei-api's own rule): 410, no redirect, no link. */
  | { readonly kind: "gone"; readonly gonePath?: `/${string}` }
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

/** The API's answer that it holds no such station: the kind of page, and `gonePath`, this page's address, when the API said so itself (`said`). */
export const noStation = (r: { readonly said?: true; readonly gone?: true }, path: `/${string}`) => ({ kind: r.gone === true ? ("gone" as const) : keyNotFound("getStationPage"), ...(r.said === true ? { gonePath: path } : {}) });

/** The station page's parts that rest on its cards' reads, written after its head and H1 have left. */
export type StationCards = Pick<Extract<StationPageAnswer, { kind: "page" }>, "html" | "facts" | "area" | "loading">;

/**
 * A station page whose status and head are known before its cards: from the page's own reads (`getStationPage` and
 * the point's description), the name, the facts and whether it has a point; `cards` the rest once the card reads
 * answered. A neighbour's OpenStreetMap notice that cannot be shown (`withLinkedOsmNotice`) fails `cards`: after the
 * first byte that is the cards' error line, no longer the page's 503.
 */
type StationStreamAnswer =
  | Exclude<StationPageAnswer, { kind: "page" }>
  | {
      readonly kind: "page";
      readonly slug: string;
      readonly path: `/${string}`;
      readonly variant: boolean;
      /** The name the fragment's name line carries (`stationHeadOf`), null when it carries none. */
      readonly name: string | null;
      readonly facts: StationFacts;
      /** The station has a point, so its place cards are read (and may carry the fuel card). */
      readonly point: boolean;
      readonly cards: Promise<StationCards>;
    };

/** The OpenStreetMap notice of a linked neighbour could not be shown: the catalogue that tells it was not read. */
export class StationNoticeUnread extends Error {}

export type StationApiPath = {
  readonly cache: ApiCache;
  readonly timeoutMs?: number;
  readonly now?: () => Date;
};

/**
 * viafrei-web#13: the station page from the API, the same answers as the digest's:
 *   - another spelling of a slug → 301 to the folded one; no slug at all → the 404 page;
 *   - the board's choices in the address (`boardFilterOf`: side, mode, platform, to, line, time, issues, stepfree) are
 *     the board filters of `listStationDepartures`; a page under a choice is a variant (noindex, the bare page
 *     its canonical), as the digest's is;
 *   - `getStationPage` by the slug (`getStationPage.stationId` takes it), the page's essential read (it starts before
 *     any card read, and a refusal with nothing held is asked again): the API's 404 is the 404 page
 *     (`keyNotFound`; the operation takes the slug since the contract at ecee25e5), its 410 the gone page (a station
 *     closed for longer than the API waits; closed for a shorter time it is the 404 still); any other
 *     failure (or an answer that names no station) a 503 — never a page that claims what it could not read;
 *   - the register's slug of the answer is another one (a renamed station) → 301 to its page;
 *   - else the page: its cards from `getStationPage`, `listStationDepartures`, `listStationFacilities` and the
 *     reads at its point (`read.ts`), the place cards of its point (`placeCardsArea`). The point is
 *     described once, by the page's own answer (`whereaboutsReadOf`), or by a read of the page's own (`first`) when that
 *     carries no description; the place cards are one read
 *     (`readPlaceCardsBundle`) asked for the point's Gemeinde as soon as that is known, and its `listNearby` card is
 *     the station's own around read, so a page asks the API 11 times.
 * A part that failed says so in its card; the page itself stands with the station's own answer.
 */
export async function resolveStationPageFromApi(lang: Lang, raw: string, api: StationApiPath, params: URLSearchParams = new URLSearchParams()): Promise<StationPageAnswer> {
  const a = await resolveStationPageStreamed(lang, raw, api, params);
  if (a.kind !== "page") return a;
  try {
    const c = await a.cards;
    return { kind: "page", slug: a.slug, path: a.path, variant: a.variant, ...c };
  } catch (err) {
    if (err instanceof StationNoticeUnread) return { kind: "unavailable" };
    throw err;
  }
}

/** The area cards of a station's point: none without a point; with the bundle, from its one read (`readPlaceCardsBundle`). */
function stationArea(at: string | null, bundle: Promise<PlaceCardReads> | undefined, areaOf: (point: string, reads?: PlaceCardReads) => Promise<ObjectArea>): Promise<ObjectArea> {
  if (at === null) return Promise.resolve({ kind: "none" });
  return bundle === undefined ? areaOf(at) : bundle.then((reads) => areaOf(at, reads));
}

/**
 * A station's cards, written once its parts and its area answered: the sections, a linked station's OpenStreetMap
 * notice (`StationNoticeUnread` when the catalogue that says which one owes it did not answer), the refresh hooks.
 */
async function stationCards(
  lang: Lang,
  s: StationSections,
  o: {
    readonly page: BlockRead;
    readonly now: Date;
    readonly filter: ReturnType<typeof boardFilterOf>;
    readonly params: URLSearchParams;
    readonly api: StationApiPath;
    readonly slug: string;
    readonly reading: ReturnType<typeof readStationParts>;
    readonly area: Promise<ObjectArea>;
  },
): Promise<StationCards> {
  const [parts, placeArea] = await Promise.all([o.reading, o.area]);
  const out = renderStationSections(lang, s, { page: o.page, ...parts }, o.now, o.filter, chargingFilterOf(o.params));
  // a neighbour linked whose page only the OpenStreetMap match decided brings the notice: which one is, and the
  // match's credit, the held catalogue says; unread, the page cannot tell it owes none, so it is not shown
  let html = out.html;
  if (!html.includes(OSM_STATION_MARKER) && linkedStationSlugs(lang, html).some((x) => x !== o.slug)) {
    const catalogue = await readStationIndex(o.api.cache, o.api.timeoutMs);
    const linked = catalogue === null ? null : withLinkedOsmNotice(lang, html, catalogue);
    if (linked === null) throw new StationNoticeUnread("a linked station's OpenStreetMap notice is unread: the station catalogue did not answer");
    html = linked;
  }
  // rows #26: the live cards and the cards of the station's position refresh in place from the API (`/fragment/card`),
  // a live card with the board's choices of the address
  const choice = stationLiveChoice(o.params);
  const hooked = withRefreshHooks(lang, html, { station: o.slug, ...(choice === "" ? {} : { choice }) });
  const hookedArea = placeArea.kind === "ok" ? { kind: "ok" as const, html: withRefreshHooks(lang, placeArea.html, { station: o.slug, area: true }) } : placeArea;
  return { html: hooked, facts: out.facts, area: hookedArea, loading: { any: out.liveLoading === true || placeArea.kind === "loading", static: false } };
}

/**
 * The same page, its status and head decided by the page's own reads alone (`getStationPage`, the point's
 * description); the card reads start beside them and are awaited by the page's body (`StationPage.astro`).
 */
export async function resolveStationPageStreamed(lang: Lang, raw: string, api: StationApiPath, params: URLSearchParams = new URLSearchParams()): Promise<StationStreamAnswer> {
  const a = stationAddress(raw);
  if (a.kind === "none") return { kind: "missing" };
  if (a.kind === "respell") return { kind: "redirect", to: stationPath(lang, a.slug) };
  const t = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  const r = await api.cache.get<unknown>("/v1/stations/{stationId}/page", { stationId: a.slug, departures: 1 }, { apiLang: apiLangFor("/v1/stations/{stationId}/page", lang), essential: true, ...t });
  // the API takes the slug, so its 404 is the 404 page (keyNotFound: the operation takes the slug since the contract at ecee25e5)
  if (r.state === "not-found") return noStation(r, stationPath(lang, a.slug));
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
  // (the page's answer carries it, so nothing is asked and the cards wait for no second answer; without it, one read)
  const told = whereaboutsReadOf(page);
  if (at !== null && told === null) noteLocationAsked();
  const location = at === null ? Promise.resolve(null) : told !== null ? Promise.resolve(told) : readBlock(api.cache, lang, LOCATION_PATH, { at }, { ...t, first: true });
  const placeOf = (x: BlockRead | null | undefined) => gemeindeOf(x?.data, { nearest: true });
  // the cards are one read, asked as soon as the point's Gemeinde is known; its nearby card is the station's own
  // owner 2026-12-21: anyone but a verified crawler gets the area cards in the browser (`lib/place-cards-later.ts`): no bundle here
  const later = cardsLater();
  const bundle = at === null || later ? undefined : location.then(placeOf).then((g) => readPlaceCardsBundle(api.cache, lang, at, { ...t, ...(g === null ? {} : { placeId: g.slug, town: g.label }) }));
  const reading = readStationParts(api.cache, lang, a.slug, { ...t, at, eva: h.eva, filter, ev: chargingFilterOf(params), now, location, ...(bundle === undefined ? {} : { nearby: bundle.then((c) => c.nearby) }) });
  // the cards link the page of the station's Gemeinde from the one description of the point
  const place = bundle === undefined ? reading.then((x) => placeOf(x.location)) : location.then(placeOf);
  const areaOf = (point: string, reads?: PlaceCardReads): Promise<ObjectArea> => placeCardsArea(api.cache, lang, point, h.name, { ...t, place, open: STATION_CARDS_OPEN, ownStation: a.slug, chargingFilter: chargingFilterOf(params), ...(reads === undefined ? {} : { reads }), ...(api.now === undefined ? {} : { now: api.now() }) });
  const area = at !== null && later ? cardsLaterArea({ lang, kind: "station", at, label: h.name, own: a.slug, ev: chargingFilterForward(params) }, place) : stationArea(at, bundle, areaOf);
  const cards = stationCards(lang, s, { page, now, filter, params, api, slug: a.slug, reading, area });
  // its failure is the page body's to log and show (`streamedBlock`): marked handled here, so the time until the body
  // awaits it never makes it an unhandled rejection
  cards.catch(() => undefined);
  // the head's facts and name, as the fragment writes them (`renderStationSections`), from the page's own reads
  const located = await location;
  return { kind: "page", slug: a.slug, path: stationPath(lang, a.slug), variant: [...params.keys()].length > 0, name: stationHeadOf(stationNameHtml(h.name)).name, facts: stationFactsOf(lang, s, located), point: at !== null, cards };
}
