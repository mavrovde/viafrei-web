/**
 * A place's cards with ViaFrei's live answers under their questions (#745,
 * owner 2026-10-15: "Can you call mcp based on location?").
 *
 * Every place card already asks its question ("Fragen Sie Ihren
 * KI-Assistenten: …", the digest's `pcard__ask` line). For the cards whose
 * question one of the digest's per-Gemeinde asks of viafrei-mcp answers (the main app's 2.6.60), the shell puts
 * that answer directly under the question: warnings, roads, the pharmacy (#1117: the health card), charging and
 * the city parking card (a car park, `kind: car_park`, since #799 split off the
 * lorry card, which keeps its question alone). Fuel is never asked (only a person's own request may ask
 * Tankerkönig), and the stations, lifts and motorway cards keep their question
 * alone: no local ask answers what they ask.
 *
 * Only for a person (the fuel refresh's rule: no crawler, no prefetch, no HEAD)
 * and only for a Gemeinde key: the MCP side asks at the Gemeinde's centroid,
 * never at a visitor's own position. Under a short deadline, because a place
 * nobody asked about in the last 15 minutes takes the digest a few
 * seconds; it keeps asking after the shell stops waiting, so the next view of
 * that place has its answers. A missing answer is no answer: the card is
 * exactly the digest's.
 *
 * viafrei-web#110 (owner 2026-12-05: through viafrei-api, never a call to the MCP from the site): on the API path
 * the same five answers are read from the API's released operations at the place's point
 * (`readPlaceAsks`) and said by the same sentences, credited through the register as the MCP's are.
 */
import { isReserved, ruleOf } from "../features/facts/rule.js";
import { creditTextOf } from "../site/summary-credit.js";
import type { ApiCache } from "../api/cache.js";
import { atOf, creditedFamilies, oldWarningsOf, readBlock, statedFamilies, type BlockRead } from "../blocks/common.js";
import { gapIn } from "../blocks/quiet.js";
import { standOf } from "../shared/answer-meta.js";
import { placeParam, type PlaceCardReads } from "../features/place/reads.js";
import { BUILT_CREDITS, sourceCredits, type SourceCredit } from "../site/source-list.js";
import type { Lang } from "../site/pages.js";
import { answerHtml } from "./answer-html.js";
import { type AskEntry, type AskKey, type AskProjection, type AskSet } from "./ask.js";
import { SETTINGS } from "./settings.js";
import { isObj, num, objs } from "../shared/json.js";

/** Which local answer answers which card's question. */
export const PLACE_CARD_ASK: Readonly<Record<string, AskKey>> = { warnings: "weather", roads: "roadsNear", health: "poi", charging: "chargingNear", parking: "parking" };

/** How long a first render waits for a place's answers, ms; the background fill waits longer. */
export const PLACE_ASKS_SSR_MS = SETTINGS.placeAsksSsrMs;
export const PLACE_ASKS_FILL_MS = SETTINGS.placeAsksFillMs;

/**
 * The cards' HTML with each answer placed right after its card's question line. A card without a question line (an
 * error card asks nothing), without an answer, or whose answer cannot be said in this language is left as it was.
 */
export function spliceAnswers(html: string, lang: Lang, asks: ReadonlyMap<AskKey, AskEntry>, now: Date = new Date()): string {
  if (asks.size === 0) return html;
  let out = html;
  for (const [card, key] of Object.entries(PLACE_CARD_ASK)) {
    const e = asks.get(key);
    if (e === undefined) continue;
    const block = answerHtml(lang, e, now, "place");
    if (block === null) continue;
    const start = out.indexOf(`id="pcard-${card}"`);
    if (start < 0) continue;
    const end = out.indexOf("</article>", start);
    const ask = out.indexOf('<p class="pcard__ask">', start);
    if (ask < 0 || end < 0 || ask > end) continue;
    const close = out.indexOf("</p>", ask);
    if (close < 0 || close > end) continue;
    const at = close + "</p>".length;
    out = out.slice(0, at) + block + out.slice(at);
  }
  return out;
}

// ---------------------------------------------------------------- the API path (#110)

/** How far the API path's asks look, m: the MCP's local asks' 5 km (the pharmacy's `radius_km: 5`, the roads' ring). */
export const PLACE_ASKS_RING_M = 5_000;
/** The look-ahead the weather sentence names: `check_weather_warnings`'s, which reads the same `getWeatherRisk`. */
export const WEATHER_LOOKAHEAD_H = 24;
/** The pharmacy the health card's question asks for, by name, as the MCP's local ask does. */
const PHARMACY_NAME = "Apotheke";

/** A name the sentence may carry (`parseAsk`'s rule): short text, no markup-ish character. */
const name = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" && v.length <= 200 && !/[\u0000-\u001f<>]/u.test(v) ? v.trim() : null);
const km = (m: number): number => Math.round(m / 100) / 10;

/** The register ids, longest first: an API family is its register entry's id or one of its parts (`dwd_warnings` → `dwd`). */
const longestFirst = (list: readonly SourceCredit[]): readonly string[] => list.map((c) => c.id).sort((a, b) => b.length - a.length);
/** The ids of the image's copy: the only lines whose wording for a summary is known (the API states none). */
const BUILT_IDS = longestFirst(BUILT_CREDITS);
let listed: { readonly of: readonly SourceCredit[]; readonly ids: readonly string[] } | null = null;
/** The ids of the list as it is now (`site/source-list.ts`). */
function listedIds(): readonly string[] {
  const of = sourceCredits();
  if (listed?.of !== of) listed = { of, ids: longestFirst(of) };
  return listed.ids;
}
/** The register entry of an API family (the API names the Mobilithek feeds without their `mobilithek_` prefix), or null. */
export function registerIdOf(family: string, ids: readonly string[] = listedIds()): string | null {
  for (const f of [family, `mobilithek_${family}`]) {
    const id = ids.find((x) => f === x || f.startsWith(`${x}_`));
    if (id !== undefined) return id;
  }
  return null;
}

type Body = Pick<AskProjection, "variant" | "values" | "names">;

/**
 * One answer from one read: the sentence's variant, values and names, the read's instant, and its credits — the
 * register entries of `families` (the families of the rows the sentence names, else every family the read credits).
 * A family the register does not know keeps its place by its own name, so the answer is credited by the API's whole
 * attribution instead (`answerCreditsHtml`). `counted`: of every family the read credits, those whose rows the sentence counts. A summary (`summarised`) is credited by the register's `altered` line,
 * so every family must be known. An answer under a purpose note (only a person's own request may show its data) is none.
 */
function entryOf(key: AskKey, tool: string, r: BlockRead, body: Body, families: readonly string[] | null, { summarised = false, counted = families ?? [] }: { readonly summarised?: boolean; readonly counted?: readonly string[] } = {}): AskEntry | null {
  if (r.meta.notes.purpose.length > 0) return null;
  const used = families ?? r.meta.attribution.map((a) => a.family);
  const idsOf = (list: readonly string[]): readonly string[] => [...new Set(list.map((f) => registerIdOf(f) ?? f))];
  const ids = idsOf(used);
  if (ids.length === 0 || ids.some((id) => id === "tankerkoenig" || id === "tankerkoenig_hist")) return null;
  if (summarised && !used.every((f) => registerIdOf(f, BUILT_IDS) !== null)) return null;
  const attribution = r.meta.attribution.filter((a) => used.includes(a.family)).map(creditTextOf).filter((x, i, all) => all.indexOf(x) === i).join(" · ");
  if (attribution === "") return null;
  // a condition is written in the answer's language (the API's `lang`: German for de, English for every other), what a
  // source says of its data in the language `meta.statements` names; only a purpose note is German always, and refused above
  const said = new Map((r.meta.statements ?? []).map((x) => [x.text, x.textLanguage]));
  const own = r.meta.language === "" ? null : r.meta.language;
  const notes = r.meta.notes.condition.filter((n) => n.trim() !== "").map((text) => ({ text, lang: said.get(text) ?? own }));
  return {
    key,
    tool,
    askedAt: atOf(r).toISOString(),
    projection: { ...body, asOf: new Date(standOf(r.meta)?.at ?? r.meta.generatedAt).toISOString(), attribution, sources: ids, shown: idsOf(counted), ...(notes.length === 0 ? {} : { notes }), ...(summarised ? { summarised: true as const } : {}) },
  };
}

/** The warnings card: how many official DWD warnings are in force and the highest level; a kept (stale) read says nothing. */
export function weatherAsk(r: BlockRead | null): AskEntry | null {
  if (r === null || r.stale || !isObj(r.data) || !Array.isArray(r.data["warnings"])) return null;
  const warnings = objs(r.data["warnings"]);
  // the sentence is our summary of the DWD's warnings: the road-weather families are no source of it (data-steward C1)
  const families = r.meta.attribution.map((a) => a.family).filter((f) => registerIdOf(f) !== "dwd_road");
  // old warnings and none listed: no "none in force" is said of them
  if (warnings.length === 0 && (oldWarningsOf(r) !== null || gapIn(r))) return null;
  if (warnings.length === 0) return entryOf("weather", "check_weather_warnings", r, { variant: "none", values: { hours: WEATHER_LOOKAHEAD_H }, names: {} }, families, { summarised: true });
  const level = Math.max(...warnings.map((w) => num(w["level"]) ?? 0));
  const event = name(warnings.find((w) => num(w["level"]) === level)?.["event"]);
  if (level < 1 || event === null) return null;
  return entryOf("weather", "check_weather_warnings", r, { variant: "warn", values: { count: warnings.length, level, hours: WEATHER_LOOKAHEAD_H }, names: { event } }, families, { summarised: true });
}

/** How many situations a road read counts (`counts`: every one the filters keep, before the limit); null when it holds none. */
function situations(r: BlockRead | null): number | null {
  if (r === null || r.stale || !isObj(r.data) || !Array.isArray(r.data["counts"])) return null;
  return objs(r.data["counts"]).reduce((sum, c) => sum + (num(c["situations"]) ?? 0), 0);
}

/** The families of the situations such a read counts. */
const countedFamilies = (r: BlockRead): readonly string[] => objs((r.data as { readonly counts: unknown }).counts).flatMap((c) => (typeof c["sourceFamily"] === "string" && (num(c["situations"]) ?? 0) > 0 ? [c["sourceFamily"]] : []));

/** The roads card: the jams, closures and restrictions within the ring, each counted by the API's own kinds. */
export function roadsAsk(jams: BlockRead | null, closures: BlockRead | null, restrictions: BlockRead | null): AskEntry | null {
  const [j, c, x] = [situations(jams), situations(closures), situations(restrictions)];
  if (jams === null || closures === null || restrictions === null || j === null || c === null || x === null) return null;
  const variant = j > 0 ? "jams" : c + x > 0 ? "noJams" : "clear";
  // no example answers "nothing" while a source is missing
  if (variant !== "jams" && gapIn(jams, closures, restrictions)) return null;
  const all = [jams, closures, restrictions].flatMap((y) => y.meta.attribution).filter((a, i, list) => list.findIndex((b) => b.family === a.family) === i);
  const r: BlockRead = { ...jams, meta: { ...jams.meta, attribution: all, statements: [jams, closures, restrictions].flatMap((y) => y.meta.statements ?? []), notes: { condition: [...new Set([jams, closures, restrictions].flatMap((y) => y.meta.notes.condition))], purpose: [jams, closures, restrictions].flatMap((y) => y.meta.notes.purpose) } } };
  return entryOf("roadsNear", "check_road_status", r, { variant, values: { jams: j, closed: c, restricted: x, km: PLACE_ASKS_RING_M / 1000 }, names: {} }, null, { counted: [jams, closures, restrictions].flatMap(countedFamilies) });
}

/** The health card: the nearest pharmacy, with its street where the data gives one. */
export function pharmacyAsk(r: BlockRead | null): AskEntry | null {
  if (r === null || !Array.isArray(r.data)) return null;
  const p = objs(r.data)[0];
  if (p === undefined) return entryOf("poi", "find_poi", r, { variant: "none", values: {}, names: {} }, null);
  const n = name(p["name"]);
  const m = num(p["distanceM"]);
  const family = name(p["sourceFamily"]);
  if (n === null || m === null || family === null) return null;
  const street = name([p["street"], p["number"]].filter((v): v is string => typeof v === "string" && v.trim() !== "").join(" "));
  const values = { km: km(m) };
  return entryOf("poi", "find_poi", r, street === null ? { variant: "foundNoStreet", values, names: { name: n } } : { variant: "found", values, names: { name: n, street } }, [family]);
}

/** A charging site's fresh status (`place.status`, not stale, some charge point reporting), or null. */
function liveStatus(s: Record<string, unknown>): Record<string, unknown> | null {
  const st = isObj(s["place"]) ? s["place"]["status"] : null;
  return isObj(st) && st["stale"] !== true && (num(st["free"]) ?? 0) + (num(st["occupied"]) ?? 0) > 0 ? st : null;
}

/** "Street 1, City": the site's own address, else its register place's; null without a street or a city. */
function addressOf(s: Record<string, unknown>): string | null {
  const place = isObj(s["place"]) ? s["place"] : null;
  const a = isObj(s["address"]) ? s["address"] : isObj(place?.["address"]) ? (place["address"]) : null;
  const street = [a?.["street"], a?.["number"]].filter((v): v is string => typeof v === "string" && v.trim() !== "").join(" ");
  const city = name(a?.["city"]);
  return street === "" || city === null ? null : name(`${street}, ${city}`);
}

/** The charging card: the nearest site that reports a fresh status, else the nearest one, with its address and power. */
export function chargingAsk(r: BlockRead | null): AskEntry | null {
  if (r === null || !Array.isArray(r.data)) return null;
  const sites = objs(r.data);
  if (sites.length === 0) return entryOf("chargingNear", "find_charging_station", r, { variant: "none", values: {}, names: {} }, null);
  const live = sites.find((s) => liveStatus(s) !== null);
  const pick = live ?? sites[0];
  if (pick === undefined) return null;
  const address = addressOf(pick);
  const summary = isObj(pick["summary"]) ? pick["summary"] : null;
  const kw = num(summary?.["maxPowerKw"]);
  const m = num(pick["distanceM"]);
  if (address === null || kw === null || m === null || name(pick["sourceFamily"]) === null) return null;
  // the site's own source and that of the status the sentence states
  const families = [...creditedFamilies(r, [pick])];
  const counted = [...statedFamilies([pick])];
  const operator = name(pick["operator"]);
  const names: Record<string, string> = { address, ...(operator === null ? {} : { operator }) };
  const st = live === undefined ? null : liveStatus(live);
  const free = num(st?.["free"]);
  const total = num(st?.["total"]);
  if (free !== null && total !== null) return entryOf("chargingNear", "find_charging_station", r, { variant: operator === null ? "liveNoOp" : "live", values: { kw, km: km(m), free, total }, names }, families, { counted });
  return entryOf("chargingNear", "find_charging_station", r, { variant: operator === null ? "noStatusNoOp" : "noStatus", values: { kw, km: km(m) }, names }, families, { counted });
}

/** The API's kinds of a car park (the parking card's `car_park`), against lorry parks and rest areas. */
const CAR_PARK_KINDS: ReadonlySet<string> = new Set(["garage", "car_park", "surface"]);

/**
 * The parking card: the nearest car park reporting free spaces (`free`, the read asking `free_min=1`); none such, either
 * "none reports free spaces" where a car park around publishes an occupancy, or "none publishes one" (`around`, the
 * card's own read of the ring).
 */
export function parkingAsk(free: BlockRead | null, around: BlockRead | null): AskEntry | null {
  if (free === null || !Array.isArray(free.data)) return null;
  const p = objs(free.data).find((x) => x["termsRequired"] !== true && !isReserved(ruleOf(x), "car") && isObj(x["occupancy"]) && (num(x["occupancy"]["free"]) ?? 0) >= 1);
  if (p === undefined) {
    if (around === null || !Array.isArray(around.data)) return null;
    const published = objs(around.data).some((x) => typeof x["kind"] === "string" && CAR_PARK_KINDS.has(x["kind"]) && isObj(x["occupancy"]) && num(x["occupancy"]["free"]) !== null);
    return entryOf("parking", "find_parking", published ? around : free, { variant: published ? "none" : "unpublished", values: {}, names: {} }, null);
  }
  const occ = isObj(p["occupancy"]) ? p["occupancy"] : null;
  const n = name(p["name"]);
  const spaces = num(occ?.["free"]);
  const total = num(occ?.["total"]);
  const m = num(p["distanceM"]);
  if (n === null || spaces === null || total === null || m === null || name(p["sourceFamily"]) === null) return null;
  return entryOf("parking", "find_parking", free, { variant: "free", values: { free: spaces, total, km: km(m) }, names: { name: n } }, [...creditedFamilies(free, [p])], { counted: [...statedFamilies([p])] });
}

/**
 * The live answers of a place's cards from viafrei-api (#110), at the place's point `at` ("lat,lon"): the warnings and
 * charging answers from the cards' own reads (`cards`), the others from their own reads beside them — the jams,
 * closures and restrictions counted by kind, the nearest car park with free spaces, the nearest pharmacy. An answer
 * whose read failed, or that cannot be said, is left out: its card keeps its question alone.
 */
export async function readPlaceAsks(cache: ApiCache, lang: Lang, at: string, cards: Promise<PlaceCardReads>, o: { readonly timeoutMs?: number; readonly placeName?: string } = {}): Promise<AskSet> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const ring = PLACE_ASKS_RING_M;
  const road = (kinds: string) => readBlock(cache, lang, "/v1/road-conditions", { at, radius_m: ring, limit: 1, kinds, ...placeParam(o.placeName) }, t);
  const [reads, jams, closures, restrictions, free, pharmacy] = await Promise.all([
    cards,
    road("jam"),
    road("closure"),
    road("roadworks,restriction"),
    readBlock(cache, lang, "/v1/parking-options", { at, radius_m: ring, limit: 1, kind: "car_park", free_min: 1 }, t),
    readBlock(cache, lang, "/v1/pois", { name: PHARMACY_NAME, at, radius_m: ring, sort: "distance", limit: 1 }, t),
  ]);
  const out = new Map<AskKey, AskEntry>();
  for (const e of [weatherAsk(reads.weather), roadsAsk(jams, closures, restrictions), pharmacyAsk(pharmacy), chargingAsk(reads.charging), parkingAsk(free, reads.parking)]) {
    if (e !== null) out.set(e.key, e);
  }
  return out;
}
