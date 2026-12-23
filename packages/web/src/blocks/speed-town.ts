/**
 * The rows of a municipality's official speed-check list that name a street and give no point: measuring sites (where
 * mobile checks take place), fixed cameras a yearly statistic names, and checks announced for a day. The API answers
 * them only when it is asked with the municipality's key (`listSpeedCameras` `ags`), so a place page asks them beside
 * the card's own read and the speed card lists both. A row by street carries no distance and no map link.
 */
import type { ApiCache } from "../api/cache.js";
import { TAGS } from "../lib/dates.js";
import { dateTimeFormat } from "../lib/intl-formats.js";
import { withDeadline } from "../lib/fill.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { berlinDayOf, readBlock, speedRowsOn, type BlockRead } from "./common.js";

type Row = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

/** The rows a place page asks of its town's list (`WEB_PLACE_SPEED_TOWN_ROWS`, the API's most). */
export const PLACE_SPEED_TOWN_ROWS = SETTINGS.placeSpeedTownRows;
/** How long the cards wait for that read (`WEB_PLACE_SPEED_TOWN_WAIT_MS`), so a slow one never costs the page its other cards. */
export const PLACE_SPEED_TOWN_WAIT_MS = SETTINGS.placeSpeedTownWaitMs;
/** The smallest circle the operation takes: only the rows with no point are used, so the located ones are kept few. */
const TOWN_RADIUS_M = 1_000;

/**
 * The list of the municipality `ags` (eight digits), `at` a point in it; undefined without such a key: not asked. Null when
 * it failed or is not in after `PLACE_SPEED_TOWN_WAIT_MS`: the read then runs on to its own deadline, for the cache.
 */
export async function readTownSpeed(cache: ApiCache, lang: Lang, at: string, ags: string | null | undefined, o: { readonly timeoutMs?: number; readonly signal?: AbortSignal } = {}): Promise<BlockRead | null | undefined> {
  if (typeof ags !== "string" || !/^\d{8}$/u.test(ags)) return undefined;
  return withDeadline(readBlock(cache, lang, "/v1/speed-cameras", { at, radius_m: TOWN_RADIUS_M, limit: PLACE_SPEED_TOWN_ROWS, ags }, o), PLACE_SPEED_TOWN_WAIT_MS, null);
}

/** The list's rows by street, an announced check only while it is not over on `now`'s day, none `ring` (the card's own rows) holds; and how many the answer left out. */
export function townSpeedRows(r: BlockRead | null | undefined, ring: readonly Row[], now: Date): { readonly rows: readonly Row[]; readonly more: number } {
  const listed = r !== null && r !== undefined && isObj(r.data) && Array.isArray(r.data["official"]) ? (r.data["official"] as readonly unknown[]) : [];
  const held = new Set(ring.map((x) => x["id"]));
  const rows = speedRowsOn(listed, now).filter(isObj).filter((x) => !isObj(x["location"]) && !held.has(x["id"]));
  const total = isObj(r?.data) ? r.data["officialTotal"] : null;
  return { rows, more: rows.length === 0 || typeof total !== "number" ? 0 : Math.max(0, total - listed.length) };
}

/** The card's read with the town's: the credits, notes and source ages of both, stale when either is. */
export function withTownRead(r: BlockRead, town: BlockRead | null | undefined): BlockRead {
  if (town === null || town === undefined) return r;
  const [a, b] = [r.meta, town.meta];
  const both = (x: readonly string[], y: readonly string[]): string[] => [...new Set([...x, ...y])];
  const lines = [...a.attribution, ...b.attribution].filter((x, i, all) => all.findIndex((y) => y.family === x.family && y.text === x.text) === i);
  const seen = new Set((a.freshness ?? []).map((f) => f.family));
  const freshness = [...(a.freshness ?? []), ...(b.freshness ?? []).filter((f) => !seen.has(f.family))];
  const meta = { ...a, attribution: lines, freshness, notes: { ...a.notes, condition: both(a.notes.condition, b.notes.condition), purpose: both(a.notes.purpose, b.notes.purpose) }, notesByFamily: { ...b.notesByFamily, ...a.notesByFamily } };
  return { ...(town.stale && !r.stale ? town : r), data: r.data, meta: town.stale && !r.stale ? { ...meta, generatedAt: b.generatedAt } : meta };
}

const dayOf = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/u.test(v) ? v.slice(0, 10) : null);

/** The days an announced check is valid on ("Do., 24. Dez.", a span as "first – last"); null for a row that names none. */
export function checkDays(lang: Lang, x: Row, now: Date): string | null {
  if (x["kind"] !== "mobile_announced") return null;
  const first = dayOf(x["firstDay"]) ?? dayOf(x["lastDay"]);
  const last = dayOf(x["lastDay"]) ?? first;
  if (first === null || last === null) return null;
  const year = berlinDayOf(now).slice(0, 4);
  const text = (d: string): string => dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "short", ...(d.startsWith(year) ? {} : { year: "numeric" }) }).format(new Date(`${d}T12:00:00Z`));
  return first === last ? text(first) : `${text(first)} – ${text(last)}`;
}

/**
 * The year a row's list is of when it is over twelve months old (the API's `staleYear`, else told from `dataAsOf`), and
 * whether that list is a whole year's statistic: the platform dates one by the year's last day. Null for a current row.
 */
export function oldListOf(x: Row, now: Date): { readonly year: string; readonly yearly: boolean } | null {
  const asOf = dayOf(x["dataAsOf"]);
  const today = berlinDayOf(now);
  const yearAgo = `${String(Number(today.slice(0, 4)) - 1)}${today.slice(4)}`;
  const year = typeof x["staleYear"] === "number" ? String(x["staleYear"]) : asOf !== null && asOf < yearAgo ? asOf.slice(0, 4) : null;
  return year === null ? null : { year, yearly: asOf === `${year}-12-31` };
}

/** The direction a row is checked in, without the list's own word for it ("in Fahrtrichtung Deutz" is "Deutz"); null for none and for OpenStreetMap's bare degrees. */
export function checkedDirection(x: Row): string | null {
  const d = typeof x["direction"] === "string" ? x["direction"].trim().replace(/^(?:in )?(?:Fahrtrichtung|Fahrtr\.|FR\.)\s*/iu, "") : "";
  return d === "" || /^[\d.,;\s°-]+$/u.test(d) ? null : d;
}

/** Where a row is: its street and the published place text beside it (a district, a stretch), each once; null for neither. */
export function checkPlace(x: Row): string | null {
  const [street, label] = [x["street"], x["locationLabel"]].map((v) => (typeof v === "string" ? v.trim() : ""));
  if (street === undefined || street === "") return label === undefined || label === "" ? null : label;
  return label === undefined || label === "" ? street : label.includes(street) ? label : `${street}, ${label}`;
}
