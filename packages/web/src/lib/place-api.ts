/**
 * A place's cards from viafrei-api, for every key the site hands on (the site reads no digest, owner 2026-12-10):
 *  - `slug:<slug>`: the Gemeinde's page — GET /v1/places/{slug}/overview names its point, the cards are read there
 *    (`listPlaceCards`, bundled, or one read each), the place's live answers beside them for a person's view;
 *  - `ags:<key>`: the Gemeinde's page by its official key, turned into its slug by the place catalogue
 *    (`lib/place-catalogue.ts`, Release A `min_population=0`);
 *  - `pt:<lat,lon>`: the cards around a point under its nearest Gemeinde's name (`snap`: the Gemeinde's own cards, the
 *    IP rung's); a point no Gemeinde lies near is `far` (the page shows all of Germany); one outside Germany near it is
 *    answered as its nearest Gemeinde's (`outside: "border"`);
 *  - `dst:`, `plz:`, `poi:`: a picked district, postcode or point of interest (`blocks/place-pick.ts`).
 * `failed` is an answer that did not arrive (asked again by the page's filler), `missing` the API's own "no such place".
 */
import type { ApiCache } from "../api/cache.js";
import { API_MAX_TIMEOUT_MS, apiLangOf } from "../api/client.js";
import { readPlacePunctuality } from "../blocks/place-punctuality.js";
import { readTownSpeed } from "../blocks/speed-town.js";
import { placeCardsArea, type PlaceOutside, placeCardsNow, renderPlaceCards } from "../features/place/set.js";
import { namedPointOf } from "../blocks/place-cards.js";
import { COUNTED_AS } from "../features/town-energy/rules.js";
import { stationLinksOf } from "../features/place/station-links.js";
import { placeChargingFilter, placeChargingReads } from "../features/place/charging-read.js";
import { blockReads, readPlaceCards, readPlaceCardsBundle } from "../features/place/reads.js";
import { speedCellAt } from "../features/place/speed-read.js";
import { chargingFilterOf } from "../blocks/charging-filter-bar.js";
import { contextOf, readBlock } from "../blocks/common.js";
import { creditsOf } from "../shared/credit-lines.js";
import { keptByReader } from "./degraded.js";
import { gemeindeOf } from "../blocks/place-fuel.js";
import { pickCardsHtml, placePointOfPickFromApi } from "../blocks/place-pick.js";
import { isPickKey, pointOfKey } from "../location/ladder.js";
import type { EnergyKind } from "../site/energy.js";
import type { Lang } from "../site/pages.js";
import { isPlaceSlug } from "../site/places.js";
import { EMPTY_ASKS } from "./ask.js";
import { readWithin } from "./failed-reads.js";
import { personAsks, type AskingRequest } from "./fuel-refresh.js";
import { toldBy } from "./page-answer.js";
import type { PlaceFragment } from "./place.js";
import { PLACE_ASKS_SSR_MS, readPlaceAsks, spliceAnswers } from "./place-asks.js";
import { heldAgsOfSlug, heldCountsOfSlug, slugOfAgs } from "./place-catalogue.js";
import { withRefreshHooks } from "./card-hooks.js";
import { isObj } from "../shared/json.js";

export type PlaceApiOptions = {
  readonly cache: ApiCache;
  readonly timeoutMs?: number;
  readonly now?: () => Date;
  /** The request the cards are for: a person's view gets the cards' live answers (`personAsks`), and a pick's prices. */
  readonly request?: AskingRequest;
  /** How a person's view is told (`document` for a page, `fragment` for the page's script); default `document`. */
  readonly view?: "document" | "fragment";
  /** Answer a point as its Gemeinde (the IP rung). */
  readonly snap?: boolean;
  /** How long a person's view waits for the live answers once the cards are in (default `PLACE_ASKS_SSR_MS`). */
  readonly asksMs?: number;
  /** #1081: the address's charging filter as forwarded (`chargingFilterForward`: `ev_kw=fast&…`), "" or absent for none. */
  readonly ev?: string;
  /**
   * The place index the process holds (`cachedPlaceIndex`, the place page's `index`): a slug's key for the stations
   * card's region lead is taken from it without waiting. Absent, or not yet held: no region lead.
   */
  readonly index?: ApiCache;
  /** The same index for a card read anew alone: what we know to charge and to fill up at there, whose pages the card links. Absent: `index`. */
  readonly towns?: ApiCache;
};

type PlaceApiAnswer =
  | { readonly kind: "place"; readonly place: PlaceFragment }
  /** The API holds no place of the slug; `told`: what that says of its page's address (`lib/page-answer.ts`). */
  | { readonly kind: "missing"; readonly told?: ReturnType<typeof toldBy> }
  | { readonly kind: "far" }
  | { readonly kind: "failed" };


const asking = (o: PlaceApiOptions): boolean => o.request !== undefined && personAsks(o.request, o.view ?? "document");

/** Which pages of its own on fuel and charging a town has. */
const energyPagesOf = (index: ApiCache | undefined, slug: string): readonly EnergyKind[] => {
  const n = index === undefined ? {} : heldCountsOfSlug(index, slug);
  return (["fuel", "charging"] as const).filter((kind) => (n[COUNTED_AS[kind]] ?? 0) > 0);
};

/** The official key an overview gives as its place's id; null for any other id. */
function agsOf(overview: unknown): string | null {
  const place = isObj(overview) ? overview["place"] : null;
  const id = isObj(place) ? place["id"] : null;
  return typeof id === "string" && /^\d{8}$/u.test(id) ? id : null;
}

/** The Gemeinde's cards by its page's slug: the overview's point, the cards read there, the live answers spliced in. */
export async function slugCardsFromApi(lang: Lang, slug: string, o: PlaceApiOptions, outside?: PlaceOutside): Promise<PlaceApiAnswer> {
  if (!isPlaceSlug(slug)) return { kind: "missing" };
  const t0 = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  // one deadline for the cards: the reads after the place's own lookup are given what is left of it
  const endsAt = Date.now() + (o.timeoutMs ?? API_MAX_TIMEOUT_MS);
  // the place's official key from the held place index, never waited for: the stations card's region lead is read by
  // it; a process that does not hold the index yet renders the card without the lead
  const key = o.index === undefined ? undefined : heldAgsOfSlug(o.index, slug);
  const ov = await o.cache.get<unknown>("/v1/places/{placeId}/overview", { placeId: slug }, { apiLang: apiLangOf(lang), first: true, ...t0 });
  if (ov.state === "not-found") return { kind: "missing", told: toldBy(ov) };
  if (ov.state !== "fresh" && ov.state !== "stale") return { kind: "failed" };
  const named = namedPointOf(ov.envelope.data);
  if (named === null) return { kind: "failed" };
  const { name, at } = named;
  const left = { timeoutMs: Math.max(1, endsAt - Date.now()) };
  const cards = readPlaceCardsBundle(o.cache, lang, at, { ...left, placeId: slug, town: name });
  // a person's view asks the cards' live answers beside the cards' reads; a crawler, a prefetch or a HEAD gets the
  // cards with their questions alone
  const answers = asking(o) ? readPlaceAsks(o.cache, lang, at, cards, { ...left, placeName: name }) : null;
  // #1081: the charging card's filter over its circle, read once beside the cards (and, for a choice, narrowed by the API)
  const filter = chargingFilterOf(new URLSearchParams(o.ev ?? ""));
  // the region lead's two reads start with the cards' and share their deadline; a failed one leaves the lead out or says so
  const punctRead = typeof key === "string" ? readPlacePunctuality(o.cache, lang, key.slice("ags:".length), left) : Promise.resolve(undefined);
  // the municipality's speed-check list by street, which the API gives by its key only: one read more, held an hour, and
  // waited for a short time of its own (`PLACE_SPEED_TOWN_WAIT_MS`)
  const speedTownRead = typeof key === "string" ? readTownSpeed(o.cache, lang, speedCellAt(at), key.slice("ags:".length), left) : Promise.resolve(undefined);
  const [cardReads, ev, punct, speedTown] = await Promise.all([cards, placeChargingReads(o.cache, lang, at, filter, left), punctRead, speedTownRead]);
  // not one card came: a person's page has each card say so, with its own way to ask again; for whoever keeps the answer it
  // is a failed read, never a page of nothing but errors
  if (keptByReader(o.request) && blockReads(cardReads).every((r) => r === null || r === undefined)) return { kind: "failed" };
  const chargingFilter = placeChargingFilter(filter, cardReads.charging, ev);
  const reads = { ...cardReads, ...(punct ?? {}), ...(speedTown === undefined ? {} : { speedTown }) };
  const stations = await stationLinksOf(o.cache, reads.stops, Math.max(1, endsAt - Date.now()));
  const now = o.now?.() ?? new Date();
  // answers beside the cards' questions: one not in stays away without a word, as the question itself stands (noted)
  const asks = (answers === null ? null : await readWithin("place answers", answers, o.asksMs ?? PLACE_ASKS_SSR_MS)) ?? EMPTY_ASKS;
  const cardsHtml = spliceAnswers(renderPlaceCards(lang, reads, { label: name, slug, energy: energyPagesOf(o.towns ?? o.index, slug), ags: typeof key === "string" ? key.slice("ags:".length) : agsOf(ov.envelope.data), now: placeCardsNow(reads, now), chargingFilter, ...(stations === undefined ? {} : { stations }), ...(outside === undefined ? {} : { outside }) }), lang, asks, now);
  // rows #13: each card refreshes in place from the API (`/fragment/card`, its ↻ and its cadence)
  const html = withRefreshHooks(lang, cardsHtml, { place: slug });
  return { kind: "place", place: { html, at: `slug:${slug}`, label: name, point: false, slug } };
}

/**
 * #1070: a position outside Germany (`mayLieOutsideGermany`, so `describeLocation` names no Gemeinde) whose nearest
 * German municipality lies at most this far is a border case: that town's cards under the honest line; farther, all of
 * Germany. The digest's rule (`BORDER_NEAR_M`).
 */
export const BORDER_NEAR_M = 30_000;

/**
 * #1070: the nearest German town of a position that may lie outside Germany, within {@link BORDER_NEAR_M}; null
 * otherwise: `borderGemeinde`, the nearest Gemeinde by its centroid.
 */
export function borderTownOf(data: unknown): { readonly name: string; readonly metres: number; readonly at: string } | null {
  if (!isObj(data) || data["mayLieOutsideGermany"] !== true) return null;
  const m = data["borderGemeinde"];
  const loc = isObj(m) ? m["location"] : null;
  if (!isObj(m) || !isObj(loc) || typeof m["name"] !== "string" || typeof m["distanceM"] !== "number" || typeof loc["lat"] !== "number" || typeof loc["lon"] !== "number") return null;
  if (m["distanceM"] > BORDER_NEAR_M || m["name"].trim() === "") return null;
  return { name: m["name"].trim(), metres: m["distanceM"], at: `${loc["lat"].toFixed(5)},${loc["lon"].toFixed(5)}` };
}

/**
 * #1070: a border position's cards — its nearest German town's own page cards, under the line that says the position
 * lies outside Germany and how far that town is. The town's point is described once more to find its Gemeinde's page.
 */
async function borderCardsFromApi(lang: Lang, town: { readonly name: string; readonly metres: number; readonly at: string }, o: PlaceApiOptions, near: Pick<PlaceOutside, "crossings" | "credit"> = {}): Promise<PlaceApiAnswer> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const there = await o.cache.get<unknown>("/v1/location", { at: town.at }, { apiLang: apiLangOf(lang), ...t });
  if (there.state !== "fresh" && there.state !== "stale") return { kind: "failed" };
  const g = gemeindeOf(there.envelope.data, { nearest: true });
  if (g === null) return { kind: "far" };
  const r = await slugCardsFromApi(lang, g.slug, o, { place: g.label, metres: town.metres, ...near });
  return r.kind === "place" ? { kind: "place", place: { ...r.place, outside: "border" } } : r;
}

/**
 * #1070: the motorway border crossings near a border position (`include=border_crossings`, asked only once the
 * position's own answer says it may lie outside Germany, so a point in Germany's read stays as it was), and the credit
 * of their register; none when the read fails or names none.
 */
async function borderCrossingsAt(lang: Lang, point: string, o: PlaceApiOptions): Promise<Pick<PlaceOutside, "crossings" | "credit">> {
  const r = await readBlock(o.cache, lang, "/v1/location", { at: point, include: "border_crossings" }, o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs });
  const rows = r === null || !isObj(r.data) || !Array.isArray(r.data["borderCrossings"]) ? [] : r.data["borderCrossings"];
  const crossings = rows.filter(isObj).flatMap((c) => (typeof c["road"] === "string" && typeof c["distanceM"] === "number" ? [{ road: c["road"], name: typeof c["name"] === "string" ? c["name"] : "", metres: c["distanceM"] }] : []));
  if (r === null || crossings.length === 0) return {};
  const lcl = r.meta.attribution.filter((a) => a.family === "bast_lcl");
  return { crossings, credit: lcl.length === 0 ? "" : creditsOf(contextOf(lang, r), lcl) };
}

/** The Gemeinde's official key (`LocationData.gemeinde.code`, eight digits) as the stations card's region lead reads it, when named. */
const gemeindeKeyOf = (gem: unknown): { readonly ags?: string } => (isObj(gem) && typeof gem["code"] === "string" && /^\d{8}$/u.test(gem["code"]) ? { ags: gem["code"] } : {});

/** The cards around a point: its nearest Gemeinde's (`snap`: that Gemeinde's own page cards), `far` for none near. */
async function pointCardsFromApi(lang: Lang, point: string, o: PlaceApiOptions): Promise<PlaceApiAnswer> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  // #1166: one deadline for the cards, as the slug path's. The point is known before it is described, so its own cards
  // are asked beside the description; only the Gemeinde's (its neighbouring towns, its zone) wait for its name, with what
  // is left of the deadline then. A snapped point reads its Gemeinde's page cards instead. When the description fails,
  // or names no Gemeinde (far from Germany, a border's town), the early reads are given up (`early`): queued, they leave
  // the limiter's queue; in flight, their calls are aborted, unless another page waits on the same read; an answer that
  // already landed is kept in the cache. A struggling API is not asked ten reads per fill for cards nobody shows.
  const endsAt = Date.now() + (o.timeoutMs ?? API_MAX_TIMEOUT_MS);
  // the description first and on the first lane, as the slug path's lookup: the cards asked beside it never hold it back
  const described = o.cache.get<unknown>("/v1/location", { at: point }, { apiLang: apiLangOf(lang), first: true, ...t });
  const early = new AbortController();
  const cardReads = o.snap === true ? undefined : readPlaceCards(o.cache, lang, point, { ...t, signal: early.signal });
  const where = await described;
  if (where.state !== "fresh" && where.state !== "stale") {
    early.abort();
    return { kind: "failed" };
  }
  const g = gemeindeOf(where.envelope.data, { nearest: true });
  if (g === null) {
    early.abort();
    const town = borderTownOf(where.envelope.data);
    return town === null ? { kind: "far" } : borderCardsFromApi(lang, town, o, await borderCrossingsAt(lang, point, o));
  }
  const gem = isObj(where.envelope.data) ? where.envelope.data["gemeinde"] : null;
  const outside = isObj(gem) && gem["inside"] === false ? ({ outside: "border" } as const) : {};
  if (o.snap === true) {
    const r = await slugCardsFromApi(lang, g.slug, o);
    return r.kind === "place" ? { kind: "place", place: { ...r.place, ...outside } } : r;
  }
  const area = await placeCardsArea(o.cache, lang, point, g.label, { ...t, endsAt, place: { ...g, ...gemeindeKeyOf(gem) }, regionLead: true, ...(cardReads === undefined ? {} : { cardReads }), ...(o.now === undefined ? {} : { now: o.now() }) });
  if (area.kind !== "ok") return { kind: "failed" };
  return { kind: "place", place: { html: area.html, at: `pt:${point}`, label: g.label, point: true, ...outside } };
}

/** A place key's cards from the API (see the module's note). */
export async function placeAnswerFromApi(at: string, lang: Lang, o: PlaceApiOptions): Promise<PlaceApiAnswer> {
  if (at.startsWith("slug:")) return slugCardsFromApi(lang, at.slice("slug:".length), o);
  if (/^ags:\d{8}$/u.test(at)) {
    const slug = await slugOfAgs(o.cache, at, o.timeoutMs);
    if (slug === undefined) return { kind: "failed" };
    return slug === null ? { kind: "missing" } : slugCardsFromApi(lang, slug, o);
  }
  const named = pointOfKey(at);
  const point = named === null ? null : `${named.lat.toFixed(5)},${named.lon.toFixed(5)}`;
  // a point snapped to its place keeps that place's key (`slug:kehl`); an unsnapped one keeps the key asked, as today's:
  // the device's cell (`pt:50.945,6.96`) goes back unchanged, never re-written as the five-decimal point the API is
  // asked at, which the visitor's island would then remember
  if (point !== null) {
    const a = await pointCardsFromApi(lang, point, o);
    return a.kind === "place" && a.place.at.startsWith("pt:") ? { ...a, place: { ...a.place, at } } : a;
  }
  if (!isPickKey(at)) return { kind: "missing" };
  const p = await placePointOfPickFromApi(at, lang, o);
  if (p.kind !== "point") return p;
  const html = await pickCardsHtml(lang, p, o, o.request !== undefined && personAsks(o.request, o.view ?? "document"));
  return html === null ? { kind: "failed" } : { kind: "place", place: { html, at, label: p.label, point: true } };
}
