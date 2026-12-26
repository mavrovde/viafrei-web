/**
 * The rows of a municipality's official speed-check list that name a street and give no point: measuring sites (where
 * mobile checks take place), fixed cameras a yearly statistic names, and checks announced for a day. The API answers
 * them only when it is asked with the municipality's key (`listSpeedCameras` `ags`), so a place page asks them beside
 * the card's own read and the speed card lists both. A row by street carries no distance and no map link.
 */
import type { ApiCache } from "../api/cache.js";
import { TAGS, berlinDayOf } from "../lib/dates.js";
import { dateTimeFormat } from "../lib/intl-formats.js";
import { withDeadline } from "../lib/fill.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { apiLangFor } from "../api/client.js";
import { esc } from "@viafrei/design";
import { isLang } from "../i18n/index.js";
import { blockReadOf, speedRowsOn, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { isObj } from "../shared/json.js";

type Row = Readonly<Record<string, unknown>>;

/** The rows a place page asks of its town's list (`WEB_PLACE_SPEED_TOWN_ROWS`, the API's most). */
export const PLACE_SPEED_TOWN_ROWS = SETTINGS.placeSpeedTownRows;
/** How long the cards wait for that read (`WEB_PLACE_SPEED_TOWN_WAIT_MS`), so a slow one never costs the page its other cards. */
export const PLACE_SPEED_TOWN_WAIT_MS = SETTINGS.placeSpeedTownWaitMs;
/** The smallest circle the operation takes: only the rows with no point are used, so the located ones are kept few. */
const TOWN_RADIUS_M = 1_000;

/** A part of a town's list: where it goes on (`next`, the API's cursor), null on the last one. */
export type TownRead = BlockRead & { readonly list: { readonly at: string; readonly ags: string; readonly next: string | null } };

/** One read of the list: its first part, or the one after `cursor`. */
async function readTownPart(cache: ApiCache, lang: Lang, at: string, ags: string, cursor: string | null, o: { readonly timeoutMs?: number; readonly signal?: AbortSignal }): Promise<TownRead | null> {
  const path = "/v1/speed-cameras" as const;
  const a = await cache.get<unknown>(path, { at, radius_m: TOWN_RADIUS_M, limit: PLACE_SPEED_TOWN_ROWS, ags, ...(cursor === null ? {} : { cursor }) }, { apiLang: apiLangFor(path, lang), ...o });
  const read = blockReadOf(a);
  if (read === null) return null;
  const meta = "envelope" in a && isObj(a.envelope) ? (a.envelope as Row)["meta"] : null;
  const page = isObj(meta) ? meta["page"] : null;
  const next = isObj(page) ? page["nextCursor"] : null;
  return { ...read, list: { at, ags, next: typeof next === "string" && CURSOR.test(next) ? next : null } };
}

/**
 * The list of the municipality `ags` (eight digits), `at` a point in it; undefined without such a key: not asked. Null when
 * it failed or is not in after `PLACE_SPEED_TOWN_WAIT_MS`: the read then runs on to its own deadline, for the cache.
 */
export async function readTownSpeed(cache: ApiCache, lang: Lang, at: string, ags: string | null | undefined, o: { readonly timeoutMs?: number; readonly signal?: AbortSignal } = {}): Promise<TownRead | null | undefined> {
  if (typeof ags !== "string" || !/^\d{8}$/u.test(ags)) return undefined;
  return withDeadline(readTownPart(cache, lang, at, ags, null, o), PLACE_SPEED_TOWN_WAIT_MS, null);
}

/** The list's rows by street, an announced check only while it is not over on `now`'s day, none `ring` (the card's own rows) holds; and how many of the list are not among them: those past the answer, and those with a place of their own beyond the ring. */
export function townSpeedRows(r: BlockRead | null | undefined, ring: readonly Row[], now: Date): { readonly rows: readonly Row[]; readonly more: number } {
  const listed = r !== null && r !== undefined && isObj(r.data) && Array.isArray(r.data["official"]) ? (r.data["official"] as readonly unknown[]) : [];
  const held = new Set(ring.map((x) => x["id"]));
  const open = speedRowsOn(listed, now).filter(isObj).filter((x) => !held.has(x["id"]));
  const rows = open.filter((x) => !isObj(x["location"]));
  const total = isObj(r?.data) ? r.data["officialTotal"] : null;
  return { rows, more: rows.length === 0 || typeof total !== "number" ? 0 : Math.max(0, total - listed.length) + open.length - rows.length };
}

/** The rows of a further part of the list, with a place of their own or without, and how many of the part are not among them: announced checks that are over, and the rows the card lists already (`held`, their ids). */
export function townPartRows(r: TownRead, held: readonly string[], now: Date): { readonly rows: readonly Row[]; readonly past: number } {
  const listed = isObj(r.data) && Array.isArray(r.data["official"]) ? (r.data["official"] as readonly unknown[]) : [];
  const rows = speedRowsOn(listed, now).filter(isObj).filter((x) => !held.includes(String(x["id"])));
  return { rows, past: listed.length - rows.length };
}

// ---------------------------------------------------------------- the list's further parts, each behind a fold

/** The `card` word of a further part on `/fragment/more`. */
const SPEED_CARD = "speed";
/** A cursor as the API gives it: opaque, in the characters of a URL's query. */
const CURSOR = /^[\w.~+/=:-]{1,512}$/u;
const POINT = /^-?\d{1,2}(?:\.\d{1,6})?,-?\d{1,3}(?:\.\d{1,6})?$/u;

/** The most of the card's own rows a fold names, and the longest id of one. */
const HELD_MOST = 50, HELD_ID_LENGTH = 128;
/** Those of the ids `held` that a part of the list does not hold: a later part may. */
export function heldPast(r: BlockRead | null | undefined, held: readonly string[]): readonly string[] {
  const listed = isObj(r?.data) && Array.isArray(r.data["official"]) ? (r.data["official"] as readonly unknown[]) : [];
  const here = new Set(listed.filter(isObj).map((x) => x["id"]));
  return held.filter((id) => !here.has(id) && id.length <= HELD_ID_LENGTH).slice(0, HELD_MOST);
}

/** A further part asked for: the town's list, the API's cursor, how many entries stand before it, and the ids of the card's own rows, which a part does not list again. */
export type TownMoreAsk = { readonly lang: Lang; readonly at: string; readonly ags: string; readonly after: string; readonly from: number; readonly held: readonly string[] };

/** The public request read, or null when it is malformed. */
export function townMoreAskOf(params: URLSearchParams): TownMoreAsk | null {
  const v = (k: string): string => params.get(k) ?? "";
  const [lang, at, ags, after, from] = [v("lang"), v("at"), v("ags"), v("after"), v("from")];
  if (v("card") !== SPEED_CARD || !isLang(lang) || !POINT.test(at) || !/^\d{8}$/u.test(ags) || !CURSOR.test(after) || !/^[1-9]\d{0,5}$/u.test(from)) return null;
  const held = params.getAll("held");
  if (held.length > HELD_MOST || held.some((id) => id === "" || id.length > HELD_ID_LENGTH)) return null;
  return { lang, at, ags, after, from: Number(from), held };
}

/** Its read (`readTownPart`), on the caller's deadline. */
export const readTownMore = (cache: ApiCache, ask: TownMoreAsk, o: { readonly timeoutMs?: number }): Promise<TownRead | null> => readTownPart(cache, ask.lang, ask.at, ask.ags, ask.after, o);

/** How many entries a read of the list holds, whatever of them a page shows, and how many the whole list has. */
export function townSizes(r: BlockRead | null | undefined): { readonly here: number; readonly total: number } {
  const d = isObj(r?.data) ? r.data : {};
  return { here: Array.isArray(d["official"]) ? d["official"].length : 0, total: typeof d["officialTotal"] === "number" ? d["officialTotal"] : 0 };
}

/** What a town's list holds after the entries read, and how it is asked for. */
export type TownNext = {
  readonly at: string;
  readonly ags: string;
  readonly after: string;
  /** The entries standing before it, and those of the whole list. */
  readonly from: number;
  readonly total: number;
  /** The ids of the card's own rows a later part may hold (`heldPast`). */
  readonly held: readonly string[];
};
/** The list's next part, `from` entries standing before it; null where the list ends or the API gives no cursor. */
export function townNextOf(r: BlockRead | null | undefined, from: number, held: readonly string[]): TownNext | null {
  const list = r === null || r === undefined || !("list" in r) ? null : (r as TownRead).list;
  const { total } = townSizes(r);
  return list === null || list.next === null || from >= total ? null : { at: list.at, ags: list.ags, after: list.next, from, total, held };
}

/**
 * The fold of that part: the card pager's `details.pager`, one read per opening, so a town's whole list is reachable
 * and no page carries it unasked; "" for none. Without a script the opened fold holds a link to the part itself.
 */
export function townFold(lang: Lang, next: TownNext | null): string {
  if (next === null) return "";
  const { at, ags, after, from, total, held } = next;
  const c = BLOCKS_COPY[lang].pager;
  const k = Math.min(PLACE_SPEED_TOWN_ROWS, total - from);
  const asked = new URLSearchParams({ card: SPEED_CARD, lang, at, ags, after, from: String(from) });
  for (const id of held) asked.append("held", id);
  const url = `/fragment/more?${asked.toString()}`;
  const label = fill(c.listNext, { k, a: from + 1, b: from + k, n: total });
  return (
    `<details class="pcard__more pager" data-deps="1" data-more="${esc(url)}" data-loaded="${esc(fill(c.listLoaded, { k }))}" data-refreshed="${esc(c.refreshed)}" data-failed="${esc(c.failed)}">` +
    `<summary class="pcard__moresum">${esc(label)}</summary><div class="pcard__morebody"><a href="${esc(url)}" rel="nofollow">${esc(label)}</a></div></details>`
  );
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
