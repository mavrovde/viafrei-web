/**
 * The News page's long closures from viafrei-api (viafrei-web#13), written in the main app's traffic-news markup
 * (`renderAnnouncements`), so `NewsPage.astro` embeds it unchanged.
 *
 * The read: `listStateRoadConditions` for all of Germany (`state=de`), closures only, with `min_duration_h=24`
 * ("News long closures"): the closures whose publisher states an end at least a
 * day after the earlier of their start and now. The rule is the main app's `buildAnnouncements`, and the site judges it
 * again with its own clock at every render (`inForceAt`), so a kept answer never shows a closure whose end has passed:
 *
 *   - a closure of the national reading only (`NATIONAL_FAMILIES`: the main app reads this block from its national
 *     road read, which admits the motorway feeds and never a city or Land feed; viafrei-web#87);
 *   - a closure with a stated end, not the publishers' 2099 sentinel, still to come, at least `ANNOUNCE_MIN_S` after
 *     the earlier of its start and now;
 *   - one event published twice (per direction, by two publishers) is one entry (`sameRoadEvent`: the same road, a start
 *     within ten minutes, the same words, or two publishers' copies within a kilometre), the copy of the publisher of
 *     precedence kept (Autobahn GmbH, then the NMS, then BASt), the others' lines beside it;
 *   - the longest first, then by road and id; at most `ANNOUNCE_LIMIT`.
 *
 * Each entry: the badge, the end (and the start) in Berlin time, the road's badge and the closure word, the publisher's
 * words on the German page only (the main app's `titleParts`), the question an assistant answers from the same rows,
 * and the entry's own source lines from the answer's `meta.attribution`. No fuel operation is asked and no Tankerkönig
 * datum written.
 */
import { pagedRows } from "../lib/card-rows.js";
import { createHash } from "node:crypto";
import { esc, motorwayBadge } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { metaOf, type Attribution } from "../shared/answer-meta.js";
import { HOME_COPY, tt } from "../home/copy.js";
import { momentText } from "../shared/moments.js";
import { creditLines } from "../shared/credit-lines.js";
import { MOTORWAY_REGISTER, motorwayPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { contextOf, instant, lacksSources, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { saidOr } from "./quiet.js";
import { headlinedOf, ownHeadline, publishedHeadline, type Headlined } from "../features/situation/headline.js";
import { phaseNow, phaseOf, rowNow } from "../features/situation/phase.js";
import { codeUnitOrder, isDash, isDigit, isSpace, runStart, trimEndWhere } from "../lib/text-scan.js";
import { logLine } from "../lib/log.js";
import { SETTINGS } from "../lib/settings.js";
import { apiLangFor } from "../api/client.js";
import { showsOriginal } from "../i18n/original.js";
import { nonEmpty, num, objOf, objs, str, strs } from "../shared/json.js";
import { metresBetween } from "../shared/geo.js";

const ROADS_PATH = "/v1/states/{state}/road-conditions" as const;
/** A closure is "long" from one day of planned duration (the main app's `ANNOUNCE_MIN_S`). */
const ANNOUNCE_MIN_S = 24 * 3600;
/** How many the page shows: the longest first. */
export const ANNOUNCE_LIMIT = 8;
/** The publishers' open-ended sentinel year. */
const OPEN_ENDED_YEAR = 2099;
/** The most the API gives a page, and the pages read: the long closures are a few dozen; a longer list is cut and said so in the log. */
export const NEWS_PAGE_LIMIT = SETTINGS.newsPageLimit;
export const NEWS_MAX_PAGES = SETTINGS.newsMaxPages;
/** The main app's `SAME_EVENT_START_TOLERANCE_MS`, `SAME_EVENT_DISTANCE_M` and `ROAD_NOW_SOURCE_PRECEDENCE`. */
const SAME_EVENT_START_TOLERANCE_MS = 10 * 60_000;
const SAME_EVENT_DISTANCE_M = 1000;
/**
 * The families the main app's national road read admits (`roadNowSourceGates()` without city feeds: the Autobahn ticks
 * and `ROAD_EVENT_FEED_KEYS`). The API's `state=de` answer also carries the city and Land feeds; the News block is the
 * national reading, so a closure of any other family is not one of its entries (viafrei-web#87).
 */
const NATIONAL_FAMILIES: readonly string[] = ["autobahn", "roadworks_bast", "ald_14d", "nms_events", "bab_messages"];
const PRECEDENCE: Readonly<Record<string, number>> = { autobahn: 0, nms_events: 1, roadworks_bast: 2 };
const precedenceOf = (family: string): number => PRECEDENCE[family] ?? 9;

/** One closure as the API states it, read for the rule. */
export type Closure = {
  readonly id: string;
  /** Whether it is over (`rowNow`), and whether the end of its phase is reached with the next one not read. */
  readonly over: (now: Date) => boolean;
  readonly reached: (now: Date) => boolean;
  /** `RoadSituation.eventKey`: the platform's own event key, the main app's permalink basis; null without one. */
  readonly key: string | null;
  readonly road: string | null;
  /** The publisher's title; null when it gave none. */
  readonly headline: string | null;
  /** The situation's headline as the API states it, for ViaFrei's own word (`ownHeadline`). */
  readonly said: Headlined;
  readonly since: Date | null;
  readonly until: Date | null;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly family: string;
  /** The further families that state the same closure (`alsoFrom`). */
  readonly from: readonly string[];
};
/** One entry: the closure kept, and the families of the copies folded into it. */
type Announcement = Closure & { readonly until: Date; readonly also: readonly string[] };

/** The closures of the answer; a situation without an id or a family is not one (it cannot be credited), nor one of a family the national reading does not admit. */
export function closuresOf(data: unknown): readonly Closure[] {
  return objs(objOf(data)?.["situations"]).flatMap((s): Closure[] => {
    const id = str(s["id"]);
    const family = NATIONAL_FAMILIES.find((f) => f === str(s["sourceFamily"]));
    if (s["kind"] !== "closure" || id === null || family === undefined) return [];
    const said = headlinedOf(s, "closure");
    const loc = objOf(s["location"]);
    return [
      {
        id,
        key: str(s["eventKey"]),
        road: str(s["road"]),
        headline: str(publishedHeadline(said)),
        said,
        ...timesOf(s),
        over: (now) => rowNow(s, now) === "over",
        reached: (now) => phaseNow(s, now) === "reached",
        lat: num(loc?.["lat"]),
        lon: num(loc?.["lon"]),
        family,
        from: strs(s["alsoFrom"]).filter((f) => f !== family),
      },
    ];
  });
}

/** The time a closure is told for: of works in phases the phase whose words it shows, not the whole works. */
function timesOf(s: Readonly<Record<string, unknown>>): Pick<Closure, "since" | "until"> {
  const phase = phaseOf(s);
  if (phase !== null) return { since: phase.from, until: phase.until };
  const v = objOf(s["validity"]);
  return { since: instant(v?.["from"]), until: instant(v?.["until"]) };
}

const hasEnd = (until: Date | null): until is Date => until !== null && until.getUTCFullYear() < OPEN_ENDED_YEAR;

const normText = (s: string | null): string => (s ?? "").toLowerCase().replace(/\s+/gu, " ");
/** The main app's `sameRoadEvent` for two closures (one band): the same road and start, and the same words or two publishers' copies a kilometre apart. */
function sameEvent(a: Closure, b: Closure): boolean {
  if (a.road === null || a.road !== b.road) return false;
  if (a.since === null || b.since === null || Math.abs(a.since.getTime() - b.since.getTime()) > SAME_EVENT_START_TOLERANCE_MS) return false;
  // two closures without their publisher's words say nothing alike: only the place can tell them the same
  if (normText(a.headline) !== "" && normText(a.headline) === normText(b.headline)) return true;
  if (a.family === b.family) return false;
  return a.lat !== null && a.lon !== null && b.lat !== null && b.lon !== null && metresBetween({ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon }) <= SAME_EVENT_DISTANCE_M;
}

/** The main app's `buildAnnouncements` and `inForceAt` at `now`: the long closures, folded, the longest first. */
export function announcementsOf(closures: readonly Closure[], now: Date, credited: (family: string) => boolean = () => true, limit: number = ANNOUNCE_LIMIT): readonly Announcement[] {
  const t = now.getTime();
  const long = closures.filter((c): c is Closure & { until: Date } => {
    // the end of a phase read as in force is no end of the closure: the next reading says what follows
    if (!hasEnd(c.until) || c.over(now)) return false;
    const from = c.since === null ? t : Math.min(c.since.getTime(), t);
    return c.until.getTime() - from >= ANNOUNCE_MIN_S * 1000;
  });
  const kept: Announcement[] = [];
  for (const c of long) {
    const i = kept.findIndex((k) => sameEvent(k, c));
    if (i < 0) {
      kept.push({ ...c, also: [...c.from].sort(codeUnitOrder) });
      continue;
    }
    const k = kept[i]!;
    const [winner, loser] = precedenceOf(c.family) < precedenceOf(k.family) ? [c, k] : [k, c];
    const others = (families: readonly string[]): readonly string[] => [...new Set(families)].filter((f) => f !== winner.family);
    kept[i] = { ...winner, until: winner.until, also: [...others([...k.also, ...c.from, loser.family])].sort(codeUnitOrder), from: others([...k.from, ...c.from]) };
  }
  const span = (a: Announcement): number => a.until.getTime() - (a.since?.getTime() ?? t);
  // an entry whose publisher's line the answer does not carry is not shown: nothing may stand without its source
  return kept.filter((a) => credited(a.family)).sort((a, b) => span(b) - span(a) || (a.road ?? "").localeCompare(b.road ?? "", "en") || a.id.localeCompare(b.id, "en")).slice(0, limit);
}

/**
 * A stable, short permalink id for one entry: the main app's `announcementId` over the platform's event key (the
 * `RoadSituation.eventKey`), so a link to an entry made on the main app's page keeps landing on it; over the
 * API's situation id while the answer carries no key.
 */
export const announcementId = (id: string): string => `traffic-${createHash("sha256").update(id).digest("hex").slice(0, 12)}`;

// --- the main app's `titleParts(road, title).what`: the publisher's words with the road and internal references taken out
/** A work order ("AB_2026-12345"), with the short code in capitals before its number; any other word before it stays. */
const WORK_ORDER_RE = /(?:(?<![A-Za-zÄÖÜäöü])[A-ZÄÖÜ]{1,6}[_ -]?)?\d{4}-\d{4,}(?:[_-][A-Za-z0-9]+)*[_-]?/gu;
const REF_HEAD = /^[A-ZÄÖÜ]$/u;
const REF_LETTER = /^[A-Za-zÄÖÜäöü]$/u;
const isRefLetter = (ch: string | undefined): boolean => ch !== undefined && REF_LETTER.test(ch);
/** Where the reference a title ends with starts: "AB 1234" (2–4 letters, 2–6 digits) or "12-34". -1: none. */
function trailingRefOf(text: string, end: number): number {
  const digits = runStart(text, end, isDigit);
  const count = end - digits;
  if (text[digits - 1] === "-") {
    const first = runStart(text, digits - 1, isDigit);
    const lead = digits - 1 - first;
    return count >= 1 && count <= 4 && lead >= 1 && lead <= 4 ? first : -1;
  }
  if (count < 2 || count > 6 || !isSpace(text[digits - 1])) return -1;
  const gap = runStart(text, digits, isSpace);
  const word = runStart(text, gap, isRefLetter);
  return gap - word >= 2 && gap - word <= 4 && REF_HEAD.test(text.charAt(word)) ? word : -1;
}
/** The text without a trailing " - AB 1234" or " – 12-34" reference and the white space before it; read once. */
function withoutTrailingRef(text: string): string {
  // without a reference (-1) no dash stands before it either
  const dash = runStart(text, trailingRefOf(text, runStart(text, text.length, isSpace)), isSpace);
  // the dash itself goes with the title's edges (`tidyTitle`)
  return isDash(text[dash - 1]) ? text.slice(0, dash) : text;
}
const NON_VALUE_RE = /^(?:undefined|null|nan|n\/?a|-+)?$/iu;
const saysSomething = (text: string): boolean => !NON_VALUE_RE.test(text);
const collapseSeparatorRuns = (text: string): string => text.replace(/[\s\-–—_]+/gu, (run) => (run.replace(/\s/gu, "").length >= 2 ? " – " : run));
const isTitleEdge = (ch: string | undefined): boolean => ch !== undefined && (isSpace(ch) || "-–—_|:,.".includes(ch));
const tidyTitle = (text: string): string => trimEndWhere(collapseSeparatorRuns(text.replace(/\s+/gu, " ")).replace(/^[\s\-–—_|:,.]+/u, ""), isTitleEdge);
/** A title without the road it starts with ("A3", "A 03", the bare number). */
function withoutRoad(road: string | null, text: string): string {
  const m = /^([A-Z]+)(\d+)$/u.exec(road ?? "");
  if (m === null) return text;
  const [, letters = "", number = ""] = m;
  return text.replace(new RegExp(String.raw`^(?:${letters}\s*0*${number}|0*${number})\b`, "u"), "");
}
/** The words an entry prints under its title (German page only); null when the title said nothing beyond the road and the stretch. */
export function whatOf(road: string | null, title: string | null): string | null {
  // the main app's `eventTitle`: a title that is only the kind's code says nothing
  const original = (title ?? "").trim();
  if (original === "closure" || /^[a-z]+(?:[A-Z][a-z0-9]*)+$/u.test(original)) return null;
  const pipe = original.indexOf("|");
  if (pipe >= 0) {
    const section = tidyTitle(original.slice(pipe + 1));
    const head = tidyTitle(withoutRoad(road, tidyTitle(original.slice(0, pipe))));
    if (saysSomething(section)) return saysSomething(head) ? head : null;
  }
  const cleaned = tidyTitle(withoutTrailingRef(withoutRoad(road, original).replace(WORK_ORDER_RE, " ")));
  return saysSomething(cleaned) ? cleaned : null;
}

const shield = (lang: Lang, road: string): string => motorwayBadge(esc(road), { href: MOTORWAY_REGISTER.includes(road) ? motorwayPath(lang, road) : null, label: HOME_COPY[lang].motorwayBadge.replace("{road}", () => road) });

/** The reads the block is written from: the pages of the answer (null: no answer and nothing kept); `cut`: a later page did not come. */
type NewsReads = { readonly pages: readonly BlockRead[] | null; readonly cut?: boolean };

/** The fragment: the list, the "none" line, or the "could not be read" line (the main app's three answers). */
export function renderNewsTraffic(lang: Lang, reads: NewsReads, now: Date): string {
  const c = BLOCKS_COPY[lang].news;
  const pages = reads.pages ?? [];
  const [first] = pages;
  if (first === undefined) return `<p class="news-traffic news-traffic--error">${esc(c.unavailable)}</p>`;
  const byFamily = new Map<string, Attribution>(pages.flatMap((p) => p.meta.attribution.map((a) => [a.family, a] as const)));
  const items = announcementsOf(pages.flatMap((p) => closuresOf(p.data)), now, (f) => byFamily.has(f));
  if (items.length === 0) return `<p class="news-traffic news-traffic--none">${esc(saidOr(lang, { gap: reads.cut === true || pages.some(lacksSources) }, c.none))}</p>`;
  const ctx = contextOf(lang, first);
  const rest = reads.cut === true ? `<p class="news-traffic">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : "";
  return pagedRows(lang, items.map((a) => entryHtml(lang, a, now, ctx, byFamily)), '<ul class="news-list news-traffic">') + rest;
}

/** Since when it is closed; one that has not begun says from when it will be. */
function startText(lang: Lang, from: Date, now: Date): string {
  const t = momentText(lang, from, now);
  return from.getTime() > now.getTime() ? fill(BLOCKS_COPY[lang].entries.when.from, { a: t }) : fill(BLOCKS_COPY[lang].news.since, { t });
}

function entryHtml(lang: Lang, a: Announcement, now: Date, ctx: ReturnType<typeof contextOf>, byFamily: ReadonlyMap<string, Attribution>): string {
  const c = BLOCKS_COPY[lang].news;
  const { road: named, since: from } = a;
  const road = named === null ? "" : `${shield(lang, named)} `;
  const ask = named === null ? c.askNoRoad : fill(c.ask, { road: named });
  const words = whatOf(a.road, a.headline);
  const own = ownHeadline(lang, a.said);
  const printed = showsOriginal(lang) && words !== null ? words : own;
  const what = printed === null ? "" : `<p class="news-entry__text">${esc(printed)}</p>`;
  const germanOnly = !showsOriginal(lang) && words !== null ? `<p class="news-entry__note">${esc(c.germanOnly)}</p>` : "";
  // the end of a phase read as in force is no end of the closure
  const until = a.reached(now) ? BLOCKS_COPY[lang].entries.when.phaseNextUnread : fill(c.until, { t: momentText(lang, a.until, now) });
  const since = from === null ? "" : ` · ${esc(startText(lang, from, now))}`;
  // the entry's own lines: its publisher's, then each other publisher of its copies, once per licence (the main app's rule);
  // a family the API lists the closure with (`alsoFrom`) is always named
  const licence = byFamily.get(a.family)?.licence;
  const others = a.also.filter((f) => a.from.includes(f) || byFamily.get(f)?.licence !== licence);
  const credits = creditLines(ctx, [a.family, ...others].flatMap((f) => byFamily.get(f) ?? [])).join("");
  return (
    `<li class="news-entry news-entry--traffic" id="${announcementId(a.key ?? a.id)}">` +
    `<p class="news-entry__meta"><span class="news-badge news-badge--traffic">${esc(c.badge)}</span> ` +
    `<span class="news-entry__when">${esc(until)}${since}</span></p>` +
    `<h3 class="news-entry__title">${road}${esc(tt(lang, "kind.closure"))}</h3>` +
    what +
    germanOnly +
    `<p class="news-entry__ask"><span class="news-entry__asklabel">${esc(c.askLabel)}:</span> <q>${esc(ask)}</q> ` +
    `<a href="/${lang}/connect">${esc(c.connect)}</a></p>` +
    `<footer class="news-entry__foot">${credits}</footer>` +
    `</li>`
  );
}

/** One page of the answer as a read with the cursor of the next (null: no more), or null when the API gave none. */
function pageOf(answer: Awaited<ReturnType<ApiCache["get"]>>): { readonly read: BlockRead; readonly next: string | null } | null {
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const { data, meta: stated } = answer.envelope;
  const meta = metaOf(stated);
  if (meta === null) return null;
  const page = objOf(objOf(stated)?.["page"]);
  return { read: { data, meta, heldMs: answer.ageMs, stale: answer.state === "stale" }, next: page?.["hasMore"] === true ? nonEmpty(page["nextCursor"]) : null };
}

/** The read: all of Germany's long closures, page after page while the API says there are more (at most `NEWS_MAX_PAGES`). */
export async function readNewsTraffic(cache: ApiCache, lang: Lang, o: { readonly timeoutMs?: number } = {}): Promise<NewsReads> {
  const pages: BlockRead[] = [];
  const wait = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  let cursor: string | null = null;
  for (let i = 0; i < NEWS_MAX_PAGES; i++) {
    const params = { state: "de", kinds: "closure", min_duration_h: ANNOUNCE_MIN_S / 3600, limit: NEWS_PAGE_LIMIT, ...(cursor === null ? {} : { cursor }) };
    const page = pageOf(await cache.get<unknown, typeof ROADS_PATH>(ROADS_PATH, params, { apiLang: apiLangFor(ROADS_PATH, lang), ...wait }));
    // a first page not given is no answer; a later one leaves the pages read, and the list says that some may be missing
    if (page === null) return pages.length === 0 ? { pages: null } : { pages, cut: true };
    pages.push(page.read);
    cursor = page.next;
    if (cursor === null) break;
  }
  if (cursor !== null) logLine(40, { kind: "news_list_cut", key: ROADS_PATH, count: NEWS_MAX_PAGES }, "the long closures go on past the last page read: the list shown is cut");
  return { pages };
}

/** The fragment from the API (`NewsPage.astro`). */
export async function newsTrafficFromApi(lang: Lang, api: { readonly cache: ApiCache; readonly timeoutMs?: number; readonly now?: () => Date }): Promise<string> {
  const reads = await readNewsTraffic(api.cache, lang, api);
  return renderNewsTraffic(lang, reads, api.now?.() ?? new Date());
}
