/**
 * The motorway index from viafrei-api: `listMotorways` (every motorway, its counts now,
 * its lamp, the motorways it meets) and the live map (`readLiveMap`), written as the main app's digest wrote the index
 * (`renderMotorwayIndex`): the Stand line, the national summary with the map's thumbnail, the GET form, a number
 * search's line, the overview map, the list (shield, lamp, counts, connections), its notes and the credits. The summary
 * is summed from the same rows the list shows, so the two never disagree, and is the page's description
 * (`data-description`, read by `lib/motorway-head.ts`).
 *
 * A search for a town or a junction (a query without a digit) is `listMotorways` `q` (proposed): the motorways with a
 * junction of that name, each row carrying the junctions matched (`hits`), listed as the digest listed them ("„Kassel“
 * an diesen Autobahnen", each junction a link to its exit page). A number search is the web's own, over every row.
 */
import { madeOf } from "../lib/sources-line.js";
import { everyMotorwayRulesHtml } from "../features/motorway/rules.js";
import { ampelHowHtml } from "./motorway-ampel-parts.js";
import { esc, motorwayBadge } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { HOME_COPY } from "../home/copy.js";
import { TAGS } from "../lib/dates.js";
import { listFormat } from "../lib/intl-formats.js";
import { SETTINGS } from "../lib/settings.js";
import { VG2500 } from "../generated/vg2500.js";
import { MOTORWAY_REGISTER, compareMotorways, motorwayExitPath, motorwayPath } from "../site/motorways.js";
import { exitSlug } from "../site/slug.js";
import { pathFor, type Lang } from "../site/pages.js";
import { atOf, berlinWhen, type BlockRead, contextOf, lacksSources, readBlock } from "./common.js";
import { creditsOf } from "../shared/credit-lines.js";
import { MOTORWAY_STAND_FAMILY, standOf } from "../shared/answer-meta.js";
import { BLOCKS_COPY, fill, plural, pluralWith } from "./copy.js";
import { isQuiet, saidOr } from "./quiet.js";
import { liveMapHtml } from "../features/live-map/figure.js";
import { readLiveMap } from "../features/live-map/read.js";
import { LIVE_MAP_INDEX_ID } from "../features/live-map/rules.js";
import { freshHtml } from "./motorway-card.js";
import { isLamp } from "../features/place/parts.js";
import { lampHtml } from "../features/motorway/ampel.js";
import type { Lamp } from "../features/motorway/conditions.js";
import { countsOf, worstFirst, type MotorwayCounts } from "./motorway-top.js";
import { showsOriginal } from "../i18n/original.js";
import { anyText, arr, count, isObj, nonEmpty, objs } from "../shared/json.js";
import { fillHtml, nameHtml } from "../shared/html.js";
import { INDEX_SEARCH_MAX, motorwaySearchOf } from "../lib/motorway.js";

/** At most this many motorways are named per line of the summary, the rest as "+N" (the main app's `SUMMARY_ROADS_MAX`). */
export const SUMMARY_ROADS_MAX = SETTINGS.motorwayIndexSummaryRoads;
/** The longest description the summary writes (the main app's `SEO_DESCRIPTION_MAX`); a longer one leaves the catalogue's. */
export const INDEX_DESCRIPTION_MAX = SETTINGS.motorwayIndexDescriptionMax;

type IndexSort = "number" | "worst";
export type IndexQuery = { readonly q: string; readonly sort: IndexSort };

/** One motorway of the index: its counts (null: the summary holds no current row of it), its lamp, its connections. */
type IndexRow = { readonly road: string; readonly counts: MotorwayCounts | null; readonly worstDelayS: number | null; readonly lamp: Lamp | null; readonly meets: readonly string[]; readonly hits: readonly IndexHit[] };
/** A junction a text search matched (`MotorwayRow.hits`, proposed): its name, number and kind. */
type IndexHit = { readonly name: string; readonly number: string | null; readonly kind: string };

/** The matched junctions of a row (`hits`), those that name themselves and their kind; none without the field. */
const hitsOf = (v: unknown): readonly IndexHit[] =>
  objs(v).flatMap((h) => {
    const name = nonEmpty(h["name"]);
    const kind = anyText(h["kind"]);
    return name === null || kind === null ? [] : [{ name, number: anyText(h["number"]), kind }];
  });

/** A text search: a query with no digit (a junction or a town); one with a digit is a motorway number. */
const isTextSearch = (q: string): boolean => q !== "" && !/\d/u.test(q);

/** The motorways a row meets, each by its number or as a row of its own. */
const meetsOf = (v: unknown): readonly string[] => arr(v).flatMap((x) => anyText(isObj(x) ? x["road"] : x) ?? []);

/** The rows of a `listMotorways` answer in the natural order; null for another shape. */
function indexRowsOf(data: unknown): readonly IndexRow[] | null {
  if (!Array.isArray(data)) return null;
  const out: IndexRow[] = [];
  for (const x of data as readonly unknown[]) {
    if (!isObj(x) || typeof x["road"] !== "string") return null;
    const lamp = x["lamp"];
    out.push({ road: x["road"], counts: countsOf(x["counts"]), worstDelayS: count(x["worstDelayS"]), lamp: isLamp(lamp) ? lamp : null, meets: meetsOf(x["meets"]), hits: hitsOf(x["hits"]) });
  }
  return out.sort((a, b) => compareMotorways(a.road, b.road));
}

/** The address's choice (`motorwayIndexChoice`'s rules): the query cut as the shell cuts it, the order (most affected first by default). */
export function indexQueryOf(params: URLSearchParams): IndexQuery {
  return { q: motorwaySearchOf(params), sort: params.get("sort") === "number" ? "number" : "worst" };
}

/** A number search (the main app's `searchMotorways`): the motorway of that number first, then those whose number starts with it. */
export function searchByNumber(roads: readonly string[], q: string): readonly string[] {
  const exact = `A${String(Number(/\d{1,3}/u.exec(q)?.[0]))}`;
  const hits = roads.filter((r) => r.startsWith(exact));
  return [...hits.filter((r) => r === exact), ...hits.filter((r) => r !== exact)];
}

const SUMMARY_KINDS = ["closures", "jams", "roadworks"] as const;
type SummaryKind = (typeof SUMMARY_KINDS)[number];
type IndexSummary = { readonly kinds: Readonly<Record<SummaryKind, { readonly n: number; readonly roads: readonly string[] }>>; readonly unread: readonly string[] };

function summaryOf(rows: readonly IndexRow[]): IndexSummary {
  const kind = (k: SummaryKind): { n: number; roads: string[] } => {
    const on = rows.flatMap((r) => (r.counts === null ? [] : [{ road: r.road, n: r.counts[k] }])).filter((r) => r.n > 0);
    return { n: on.reduce((s, r) => s + r.n, 0), roads: on.map((r) => r.road) };
  };
  return { kinds: { closures: kind("closures"), jams: kind("jams"), roadworks: kind("roadworks") }, unread: rows.filter((r) => r.counts === null).map((r) => r.road) };
}

/** A kind's sum in words; `gap` never: the sums stand over a whole answer alone (`renderMotorwayIndexFromApi`), and a road that could not be read is named under them. */
const kindWords = (lang: Lang, s: IndexSummary, k: SummaryKind): string => saidOr(lang, { counts: s.kinds[k].n === 0 ? null : plural(lang, BLOCKS_COPY[lang].counts[k], s.kinds[k].n), gap: false }, BLOCKS_COPY[lang].mwIndex.seo.none[k]);

/** The page's description from the sums (`indexDescriptionOf`), its part after the dash left out where it is too long; null when it does not fit then either. */
function indexDescriptionOf(lang: Lang, s: IndexSummary): string | null {
  const list = listFormat(TAGS[lang], { style: "long", type: "conjunction" }).format(SUMMARY_KINDS.map((k) => kindWords(lang, s, k)));
  const text = fill(BLOCKS_COPY[lang].mwIndex.seo.description, { list });
  const short = `${text.slice(0, text.lastIndexOf(" – "))}.`;
  return [text, short].find((x) => x.length <= INDEX_DESCRIPTION_MAX) ?? null;
}

const shield = (lang: Lang, road: string): string => motorwayBadge(esc(road), { href: MOTORWAY_REGISTER.includes(road) ? motorwayPath(lang, road) : null, label: HOME_COPY[lang].motorwayBadge.replace("{road}", () => road) });

function summaryHtml(lang: Lang, s: IndexSummary, thumb: string): string {
  const c = BLOCKS_COPY[lang].mwIndex.seo;
  const roads = (rs: readonly string[]): string => {
    const more = rs.length - SUMMARY_ROADS_MAX;
    return rs.slice(0, SUMMARY_ROADS_MAX).map((r) => shield(lang, r)).join(" ") + (more > 0 ? ` <span class="motorway-index__n">+${String(more)}</span>` : "");
  };
  const lines = SUMMARY_KINDS.map((k) => {
    const words = kindWords(lang, s, k);
    return s.kinds[k].n === 0 ? `<li>${esc(words)}</li>` : `<li>${fillHtml(c.on, { what: esc(words), roads: roads(s.kinds[k].roads) })}</li>`;
  });
  const unread = s.unread.length === 0 ? "" : `<li class="motorway-summary__unread">${fillHtml(c.unread, { roads: roads(s.unread) })}</li>`;
  return `<section class="motorway-summary" aria-labelledby="mw-summary-h">${thumb}<h2 class="motorway__h2" id="mw-summary-h">${esc(c.head)}</h2><ul>${lines.join("")}${unread}</ul></section>`;
}

function formHtml(lang: Lang, query: IndexQuery): string {
  const c = BLOCKS_COPY[lang].mwIndex;
  const opt = (v: IndexSort, label: string): string => `<option value="${v}"${query.sort === v ? " selected" : ""}>${esc(label)}</option>`;
  return (
    `<form class="motorway-search" method="get" action="${esc(pathFor("motorways", lang))}" role="search">` +
    `<label for="mw-q">${esc(c.extras.search)}</label> <input id="mw-q" name="q" type="search" maxlength="${String(INDEX_SEARCH_MAX)}" autocomplete="off" value="${esc(query.q)}" aria-describedby="mw-q-hint"> ` +
    `<label for="mw-sort">${esc(c.extras.sort)}</label> <select id="mw-sort" name="sort">${opt("number", c.extras.sortNumber)}${opt("worst", c.extras.sortWorst)}</select> ` +
    `<button type="submit">${esc(c.extras.searchButton)}</button>` +
    `<p class="motorway__note" id="mw-q-hint">${esc(c.hint)}</p></form>`
  );
}

/** A motorway's counts in the index's words: closures, jams, the warnings when there are any, roadworks (`motorwayCountsText`). */
function countsText(lang: Lang, n: MotorwayCounts): string {
  const w = BLOCKS_COPY[lang].counts;
  return [plural(lang, w.closures, n.closures), plural(lang, w.jams, n.jams), ...(n.warnings > 0 ? [plural(lang, w.warnings, n.warnings)] : []), plural(lang, w.roadworks, n.roadworks)].join(" · ");
}

/** The reads the index stands on: the motorways and the live map (null: none drawn, a search asks none). */
type IndexReads = { readonly list: BlockRead; readonly map: Awaited<ReturnType<typeof readLiveMap>> };

/** A matched junction as the digest named it (`junctionHtml`): "AK Köln-Nord" on the German page, the kind in words elsewhere, linked to its exit page. */
function hitHtml(lang: Lang, road: string, h: IndexHit): string {
  const href = esc(motorwayExitPath(lang, road, exitSlug({ no: h.number, name: h.name })));
  const type = HIT_TYPE[h.kind] ?? "AS";
  const word = type === "AS" ? "where.exit" : "where.interchange";
  const text = showsOriginal(lang) ? nameHtml(`${type} ${h.name}`) : fillHtml(HOME_COPY[lang].tiles[word], { n: nameHtml(h.name) });
  return `<a href="${href}">${text}</a>`;
}
/** The type word of a junction's kind; any other kind is an exit. */
const HIT_TYPE: Readonly<Record<string, "AK" | "AD">> = { interchange: "AK", triangle: "AD" };

/** The line that says how old the figures are, or that there are none to show. */
function standHtml(lang: Lang, list: BlockRead, s: ReturnType<typeof standOf>, now: Date): string {
  const c = BLOCKS_COPY[lang].mwIndex.page;
  const sign = freshHtml(lang, list, now, MOTORWAY_STAND_FAMILY);
  if (s === null) return `<p class="motorway__error">${esc(c.liveError)} ${sign}</p>`;
  if (list.stale || s.stale) return `<p class="motorway__stale">${esc(fill(c.stale, { t: berlinWhen(lang, new Date(s.at), atOf(list)) }))} ${sign}</p>`;
  return `<p class="motorway__stand">${sign}</p>`;
}

/** What a search found: how many, or nothing, with the way back to all. */
function foundHtml(lang: Lang, q: string, n: number): string {
  const c = BLOCKS_COPY[lang].mwIndex;
  const all = `<a href="${esc(pathFor("motorways", lang))}">${esc(c.extras.showAll)}</a>`;
  if (n > 0) return `<p class="motorway__note" role="status">${esc(pluralWith(lang, c.extras.found, n, { n, q }))} · ${all}</p>`;
  return `<p class="motorway__none" role="status">${esc(fill(isTextSearch(q) ? c.noMatch : c.extras.noMatch, { q }))} ${all}</p>`;
}

/** #996: a town or junction found — which motorways, and where: each junction a link to that motorway's exit page. */
function townsHtml(lang: Lang, q: string, rows: readonly IndexRow[]): string {
  const c = BLOCKS_COPY[lang].mwIndex;
  const at = (r: IndexRow): string => fillHtml(c.atJunctions, { junctions: r.hits.map((h) => hitHtml(lang, r.road, h)).join(", ") });
  const items = rows.filter((r) => r.hits.length > 0).map((r) => `<li>${shield(lang, r.road)} ${at(r)}</li>`);
  return `<h2 class="motorway__h2">${esc(fill(c.townHits, { q }))}</h2><ul class="motorway-index__towns">${items.join("")}</ul>`;
}

/** One motorway of the list: its shield, its lamp, its counts, and the motorways it meets. */
function rowHtml(lang: Lang, r: IndexRow, whole: boolean): string {
  const c = BLOCKS_COPY[lang].mwIndex;
  const parts = [shield(lang, r.road)];
  if (r.lamp !== null) parts.push(lampHtml(lang, r.lamp));
  if (r.counts !== null) {
    const nothing = Object.values(r.counts).every((n) => n === 0);
    // a lamp that is not green has a reason, and a source that did not answer may hold a report
    const quiet = nothing && isQuiet(lang, { gap: !whole || (r.lamp !== null && r.lamp !== "green") });
    const said = quiet ? c.page.nothing : nothing ? "" : countsText(lang, r.counts);
    if (said !== "") parts.push(`<span class="motorway-index__n">${esc(said)}</span>`);
  }
  if (r.meets.length > 0) parts.push(`<span class="motorway-index__joins">${fillHtml(c.connects, { roads: r.meets.map((o) => shield(lang, o)).join(" ") })}</span>`);
  return `<li>${parts.join(" ")}</li>`;
}

/** The rows a query lists, in its order: the API's own for a town, those of a number, or all. */
function askedRows(rows: readonly IndexRow[], query: IndexQuery): readonly IndexRow[] {
  const number = query.q !== "" && !isTextSearch(query.q);
  const asked = number ? searchByNumber(rows.map((r) => r.road), query.q).flatMap((road) => rows.filter((r) => r.road === road)) : rows;
  return query.sort === "worst" ? [...asked].sort(worstFirst) : asked;
}

/** Under current figures: how the most affected are ordered, where that was asked, and what the figures count. */
function notesHtml(lang: Lang, query: IndexQuery): string {
  const { extras, page } = BLOCKS_COPY[lang].mwIndex;
  const notes = query.sort === "worst" ? [extras.worstNote, page.countsNote] : [page.countsNote];
  return notes.map((n) => `<p class="motorway__note">${esc(n)}</p>`).join("");
}

/** The index from its reads; null for an answer of another shape. A text search lists the rows the API matched (`q`) with their junctions. */
function renderMotorwayIndexFromApi(lang: Lang, x: IndexReads, query: IndexQuery, now: Date = new Date()): string | null {
  const c = BLOCKS_COPY[lang].mwIndex;
  const rows = indexRowsOf(x.list.data);
  if (rows === null) return null;
  // the owner rule: the Stand is the Autobahn GmbH tick (the freshest delivering source), not the oldest feed's check
  const s = standOf(x.list.meta, MOTORWAY_STAND_FAMILY);
  const current = s !== null && !s.stale && !x.list.stale;
  const listed = askedRows(rows, query);
  // the sums say "none" of a kind, so they stand only over an answer that lacks no source
  const summary = query.q === "" && current && !lacksSources(x.list) ? summaryOf(rows) : null;
  const description = summary === null ? null : indexDescriptionOf(lang, summary);
  // without the map's lines there is no map and no word of it: the list below holds every road with its counts
  const map = x.map === null ? "" : liveMapHtml(lang, x.map, { id: LIVE_MAP_INDEX_ID, frame: null, title: BLOCKS_COPY[lang].lmap.mapTitle, heading: true, order: listed.map((r) => r.road) });
  const thumb = map === "" ? "" : `<a class="motorway__thumb" href="#mw-ov-h" aria-label="${esc(c.extras.mapHead)}"><svg viewBox="0 0 ${String(VG2500.width)} ${String(VG2500.height)}" aria-hidden="true" focusable="false"><use href="#mw-ov-g"/></svg></a>`;
  const described = description === null ? "" : ` data-description="${esc(description)}"`;
  return (
    `<section class="motorways" id="motorway-index" aria-label="${esc(c.label)}"${described}>` +
    standHtml(lang, x.list, s, now) +
    (summary === null ? "" : summaryHtml(lang, summary, thumb)) +
    formHtml(lang, query) +
    (query.q === "" ? "" : foundHtml(lang, query.q, listed.length)) +
    (isTextSearch(query.q) && listed.length > 0 ? townsHtml(lang, query.q, rows) : "") +
    map +
    (listed.length === 0 ? "" : `<ul class="motorway-index">${listed.map((r) => rowHtml(lang, r, !lacksSources(x.list))).join("")}</ul>`) +
    (current ? notesHtml(lang, query) : "") +
    // what holds on every motorway stands here once; each road's page links it
    (query.q === "" ? ampelHowHtml(lang) + everyMotorwayRulesHtml(lang, x.list) : "") +
    `<footer class="motorway__foot">${madeOf(creditsOf(contextOf(lang, x.list)))}</footer>` +
    `</section>`
  );
}

/** Reads and writes the index (a text search asks `listMotorways` with `q`); null for no answer. */
export async function fetchMotorwayIndexFromApi(lang: Lang, cache: ApiCache, query: IndexQuery, o: { readonly timeoutMs?: number } = {}): Promise<string | null> {
  const [list, map] = await Promise.all([readBlock(cache, lang, "/v1/motorways", isTextSearch(query.q) ? { q: query.q } : undefined, { ...o, first: true }), query.q === "" ? readLiveMap(cache, lang, o) : Promise.resolve(null)]);
  if (list === null) return null;
  return renderMotorwayIndexFromApi(lang, { list, map }, query);
}
