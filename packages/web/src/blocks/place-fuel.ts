/**
 * The place fuel card's prices from viafrei-api (viafrei-web#13), under data-steward's
 * Tankerkoenig ruling (viafrei-api#345): Tankerkönig fuel reaches the site's key only for a bounded area — the released,
 * area-bounded `listFuelOptions` at the place's point, a radius of at most `FUEL_MAX_RADIUS_M`, at most
 * `FUEL_STATIONS_READ` stations, nearest first. National and per-Land fuel are never asked.
 *
 * The prices are only ever the person-gated fragment `GET /fragment/place-fuel` (`lib/place-fuel.ts`): the page's one
 * script asks for it from this origin when the card comes into view or on a click of a grade; a crawler, a declared
 * automation agent, a HEAD, a prefetch or a prerender gets the one sentence and the API is asked nothing
 * (`personAsks(…, "fragment")`). Every answer carries `Cache-Control: private, no-store` and the `X-Robots-Tag`
 * (`fuelAnswer`). No document, JSON-LD, sitemap or llms.txt ever carries a datum of it.
 *
 * The card is the main app's (`cards/fuel/html.ts` `fuelPiece`, `presentation/place-fuel-html.ts`): the nearest
 * stations with their prices and times, the cheapest current open price per grade marked, the Tankerkönig line with the
 * MTS-K note in the same element, then OpenStreetMap's stations we hold no price for under their own line. The credit
 * and the note are the answer's own (`meta.attribution`, `meta.notes`), printed as they arrive; a card whose answer does
 * not carry the ruling's line and note verbatim is not shown (its error sentence instead), so no price ever stands
 * without them.
 */
import { factsOf, openingOf, type PlaceFacts } from "../features/facts/facts.js";
import { closedText, factsHtml, nowHtml } from "../features/facts/html.js";
import { esc } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { TAGS } from "../lib/dates.js";
import { numberFormat } from "../lib/intl-formats.js";
import { fuelAnswer, refillOf } from "../lib/fuel-fragment.js";
import { duration } from "../shared/moments.js";
import { askRefresh, fillCounter, fillOf, FUEL_FILL_HEAD_STEPS, FUEL_FILL_MIN_MS, FUEL_FILL_POLLS_SEEN, FUEL_REFRESH_BG_MS, personAsks, type FuelNote, type PostLike, type RefreshTarget } from "../lib/fuel-refresh.js";
import { PLACE_FUEL_FRAGMENT_ON, placeFuelQuery } from "../lib/place-fuel.js";
import { motorwayIpCell } from "../location/server.js";
import type { GeoIp } from "../location/geoip.js";
import { energyPath, isEnergySlug } from "../site/energy.js";
import { isPlaceSlug } from "../site/places.js";
import type { Lang } from "../site/pages.js";
import { metaOf, type Attribution } from "../shared/answer-meta.js";
import type { RenderContext } from "../shared/render-context.js";
import { olderPricesText, refreshedHtml, refreshedOn } from "../shared/refreshed.js";
import { atOf, contextOf, type BlockRead } from "./common.js";
import { creditsOf } from "../shared/credit-lines.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { SETTINGS } from "../lib/settings.js";
import { mapPart, mapSearchLink } from "./map-app.js";
import { apiLangOf } from "../api/client.js";
import { isObj, str } from "../shared/json.js";
import { nameHtml } from "../shared/html.js";

/** The ruling's credit line, verbatim: the answer must carry exactly this text, linked to `TANKERKOENIG_URL`. */
export const TANKERKOENIG_CREDIT = "Tankstellenpreise: Tankerkönig.de — MTS-K, CC BY 4.0, bearbeitet";
export const TANKERKOENIG_URL = "https://creativecommons.tankerkoenig.de";
/** The MTS-K purpose note, verbatim, in German whatever the page's language. */
export const MTSK_NOTE =
  "Hinweis zu den Kraftstoffpreisdaten (MTS-K): Diese Daten dürfen ausschließlich zum Zweck der Verbraucherinformation verwendet werden; daher ist insbesondere eine Verwendung der Daten zur Information der Mineralölwirtschaft und/oder ihrer IT-Dienstleister nicht erlaubt.";

/** The main app's inner ring (`FUEL_CARD_NEAR_M`), asked first. */
export const FUEL_NEAR_RADIUS_M = SETTINGS.fuelNearRadiusM;
/** The main app's outer ring (`FUEL_CARD_MAX_M`), asked when the inner one holds no station. */
export const FUEL_OUTER_RADIUS_M = SETTINGS.fuelOuterRadiusM;
/** The ruling's bound: no read ever asks a wider radius. */
export const FUEL_MAX_RADIUS_M = 25_000;
/** The stations listed whatever their prices (the main app's `FUEL_CARD_NEAREST`). */
export const FUEL_CARD_NEAREST = 3;
/**
 * The stations the card reads and considers: the cheapest current price of a grade is found among these, so the card
 * shows the nearest three plus every one of them holding one. The main app considers the 25 nearest
 * (`FUEL_STATIONS_CONSIDERED`, the ruling's bound), and the card shows today's behaviour: 25. `listFuelOptions` allows
 * above 10 only to a key with the scope `site`, within a radius of at most 10 km (both rings here are), so the site's
 * key must hold that scope; a key without it is answered 400 and the card shows no price.
 */
export const FUEL_STATIONS_READ = SETTINGS.fuelStationsRead;
/** The pump's column order (the main app's `FUEL_GRADE_ORDER`). */
export const GRADE_ORDER = ["e5", "e10", "diesel"] as const;
export type Grade = (typeof GRADE_ORDER)[number];
export const isGrade = (g: unknown): g is Grade => typeof g === "string" && (GRADE_ORDER as readonly string[]).includes(g);

type FuelPrice = { readonly fuel: Grade; readonly priceEur: number; readonly reportedAt: string; readonly current: boolean };
type Address = { readonly street: string | null; readonly number: string | null; readonly postcode: string | null; readonly place: string | null };
export type FuelStation = {
  readonly id: string;
  readonly name: string | null;
  readonly brand: string | null;
  readonly distanceM: number;
  readonly openingState: string;
  readonly prices: readonly FuelPrice[];
  /** `FuelStation.address` */
  readonly address: Address | null;
  /** `FuelStation.slug`: the station's own page */
  readonly slug: string | null;
  /** The row itself, for its opening (`openingOf`). */
  readonly row: Readonly<Record<string, unknown>>;
};
type OsmStation = { readonly name: string | null; readonly brand: string | null; readonly address: Address | null; readonly distanceM: number; readonly lat: number | null; readonly lon: number | null; readonly facts: PlaceFacts };


function priceOf(v: unknown): FuelPrice | null {
  if (!isObj(v) || !isGrade(v["fuel"]) || typeof v["priceEur"] !== "number" || !Number.isFinite(v["priceEur"]) || typeof v["reportedAt"] !== "string" || Number.isNaN(Date.parse(v["reportedAt"]))) return null;
  return { fuel: v["fuel"], priceEur: v["priceEur"], reportedAt: v["reportedAt"], current: v["current"] === true };
}

function addressOf(v: unknown): Address | null {
  if (!isObj(v)) return null;
  const a = { street: str(v["street"]), number: str(v["number"]), postcode: str(v["postcode"]), place: str(v["place"]) };
  return a.street === null && a.place === null ? null : a;
}

/** One station of a `listFuelOptions` answer, read for the cards; null for a row of another shape. */
export function stationOf(v: unknown): FuelStation | null {
  if (!isObj(v) || typeof v["id"] !== "string" || typeof v["distanceM"] !== "number" || !Array.isArray(v["prices"])) return null;
  const prices = v["prices"].map(priceOf);
  if (prices.includes(null)) return null;
  const slug = str(v["slug"]);
  return {
    id: v["id"],
    name: str(v["name"]),
    brand: str(v["brand"]),
    distanceM: v["distanceM"],
    openingState: typeof v["openingState"] === "string" ? v["openingState"] : "unknown",
    prices: prices as FuelPrice[],
    address: addressOf(v["address"]),
    slug: slug !== null && isEnergySlug(slug) ? slug : null,
    row: v,
  };
}

/** The main app's `distanceText`: 50 m steps below 950 m, one decimal below 10 km, whole kilometres above. */
export function distanceText(lang: Lang, metres: number): string {
  const nf = (n: number, digits: number): string => numberFormat(TAGS[lang], { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
  if (metres < 950) return `${nf(Math.max(50, Math.round(metres / 50) * 50), 0)} m`;
  const km = metres / 1000;
  return km < 9.95 ? `${nf(km, 1)} km` : `${nf(Math.round(km), 0)} km`;
}

/** A price as a pump shows it, three decimals in the page's notation ("1,859"). */
export const priceText = (lang: Lang, eur: number): string => numberFormat(TAGS[lang], { minimumFractionDigits: 3, maximumFractionDigits: 3, useGrouping: false }).format(eur);

/**
 * The foot of an answer with prices. The answer's own notes go into the Tankerkönig line (R6): the MTS-K note stands in
 * the same element as the credit. `noteHtml` marks
 * it German, whatever the language of the answer.
 */
export function fuelFootHtml(lang: Lang, ctx: RenderContext, tk: Attribution): string {
  return `<footer class="pcard__foot">${creditsOf({ ...ctx, meta: withTankerkoenigNotes(ctx.meta) }, [tk])}</footer>`;
}

/** An answer whose notes name no family, with them beside the Tankerkönig line. */
export const withTankerkoenigNotes = <M extends BlockRead["meta"]>(meta: M): M => (Object.keys(meta.notesByFamily).length > 0 ? meta : { ...meta, notesByFamily: { tankerkoenig: meta.notes } });

/** Whether the answer carries the ruling's line, linked, and its note verbatim: else no price may be shown. */
export const rulingLinesOf = (meta: BlockRead["meta"]): Attribution | null => (hasRulingNote(meta) ? rulingLineOf(meta) : null);

/** What of the ruling an answer does not carry, for the log. */
export const rulingMissing = (meta: BlockRead["meta"]): readonly string[] => [...(rulingLineOf(meta) === null ? ["the Tankerkoenig line"] : []), ...(hasRulingNote(meta) ? [] : ["the MTS-K note"])];

function rulingLineOf(meta: BlockRead["meta"]): Attribution | null {
  const a = meta.attribution.find((x) => x.family === "tankerkoenig");
  return a?.text === TANKERKOENIG_CREDIT && (a.sourceUrl ?? a.termsUrl) === TANKERKOENIG_URL ? a : null;
}

function hasRulingNote(meta: BlockRead["meta"]): boolean {
  const own = meta.notesByFamily["tankerkoenig"];
  const notes = own === undefined ? [...meta.notes.condition, ...meta.notes.purpose] : [...own.condition, ...own.purpose];
  return notes.includes(MTSK_NOTE);
}

/**
 * The card's stations: the nearest three, then every other station of the read (at most `FUEL_STATIONS_READ`)
 * holding a grade's cheapest current open price, nearest first, each once.
 */
function shownStations(all: readonly FuelStation[]): { readonly stations: readonly FuelStation[]; readonly cheapest: ReadonlySet<string>; readonly compared: number } {
  const near = [...all].sort((x, y) => x.distanceM - y.distanceM).slice(0, FUEL_STATIONS_READ);
  const best = new Map<Grade, { readonly id: string; readonly eur: number }>();
  for (const s of near) {
    if (s.openingState === "closed") continue;
    for (const p of s.prices) {
      if (!p.current) continue;
      const cur = best.get(p.fuel);
      if (cur === undefined || p.priceEur < cur.eur) best.set(p.fuel, { id: s.id, eur: p.priceEur });
    }
  }
  // "cheapest" is said of the stations read and compared, by their number ("cheapest of the 25 nearest"); one station is compared with none
  const cheapest = near.length < 2 ? new Set<string>() : new Set([...best.entries()].map(([g, b]) => `${b.id} ${g}`));
  const holders = new Set([...best.values()].map((b) => b.id));
  return { stations: near.filter((s, i) => i < FUEL_CARD_NEAREST || holders.has(s.id)), cheapest, compared: near.length };
}

/** The main app's `byGrade`: the chosen grade's column first, its priced stations first, cheapest first. */
function byGrade(stations: readonly FuelStation[], grades: readonly Grade[], grade: string | null): { readonly stations: readonly FuelStation[]; readonly grades: readonly Grade[] } {
  const chosen = grades.find((g) => g === grade);
  if (chosen === undefined) return { stations, grades };
  const holds = stations
    .flatMap((s) => (s.openingState === "closed" ? [] : s.prices.filter((p) => p.fuel === chosen).map((p) => ({ s, eur: p.priceEur }))))
    .sort((a, b) => a.eur - b.eur)
    .map((x) => x.s);
  return { stations: [...new Set([...holds, ...stations])], grades: [...new Set([chosen, ...grades])] };
}

export const addressText = (a: Address): string => [[a.street, a.number].filter((x) => x !== null).join(" "), [a.postcode, a.place].filter((x) => x !== null).join(" ")].filter((x) => x !== "").join(", ");

/** One station's head and its price table (the main app's `fuelStationsHtml`). */
function stationHtml(lang: Lang, s: FuelStation, grades: readonly Grade[], cheapest: ReadonlySet<string>, compared: number, now: Date): string {
  const c = BLOCKS_COPY[lang].fuel;
  const seen = (iso: string): string => refreshedHtml(lang, new Date(iso), now);
  const once = new Set(s.prices.map((p) => refreshedOn(lang, new Date(p.reportedAt), now))).size <= 1;
  const badge = `<span class="fuelst__brand"${s.brand === null ? "" : ' translate="no"'}>${esc(s.brand ?? c.independent)}</span>`;
  const own = s.name === null || s.name.toLowerCase() === (s.brand ?? "").toLowerCase() ? "" : ` <strong>${nameHtml(s.name)}</strong>`;
  const who = s.slug === null ? `${badge}${own}` : `<a class="fuelst__page" href="${esc(energyPath("fuel", lang, s.slug))}">${badge}${own}</a>`;
  const addr = s.address === null ? "" : ` <span class="pcard__addr">${nameHtml(addressText(s.address))}</span>`;
  const closed = s.openingState === "closed";
  const first = s.prices[0];
  const headSeen = !closed && first !== undefined && once ? ` <span class="fuelst__seen">${seen(first.reportedAt)}</span>` : "";
  // A priced station's point never goes into a link (the data steward, 2026-10-13 (a)): its map link searches the
  // printed address (the main app's `mapSearchLink`, (a′)); none without an address.
  const search = s.address === null ? "" : mapSearchLink(lang, addressText(s.address));
  const searchPart = search === "" ? "" : ` · ${search}`;
  const head = `<div class="fuelst__head">${who}${addr} <span class="fuelst__where">${esc(distanceText(lang, s.distanceM))}${searchPart}</span>${headSeen}</div>`;
  const state = (t: string): string => `<span class="pcard__fuelstate">${esc(t)}</span>`;
  const f = openingOf(s.row, now);
  if (closed) return head + state(closedText(lang, f, now) ?? c.closed) + factsHtml(lang, f, now);
  if (s.prices.length === 0) return head + state(c.noPrice) + nowHtml(lang, f, now) + factsHtml(lang, f, now);
  const cell = (g: Grade): string => {
    const p = s.prices.find((x) => x.fuel === g);
    if (p === undefined) return `<td><span aria-hidden="true">–</span><span class="visually-hidden">${esc(c.noGrade)}</span></td>`;
    const text = priceText(lang, p.priceEur);
    const best = cheapest.has(`${s.id} ${g}`);
    const mark = best ? ` <span class="fuelst__best">${esc(plural(lang, c.cheapestMark, compared))}</span>` : "";
    const when = once ? "" : `<span class="fuelst__seen">${seen(p.reportedAt)}</span>`;
    const spoken = `${text} ${c.unit}`;
    return `<td${best ? ' class="fuelst__cheapest"' : ""}><span class="fuelst__price num" aria-hidden="true">${esc(text.slice(0, -1))}<sup>${esc(text.slice(-1))}</sup></span><span class="visually-hidden">${esc(spoken)}</span>${mark}${when}</td>`;
  };
  const columns = grades.map((g) => `<th scope="col">${esc(c.grades[g])}</th>`).join("");
  return (
    head +
    `<div class="fuelst__wrap"><table class="fuelst"><caption>${esc(fill(c.caption, { u: c.unit }))}</caption>` +
    `<thead><tr>${columns}</tr></thead>` +
    `<tbody><tr>${grades.map(cell).join("")}</tr></tbody></table></div>` +
    nowHtml(lang, f, now) +
    factsHtml(lang, f, now)
  );
}

/** The fragment's root with nothing in it: the page's script hides the card. */
export const FUEL_NONE = `<div class="place-fuel place-fuel--none"></div>`;
const ROOT = `<div class="place-fuel">`;

/** The sentence a request that is not a person's view gets: no datum, and nothing was asked. */
export const placeFuelRefused = (lang: Lang): string => `${ROOT}<p class="pcard__note">${esc(BLOCKS_COPY[lang].fuel.viewOnly)}</p></div>`;
/** The card's error sentence: an answer the site cannot show (no ruling line, a broken shape). */
export const placeFuelError = (lang: Lang): string => `${ROOT}<p class="pcard__lead">${esc(BLOCKS_COPY[lang].fuel.error)}</p></div>`;

/** The fuel answer read for a place: the read and the ring it was asked in. */
type FuelRead = { readonly read: FuelBlock; readonly radiusM: number };
/** A `listFuelOptions` read: the block's frame and the envelope's `osmWithoutPrice`. */
type FuelBlock = BlockRead & { readonly osm?: unknown };

/**
 * The card from one `listFuelOptions` answer: the fragment's body, the empty root when no station stands in the ring,
 * the error sentence when the answer does not hold. `grade` is the visitor's chosen column (its shape checked).
 */
export function renderPlaceFuel(lang: Lang, f: FuelRead, grade: string | null, now: Date = atOf(f.read), o: { readonly gradeSwitch?: boolean } = {}): string {
  const c = BLOCKS_COPY[lang].fuel;
  if (!Array.isArray(f.read.data)) return placeFuelError(lang);
  const all = f.read.data.map(stationOf);
  if (all.includes(null)) return placeFuelError(lang);
  if (all.length === 0) return FUEL_NONE;
  const tk = rulingLinesOf(f.read.meta);
  if (tk === null) return placeFuelError(lang);
  const shown = shownStations(all as FuelStation[]);
  const held = GRADE_ORDER.filter((g) => shown.stations.some((s) => s.openingState !== "closed" && s.prices.some((p) => p.fuel === g)));
  const order = byGrade(shown.stations, held, grade);
  const ctx: RenderContext = contextOf(lang, f.read);
  const ring = `${numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(f.radiusM / 1000)} km`;
  // the grade switch only where the page's script binds it (`placeFuelScript`, the slot's `.pcard__fuelout`): the
  // digest draws it in its `fuel` route's body alone (`fuelSwitch`), never in the cards it renders whole
  const gradeSwitch =
    o.gradeSwitch === false || order.grades.length < 2
      ? ""
      : `<p class="fuelg" role="group" aria-label="${esc(c.sortBy)}"><span class="fuelg__label">${esc(c.sortBy)}</span> ` +
        order.grades.map((g) => `<button type="button" class="chip fuelg__opt" value="${g}" aria-pressed="${g === grade ? "true" : "false"}">${esc(c.grades[g])}</button>`).join(" ") +
        `</p>`;
  const items = order.stations.map((s) => `<li>${stationHtml(lang, s, order.grades, shown.cheapest, shown.compared, now)}</li>`).join("");
  const list = `<ul class="pcard__list">${items}</ul>`;
  const older = olderPricesText(lang, shown.stations.flatMap((s) => (s.openingState === "closed" ? [] : s.prices)));
  const notes = [...(shown.cheapest.size > 0 ? [c.note] : []), ...(older === null ? [] : [older]), ...(f.read.stale ? [c.stale] : [])].map((n) => `<p class="pcard__note">${esc(n)}</p>`).join("");
  const osm = osmHtml(lang, ctx, f.read, now);
  return (
    ROOT +
    `<p class="pcard__lead">${esc(fill(c.nearest, { d: ring }))}</p>` +
    gradeSwitch +
    list +
    notes +
    `${fuelFootHtml(lang, ctx, tk)}` +
    osm +
    `</div>`
  );
}

/** OpenStreetMap's stations we hold no price for (`osmWithoutPrice`), under their own line, with no state and no price. */
function osmHtml(lang: Lang, ctx: RenderContext, r: FuelBlock, now: Date): string {
  const raw = r.osm;
  const rows: OsmStation[] = (Array.isArray(raw) ? raw : []).flatMap((v): OsmStation[] =>
    isObj(v) && typeof v["distanceM"] === "number"
      ? [{ name: str(v["name"]), brand: str(v["brand"]), address: addressOf(v["address"]), distanceM: v["distanceM"], lat: isObj(v["location"]) && typeof v["location"]["lat"] === "number" ? v["location"]["lat"] : null, lon: isObj(v["location"]) && typeof v["location"]["lon"] === "number" ? v["location"]["lon"] : null, facts: { ...factsOf(v, now, "fuel"), address: undefined, ...(str(v["name"]) === null ? { brand: undefined } : {}) } }]
      : [],
  );
  const line = ctx.meta.attribution.find((a) => a.family === "osm");
  if (rows.length === 0 || line === undefined) return "";
  const c = BLOCKS_COPY[lang].fuel;
  const items = rows.map((o) => {
    const label = o.name ?? o.brand;
    const name = label === null ? "" : `${nameHtml(label)} `;
    const addr = o.address === null ? "" : `<span class="pcard__addr">${nameHtml(addressText(o.address))}</span> `;
    // an OpenStreetMap row has no price, so its own point is linked (the main app's `mapPart`)
    return `<li>${name}${addr}· ${esc(distanceText(lang, o.distanceM))} — ${esc(c.osmNoPrice)}${mapPart(lang, o.lat, o.lon)}${nowHtml(lang, o.facts, now)}${factsHtml(lang, o.facts, now)}</li>`;
  });
  return `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(c.osm)}</strong></p><ul class="pcard__list">${items.join("")}</ul>${creditsOf({ ...ctx, meta: { ...ctx.meta, notes: { condition: [], purpose: [] }, notesByFamily: { osm: { condition: [], purpose: [] } } } }, [line])}</div>`;
}

/**
 * The prices around a point, asked in the inner ring and, when it holds no station, the outer one — never wider than
 * the ruling's bound, never more than `FUEL_STATIONS_READ` stations, nearest first. Null when the API did not answer.
 */
export async function readPlaceFuel(cache: ApiCache, lang: Lang, at: string, o: { readonly timeoutMs?: number } = {}): Promise<FuelRead | null> {
  // both rings lie within the ruling's bound (FUEL_OUTER_RADIUS_M ≤ FUEL_MAX_RADIUS_M, held by the tests)
  const near = await readFuelEnvelope(cache, lang, at, FUEL_NEAR_RADIUS_M, o);
  if (near === null) return null;
  if (!Array.isArray(near.data) || near.data.length > 0) return { read: near, radiusM: FUEL_NEAR_RADIUS_M };
  const outer = await readFuelEnvelope(cache, lang, at, FUEL_OUTER_RADIUS_M, o);
  return outer === null ? null : { read: outer, radiusM: FUEL_OUTER_RADIUS_M };
}

/** One read through the site cache, with the envelope's `osmWithoutPrice` kept beside the data; null when it did not hold. */
async function readFuelEnvelope(cache: ApiCache, lang: Lang, at: string, radiusM: number, o: { readonly timeoutMs?: number }): Promise<FuelBlock | null> {
  const params = { at, radius_m: radiusM, limit: FUEL_STATIONS_READ, sort: "distance" } as const;
  const answer = await cache.get<unknown>("/v1/fuel-options", params, { apiLang: apiLangOf(lang), ...o });
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const e = answer.envelope as unknown as Record<string, unknown>;
  const meta = metaOf(e["meta"]);
  return meta === null ? null : { data: e["data"], meta, heldMs: answer.ageMs, stale: answer.state === "stale", osm: e["osmWithoutPrice"] };
}

/**
 * The point of a place by its slug: the overview's place (`getPlaceOverview`, its id or its slug). Null for
 * no place (a malformed slug; the API's 404), undefined when it could not be read (a 503).
 */
export async function placePointOf(cache: ApiCache, lang: Lang, slug: string, o: { readonly timeoutMs?: number } = {}): Promise<string | null | undefined> {
  if (!isPlaceSlug(slug)) return null;
  const answer = await cache.get<unknown>("/v1/places/{placeId}/overview", { placeId: slug }, { apiLang: apiLangOf(lang), ...o });
  // the API takes the slug, so its 404 is no place
  if (answer.state === "not-found") return null;
  if (answer.state !== "fresh" && answer.state !== "stale") return undefined;
  const place = isObj(answer.envelope.data) ? answer.envelope.data["place"] : null;
  const loc = isObj(place) ? place["location"] : null;
  if (!isObj(loc) || typeof loc["lat"] !== "number" || typeof loc["lon"] !== "number") return undefined;
  return `${loc["lat"].toFixed(5)},${loc["lon"].toFixed(5)}`;
}

/** The read without the station whose page slug is `slug` (rows of another shape stay, for `renderPlaceFuel` to judge). */
function withoutStation(f: FuelRead, slug: string): FuelRead {
  if (!Array.isArray(f.read.data)) return f;
  const data: unknown[] = f.read.data.filter((r: unknown) => !(isObj(r) && r["slug"] === slug));
  return { ...f, read: { ...f.read, data } };
}

type PlaceFuelApiOptions = {
  readonly cache: ApiCache;
  readonly timeoutMs: number;
  readonly now?: () => Date;
  /** #712: the site door a person's view asks first (none: nothing asked), and an injectable POST for the tests. */
  readonly refreshUrl?: RefreshTarget | undefined;
  readonly refreshFetch?: PostLike;
};

/**
 * `GET /fragment/place-fuel` on the API path: 404 for a malformed request or a slug that is no place, the sentence with
 * no read for a request that is not a person's view, 503 when the place could not be read, 502 when the prices could
 * not, else 200 with the card. A pager's page (`from`) is not this path's: its card lists no more than it shows.
 */
export async function placeFuelApiRoute(req: Request, o: PlaceFuelApiOptions): Promise<Response> {
  const q = placeFuelQuery(new URL(req.url));
  if (q?.page !== "") return fuelAnswer(404, "");
  const lang = q.lang as Lang;
  // (h) the off switch and (c) the D4 gate: anything but a person's view is the sentence, and the API is asked nothing
  const person = PLACE_FUEL_FRAGMENT_ON && personAsks({ method: req.method, headers: req.headers, url: req.url }, "fragment");
  if (!person) return fuelAnswer(200, placeFuelRefused(lang));
  const at = await placePointOf(o.cache, lang, q.slug, { timeoutMs: o.timeoutMs });
  if (at === null) return fuelAnswer(404, "");
  if (at === undefined) return fuelAnswer(503, "");
  // #712: a person's view asks the site door first, about the place's point answered as its Gemeinde (`snap`, #564);
  // `held=1` (the home's automatic reload) asks nothing. A refresh still pending in the queue is wrapped to be re-read
  // (`data-vf-refill`) until it settles.
  const reqUrl = new URL(req.url);
  const note = q.held ? null : await askRefresh(`pt:${at}`, { url: o.refreshUrl, timeoutMs: FUEL_REFRESH_BG_MS, snap: true, ...(o.refreshFetch === undefined ? {} : { fetchImpl: o.refreshFetch }) });
  const polls = fillCounter(Number(reqUrl.searchParams.get("polls")), FUEL_FILL_POLLS_SEEN);
  const head = fillCounter(Number(reqUrl.searchParams.get("head")), FUEL_FILL_HEAD_STEPS);
  const next = fillOf(note, polls > 0 ? "fill" : "page", polls, head);
  const f = await readPlaceFuel(o.cache, lang, at, { timeoutMs: o.timeoutMs });
  if (f === null) return fuelAnswer(502, "");
  const grade = /grade=([a-z0-9_]{1,16})/.exec(q.grade)?.[1] ?? null;
  // #1188 AC 2: under a fuel station's own page its station is no row of the card (`not`, a page slug by its shape)
  const own = q.not === "" ? null : q.not.slice("&not=".length);
  const drawn = renderPlaceFuel(lang, own === null ? f : withoutStation(f, own), grade, o.now?.());
  const card = drawn === FUEL_NONE ? drawn : withFuelNote(drawn, fuelNoteHtml(lang, note));
  // an empty card has no place for the wait, and is not asked again
  return fuelAnswer(200, next === null ? card : refillOf("place-fuel", card, next.delayMs ?? FUEL_FILL_MIN_MS, next.polls, next.head));
}

/**
 * The refresh's outcome as one line under the prices (the main app's place card): asked just now, waiting (with the
 * queue place when it waits), not answered, or paused (#1221, owner 2026-11-08: "if the limit is over we must show the
 * last available data": the budget is spent, so the newest prices held stand, said so). Nothing when nothing was asked.
 */
export function fuelNoteHtml(lang: Lang, n: FuelNote | null): string {
  if (n === null) return "";
  const r = BLOCKS_COPY[lang].fuelRefresh;
  const text =
    n.state === "pending" && n.queue !== undefined && n.queue.position >= 1
      ? fill(r.queued, { n: String(n.queue.position), t: duration(lang, Math.max(60, Math.ceil((n.queue.etaMs ?? 0) / 60_000) * 60)) })
      : r[n.state];
  return `<p class="pcard__fresh pcard__fresh--${n.state}">${esc(text)}</p>`;
}

/** The card with the note as its last line (inside its root element); no note leaves it as it is. */
function withFuelNote(card: string, note: string): string {
  const end = card.lastIndexOf("</div>");
  return card.slice(0, end) + note + card.slice(end);
}

/**
 * The fuel index's place on the API path (`fuelHereOf`'s): the visitor's IP cell described by `describeLocation`, its
 * Gemeinde's name and (`LocationData.gemeinde.slug`) its place page. A per-visitor read, never kept; no
 * fuel datum is read here.
 */
export async function fuelHereFromApi(
  headers: { get(n: string): string | null },
  lang: Lang,
  o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly geoipFile: string | undefined; readonly geo?: GeoIp | null },
): Promise<{ readonly label: string; readonly slug: string } | null> {
  const cell = motorwayIpCell(headers, o);
  const at = /^(?:pt:)?(-?\d{1,3}(?:\.\d+)?,-?\d{1,3}(?:\.\d+)?)$/u.exec(cell.at ?? "")?.[1];
  if (at === undefined) return null;
  return gemeindeOfPoint(o.cache, lang, at, { timeoutMs: o.timeoutMs, visitor: true });
}

/**
 * The Gemeinde a point lies in, by `describeLocation` (`LocationData.gemeinde`): its name and its place page's slug;
 * null outside Germany, for a slug that is no place page, or when the read did not answer. A page's own point is kept
 * (`SITE_CACHE_RULES["/v1/location"]`, api/cache.ts). `visitor`: the point is a visitor's own cell (the fuel index's IP
 * cell), marked as the visitor's read and never kept. `nearest`: also the Gemeinde that is only the nearest one
 * (`inside` false), see `gemeindeOf`. `first`: the read starts with the pages' own reads (`CachedReadOptions.first`).
 */
export async function gemeindeOfPoint(cache: ApiCache, lang: Lang, at: string, o: { readonly timeoutMs?: number; readonly visitor?: boolean; readonly nearest?: boolean; readonly first?: boolean } = {}): Promise<{ readonly label: string; readonly slug: string } | null> {
  const answer = await cache.get<unknown>("/v1/location", { at }, { apiLang: apiLangOf(lang), ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }), ...(o.visitor === true ? { visitor: true } : {}), ...(o.first === true ? { first: true } : {}) });
  return answer.state !== "fresh" && answer.state !== "stale" ? null : gemeindeOf(answer.envelope.data, o.nearest === true ? { nearest: true } : {});
}

/**
 * `LocationData.gemeinde` of a `describeLocation` answer's data, when it has a place page: the Gemeinde the position
 * lies in. `nearest`: also the one that is only the nearest Gemeinde (`inside` false), as the digest's cards around a
 * point link the page of the point's NEAREST Gemeinde (place-service.ts, `judgePosition`'s `nearest`); without it
 * (the fuel index's "your place") only the town the position lies in.
 */
export function gemeindeOf(data: unknown, o: { readonly nearest?: boolean } = {}): { readonly label: string; readonly slug: string } | null {
  const g = isObj(data) ? data["gemeinde"] : null;
  if (!isObj(g) || (g["inside"] === false && o.nearest !== true)) return null;
  const label = str(g["name"]);
  const slug = str(g["slug"]);
  return label === null || slug === null || !isPlaceSlug(slug) ? null : { label, slug };
}
