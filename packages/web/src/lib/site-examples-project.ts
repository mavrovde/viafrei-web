/**
 * What the site shows of a live example answer (#742): the few figures and names of ONE sentence per card, taken from
 * the tool's own `structuredContent` — never re-parsed from the text — plus the result's attribution line, verbatim.
 * The page renders the sentence in its language from these values (`lib/ask.ts`, the `ask.*` templates), so the
 * projection is language-neutral: numbers, ISO instants and proper names as the data names them.
 *
 * A result that does not carry what its sentence needs projects to `null`, and the store keeps the previous answer:
 * the site never shows a sentence with a hole in it. Moved here from the main app's digest
 * (`presentation/site-examples.ts`) when the site began asking viafrei-mcp itself; the site's own examples only (the
 * place cards' answers are read from viafrei-api, `lib/place-asks.ts`).
 */
import { sourceCredit } from "../site/source-list.js";
import { datedCredit } from "../site/attribution-year.js";
import type { AskKey, AskProjection } from "./ask.js";

/** The site's own example keys (the home, the business, developers and examples pages). */
export type SiteExampleKey = Extract<AskKey, "roads" | "lorryPark" | "hydrogen" | "weatherLand" | "transit" | "charging" | "parking">;

/** What one key's projection decides; the instant, the credits and the notes are added for every key alike. */
type Body = Omit<AskProjection, "asOf" | "attribution" | "sources" | "notes" | "summarised">;

/** "51.340, 12.370": how a tool names a point it was asked by coordinate. */
const COORDINATE = /^-?\d{1,3}(?:\.\d+)?,\s*-?\d{1,3}(?:\.\d+)?$/u;

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const iso = (v: unknown): string | null => {
  const s = str(v);
  return s !== null && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null;
};
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj).filter((e): e is Record<string, unknown> => e !== null) : []);

function roads(s: Record<string, unknown>): Body | null {
  const first = obj(rows(s["byRoad"])[0]);
  const road = str(first?.["road"]);
  const c = obj(first?.["counts"]);
  const jams = num(c?.["jams"]);
  const closures = num(c?.["closures"]);
  const works = num(c?.["roadworks"]);
  if (road === null || jams === null || closures === null || works === null) return null;
  const values = { jams, closures, works };
  if (jams === 0) return { variant: "clear", values, names: { road } };
  // the jam with the longest delay, when the data gives one
  const jamEvents = rows(s["events"]).filter((e) => e["kind"] === "jam" && num(e["delayMinutes"]) !== null);
  jamEvents.sort((a, b) => (num(b["delayMinutes"]) ?? 0) - (num(a["delayMinutes"]) ?? 0));
  const worst = jamEvents[0];
  const delay = worst === undefined ? null : num(worst["delayMinutes"]);
  if (worst !== undefined && delay !== null && delay > 0) return { variant: "jams", values: { ...values, delay }, names: { road } };
  return { variant: "jamsNoDelay", values, names: { road } };
}

/** #1190: `find_parking {road, kind: "truck"}`: how many lorry parks the road has and how many publish an occupancy at all. */
function lorryPark(s: Record<string, unknown>): Body | null {
  const road = str(s["road"]);
  const total = num(s["facilitiesInScope"]);
  const without = num(s["withoutOccupancy"]);
  if (road === null || total === null || without === null || total <= 0 || without > total) return null;
  return { variant: "listed", values: { total, live: total - without }, names: { road } };
}

/** #1190: `find_hydrogen_station {place, vehicle: "truck"}`: the nearest station with a lorry pump; none in the radius is its own sentence. */
function hydrogen(s: Record<string, unknown>): Body | null {
  const km = num(s["radiusKm"]);
  if (km === null || !Array.isArray(s["stations"])) return null;
  const first = obj(s["stations"][0]);
  if (first === null) return { variant: "none", values: { km }, names: {} };
  const name = str(first["name"]);
  const address = str(first["addressText"]);
  const m = num(first["distanceM"]);
  if (name === null || address === null || m === null) return null;
  return { variant: "near", values: { km: Math.round(m / 100) / 10 }, names: { name, address } };
}

function transit(s: Record<string, unknown>): Body | null {
  const region = str(obj(s["region"])?.["name"]);
  const share = num(s["lateShare"]);
  const late = num(s["tripsLate"]);
  const trips = num(s["tripsObserved"]);
  const minutes = num(s["windowMinutes"]);
  if (region === null || trips === null || minutes === null) return null;
  // a thin sample carries no share at all (`lateShare: null`), so it is checked first
  if (s["thin"] === true) return { variant: "thin", values: { trips, minutes }, names: { region } };
  if (share === null || late === null) return null;
  return { variant: "share", values: { pct: Math.round(share * 100), late, trips, minutes }, names: { region } };
}

/** A charging site's status (viafrei-mcp `status {free, occupied, total, observedAt, stale}`); a stale one is said as unknown, never as free. */
function chargingStatus(x: Record<string, unknown>): { fresh: boolean; free: number | null; occupied: number | null; total: number | null } {
  const st = obj(x["status"]);
  if (st !== null) return { fresh: st["stale"] !== true && iso(st["observedAt"]) !== null, free: num(st["free"]), occupied: num(st["occupied"]), total: num(st["total"]) };
  const av = obj(x["availability"]);
  return { fresh: iso(x["statusAsOf"]) !== null, free: num(av?.["available"]), occupied: num(av?.["occupied"]), total: num(av?.["total"]) };
}

function charging(s: Record<string, unknown>): Body | null {
  const sites = rows(s["sites"]);
  const place = str(s["place"])?.replace(/\s*\(\d{8}\)\s*$/u, "") ?? null;
  if (place === null) return null;
  if (sites.length === 0) return { variant: "none", values: {}, names: { place } };
  // the nearest site that reports a fresh live status, else the nearest one
  const live = sites.find((x) => {
    const st = chargingStatus(x);
    return st.fresh && (st.free ?? 0) + (st.occupied ?? 0) > 0;
  });
  const pick = live ?? sites[0]!;
  const a = obj(pick["address"]);
  const street = [str(a?.["street"]), str(a?.["houseNumber"]) ?? str(a?.["number"])].filter((x): x is string => x !== null).join(" ");
  const city = str(a?.["city"]);
  const kw = num(pick["maxPowerKw"]);
  const m = num(pick["distanceM"]);
  const km = num(pick["distanceKm"]) ?? (m === null ? null : Math.round(m / 100) / 10);
  if (street === "" || city === null || kw === null || km === null) return null;
  const operator = str(pick["operator"]);
  const names: Record<string, string> = { place, address: `${street}, ${city}`, ...(operator === null ? {} : { operator }) };
  const { free, total } = chargingStatus(pick);
  if (live !== undefined && free !== null && total !== null) return { variant: operator === null ? "liveNoOp" : "live", values: { kw, km, free, total }, names };
  return { variant: operator === null ? "noStatusNoOp" : "noStatus", values: { kw, km }, names };
}

/** Whether any site in reach carries an occupancy reading (#864); the tool's own flag for "none publishes one" wins. */
function hasOccupancyReadings(s: Record<string, unknown>, fac: readonly Record<string, unknown>[]): boolean {
  if (s["noOccupancyData"] === true) return false;
  if (fac.some((f) => num(f["spacesFree"]) !== null)) return true;
  const inScope = num(s["facilitiesInScope"]);
  const without = num(s["withoutOccupancy"]);
  return inScope !== null && without !== null && inScope > without;
}

function parking(s: Record<string, unknown>): Body | null {
  const place = str(s["place"]);
  if (place === null) return null;
  const fac = rows(s["facilities"]);
  const withFree = fac.filter((f) => num(f["spacesFree"]) !== null && f["occupancyStale"] !== true);
  const first = withFree[0];
  // #864: "no car park reports free spaces" only where readings exist; where nothing publishes one, the sentence says so
  if (first === undefined) return { variant: hasOccupancyReadings(s, fac) ? "none" : "unpublished", values: {}, names: { place } };
  const name = str(first["name"]);
  const free = num(first["spacesFree"]);
  const total = num(first["spacesTotal"]) ?? num(first["capacityTotal"]);
  const km = num(first["distanceKm"]);
  if (name === null || free === null || total === null || km === null) return null;
  return { variant: "free", values: { free, total, km, more: Math.max(0, withFree.length - 1) }, names: { place, name } };
}

/** The official warnings in force and the highest level; a degraded or unavailable answer projects to null (never a stale "no warning"). */
function weather(s: Record<string, unknown>): Body | null {
  if (s["available"] !== true || s["degraded"] === true) return null;
  const hours = num(s["lookaheadHours"]);
  if (hours === null || !Array.isArray(s["warnings"])) return null;
  const warnings = rows(s["warnings"]);
  if (warnings.length === 0) return { variant: "none", values: { hours }, names: {} };
  const level = num(s["highestLevel"]);
  const event = str(warnings[0]?.["event"]);
  if (level === null || event === null) return null;
  return { variant: "warn", values: { count: warnings.length, level, hours }, names: { event } };
}

/** #1190: `check_weather_warnings {place: <Land>}`: the weather sentence for one whole Land, which it names. */
function weatherLand(s: Record<string, unknown>): Body | null {
  const place = str(s["place"]);
  const p = weather(s);
  if (place === null || p === null) return null;
  return { ...p, names: { ...p.names, place } };
}

/**
 * Sources a site answer never carries (data-steward 2026-10-15, C5): only a person's own request may ask Tankerkönig;
 * the Toll Collect SID occupancy is given only after the person accepts the terms of use, section 2, which this client
 * never does for anyone. By the register's ids and by the API's family ids (every family that begins so).
 */
const NEVER_SHOWN = new Set(["tankerkoenig", "tankerkoenig_hist", "toll_collect_sid"]);
const NEVER_SHOWN_PREFIXES: readonly string[] = ["tankerkoenig", "toll_collect", "park_sid"];
/** The keys whose answers can carry a never-shown source: without the register's ids the answer is none (fail closed). */
const NEEDS_REGISTER_IDS: ReadonlySet<SiteExampleKey> = new Set<SiteExampleKey>(["lorryPark"]);
/** The parking keys' condition note is the SID's: a parking answer carrying one is refused. */
const NOTE_REFUSED: ReadonlySet<SiteExampleKey> = new Set<SiteExampleKey>(["lorryPark", "parking"]);
/** How deep the terms walk reads; deeper counts as behind terms (fail closed). */
const TERMS_DEPTH = 8;

function termsRequired(v: unknown, depth = 0): boolean {
  if (typeof v !== "object" || v === null) return false;
  if (depth > TERMS_DEPTH) return true;
  if (Array.isArray(v)) return v.some((x) => termsRequired(x, depth + 1));
  const o = v as Record<string, unknown>;
  return o["termsRequired"] === true || Object.values(o).some((x) => termsRequired(x, depth + 1));
}

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[a-z0-9_]{1,60}$/u.test(x)) : []);
const neverShown = (id: string): boolean => NEVER_SHOWN.has(id) || NEVER_SHOWN_PREFIXES.some((p) => id.startsWith(p));

/** Why an answer is deliberately no site answer, as the store logs it. */
type SiteExampleRefusal = "purpose-note" | `never-shown:${string}` | "terms" | "condition-note" | "no-register-ids";

function refusal(key: SiteExampleKey, s: Record<string, unknown>, m: Record<string, unknown> | null): SiteExampleRefusal | null {
  if ((str(s["purposeNote"]) ?? str(m?.["purposeNote"])) !== null) return "purpose-note";
  const hit = [...ids(m?.["registerSources"]), ...ids(m?.["sources"])].find(neverShown);
  if (hit !== undefined) return `never-shown:${hit}`;
  if (termsRequired(s)) return "terms";
  if (NOTE_REFUSED.has(key) && (str(s["conditionNote"]) ?? str(m?.["conditionNote"])) !== null) return "condition-note";
  return NEEDS_REGISTER_IDS.has(key) && !Array.isArray(m?.["registerSources"]) ? "no-register-ids" : null;
}

/** Whether an answer may never be a site answer, and why (asked first by the store; `projectSiteExample` applies it too). */
export function siteExampleRefusal(key: SiteExampleKey, structured: unknown, meta: unknown): SiteExampleRefusal | null {
  const s = obj(structured);
  return s === null ? null : refusal(key, s, obj(meta));
}

/**
 * #1372 review: a weather answer is our summary, so it is credited with the register's lines for a summary (its
 * `altered` line, else its standing one where that already says the data were changed): only DWD and BKG may credit
 * a summary; any other source makes the answer no site answer (C1). The register is the site's own catalogue copy.
 */
const SUMMARISABLE: ReadonlySet<string> = new Set(["dwd", "bkg_gvisys"]);
/** The weather sentence names no road-forecast value: the road-weather source is no source of it (C1). */
const NOT_IN_WEATHER = new Set(["dwd_road"]);

function summaryCredit(used: readonly string[], asOf: string): string | null {
  if (used.length === 0 || !used.every((id) => SUMMARISABLE.has(id))) return null;
  const lines = used.map((id) => sourceCredit(id)).map((c) => (c === undefined ? null : (c.altered ?? c.text)));
  if (lines.some((l) => l === null)) return null;
  return lines.map((l) => datedCredit(l!, new Date(asOf))).join(" · ");
}

const BY_KEY: Readonly<Record<SiteExampleKey, (s: Record<string, unknown>) => Body | null>> = { roads, lorryPark, hydrogen, weatherLand, transit, charging, parking };

/** An example's legal notes, marked German: every example is asked in German (`SITE_EXAMPLES`). */
const notesOf = (texts: readonly (string | null)[]): Pick<AskProjection, "notes"> => {
  const notes = texts.flatMap((text) => (text === null ? [] : [{ text, lang: "de" }]));
  return notes.length === 0 ? {} : { notes };
};

export function projectSiteExample(key: SiteExampleKey, structured: unknown, meta: unknown): AskProjection | null {
  const s = obj(structured);
  if (s === null) return null;
  const asOf = iso(s["asOf"]);
  const m = obj(meta);
  const attribution = str(m?.["attribution"]) ?? str(s["attribution"]);
  if (asOf === null || attribution === null) return null;
  const p = BY_KEY[key](s);
  if (p === null) return null;
  // the credits name the register's ids where given (`_meta.registerSources`), else the API's families
  const all = ids(Array.isArray(m?.["registerSources"]) ? m?.["registerSources"] : m?.["sources"]);
  if (refusal(key, s, m) !== null || all.length === 0) return null;
  // asked by coordinate, a tool names the point itself; that is no place name
  const names = Object.fromEntries(Object.entries(p.names).filter(([k, v]) => !(k === "place" && COORDINATE.test(v))));
  const condition = str(s["conditionNote"]) ?? str(m?.["conditionNote"]);
  if (key === "weatherLand") {
    const used = all.filter((id) => !NOT_IN_WEATHER.has(id));
    const credit = summaryCredit(used, asOf);
    if (credit === null) return null;
    return { ...p, names, asOf, attribution: credit, sources: used, summarised: true, ...notesOf([condition]) };
  }
  // the share-alike note carries the adapter's licence URI (CC BY-SA § 3(b)(2)): kept whatever else is dropped (C6)
  return { ...p, names, asOf, attribution, sources: all, ...notesOf([condition, str(s["shareAlikeNote"])]) };
}
