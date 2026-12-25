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
import { esc, motorwayBadge } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { HOME_COPY, tt } from "../home/copy.js";
import { TAGS } from "../lib/dates.js";
import { listFormat } from "../lib/intl-formats.js";
import { SETTINGS } from "../lib/settings.js";
import { VG2500 } from "../generated/vg2500.js";
import { MOTORWAY_REGISTER, compareMotorways, motorwayExitPath, motorwayPath } from "../site/motorways.js";
import { exitSlug } from "../site/slug.js";
import { pathFor, type Lang } from "../site/pages.js";
import { atOf, berlinWhen, contextOf, creditsOf, readBlock, sourcesFoot, type BlockRead } from "./common.js";
import { MOTORWAY_STAND_FAMILY, standOf } from "../home/germany-now.js";
import { BLOCKS_COPY, fill, plural, pluralWith } from "./copy.js";
import { LIVE_MAP_INDEX_ID, liveMapHtml, readLiveMap } from "./live-map.js";
import { freshHtml } from "./motorway-card.js";
import { lampHtml, type Lamp } from "./motorway-page.js";
import type { MotorwayCounts } from "./motorway-top.js";
import { showsOriginal } from "../i18n/original.js";

/** At most this many motorways are named per line of the summary, the rest as "+N" (the main app's `SUMMARY_ROADS_MAX`). */
export const SUMMARY_ROADS_MAX = SETTINGS.motorwayIndexSummaryRoads;
/** The longest description the summary writes (the main app's `SEO_DESCRIPTION_MAX`); a longer one leaves the catalogue's. */
export const INDEX_DESCRIPTION_MAX = SETTINGS.motorwayIndexDescriptionMax;
/** The longest query the form takes (the main app's `INDEX_SEARCH_MAX`). */
export const INDEX_SEARCH_MAX = SETTINGS.motorwayIndexSearchMax;

export type IndexSort = "number" | "worst";
export type IndexQuery = { readonly q: string; readonly sort: IndexSort };

/** One motorway of the index: its counts (null: the summary holds no current row of it), its lamp, its connections. */
export type IndexRow = { readonly road: string; readonly counts: MotorwayCounts | null; readonly worstDelayS: number | null; readonly lamp: Lamp | null; readonly meets: readonly string[]; readonly hits?: readonly IndexHit[] };
/** A junction a text search matched (`MotorwayRow.hits`, proposed): its name, number and kind. */
export type IndexHit = { readonly name: string; readonly number: string | null; readonly kind: string };

/** The matched junctions of a row (`hits`): undefined without the field, the well-formed ones otherwise. */
function hitsOf(v: unknown): readonly IndexHit[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return (v as readonly unknown[]).flatMap((h) => {
    if (typeof h !== "object" || h === null) return [];
    const o = h as Record<string, unknown>;
    return typeof o["name"] === "string" && o["name"] !== "" && typeof o["kind"] === "string" ? [{ name: o["name"], number: typeof o["number"] === "string" ? o["number"] : null, kind: o["kind"] }] : [];
  });
}

/** A text search: a query with no digit (a junction or a town); one with a digit is a motorway number. */
export const isTextSearch = (q: string): boolean => q !== "" && !/\d/u.test(q);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
function countsOf(v: unknown): MotorwayCounts | null {
  if (!isObj(v)) return null;
  const { closures, jams, warnings, roadworks } = v;
  return count(closures) && count(jams) && count(warnings) && count(roadworks) ? { closures, jams, warnings, roadworks } : null;
}
const meetsOf = (v: unknown): readonly string[] => (Array.isArray(v) ? (v as readonly unknown[]).flatMap((x) => (typeof x === "string" ? [x] : isObj(x) && typeof x["road"] === "string" ? [x["road"]] : [])) : []);

/** The rows of a `listMotorways` answer in the natural order; null for another shape. */
export function indexRowsOf(data: unknown): readonly IndexRow[] | null {
  if (!Array.isArray(data)) return null;
  const out: IndexRow[] = [];
  for (const x of data as readonly unknown[]) {
    if (!isObj(x) || typeof x["road"] !== "string") return null;
    const d = x["worstDelayS"];
    const l = x["lamp"];
    const hits = hitsOf(x["hits"]);
    out.push({ road: x["road"], counts: countsOf(x["counts"]), worstDelayS: typeof d === "number" && d >= 0 ? d : null, lamp: l === "red" || l === "amber" || l === "green" ? l : null, meets: meetsOf(x["meets"]), ...(hits === undefined ? {} : { hits }) });
  }
  return out.sort((a, b) => compareMotorways(a.road, b.road));
}

/** The address's choice (`motorwayIndexChoice`'s rules): the query cut as the shell cuts it, the order (most affected first by default). */
export function indexQueryOf(params: URLSearchParams): IndexQuery {
  const raw = params.get("q") ?? "";
  const q = raw
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} .\-]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, /\d/u.test(raw) ? 12 : INDEX_SEARCH_MAX);
  return { q, sort: params.get("sort") === "number" ? "number" : "worst" };
}

/** A number search (the main app's `searchMotorways`): the motorway of that number first, then those whose number starts with it. */
export function searchByNumber(roads: readonly string[], q: string): readonly string[] {
  const digits = /(\d{1,3})/u.exec(q)?.[1];
  if (digits === undefined) return [];
  const n = String(Number(digits));
  const exact = roads.find((r) => r === `A${n}`);
  const hits = roads.filter((r) => r.slice(1).startsWith(n));
  return exact === undefined ? hits : [exact, ...hits.filter((r) => r !== exact)];
}

/** Most affected first: closures and jams together, the longest delay, the warnings, the roadworks; a row without counts last. */
function worstFirst(a: IndexRow, b: IndexRow): number {
  const s = (r: IndexRow): readonly number[] => (r.counts === null ? [-1, -1, -1, -1] : [r.counts.closures + r.counts.jams, r.worstDelayS ?? 0, r.counts.warnings, r.counts.roadworks]);
  const x = s(a);
  const y = s(b);
  for (let k = 0; k < x.length; k += 1) if (x[k] !== y[k]) return (y[k] ?? 0) - (x[k] ?? 0);
  return compareMotorways(a.road, b.road);
}

const SUMMARY_KINDS = ["closures", "jams", "roadworks"] as const;
type SummaryKind = (typeof SUMMARY_KINDS)[number];
type IndexSummary = { readonly kinds: Readonly<Record<SummaryKind, { readonly n: number; readonly roads: readonly string[] }>>; readonly unread: readonly string[] };

function summaryOf(rows: readonly IndexRow[]): IndexSummary {
  const kind = (k: SummaryKind): { n: number; roads: string[] } => {
    const on = rows.filter((r) => r.counts !== null && r.counts[k] > 0);
    return { n: on.reduce((s, r) => s + (r.counts?.[k] ?? 0), 0), roads: on.map((r) => r.road) };
  };
  return { kinds: { closures: kind("closures"), jams: kind("jams"), roadworks: kind("roadworks") }, unread: rows.filter((r) => r.counts === null).map((r) => r.road) };
}

const kindWords = (lang: Lang, s: IndexSummary, k: SummaryKind): string => (s.kinds[k].n === 0 ? BLOCKS_COPY[lang].mwIndex.seo.none[k] : plural(lang, BLOCKS_COPY[lang].counts[k], s.kinds[k].n));

/** The page's description from the sums (`indexDescriptionOf`), shortened by its own structure; null when it does not fit. */
export function indexDescriptionOf(lang: Lang, s: IndexSummary | null, max: number = INDEX_DESCRIPTION_MAX): string | null {
  if (s === null) return null;
  const list = listFormat(TAGS[lang], { style: "long", type: "conjunction" }).format(SUMMARY_KINDS.map((k) => kindWords(lang, s, k)));
  const text = fill(BLOCKS_COPY[lang].mwIndex.seo.description, { list });
  if (text.length <= max) return text;
  const dash = text.lastIndexOf(" – ");
  const short = dash > 0 ? `${text.slice(0, dash)}.` : text;
  return short.length <= max ? short : null;
}

const shield = (lang: Lang, road: string): string => motorwayBadge(esc(road), { href: MOTORWAY_REGISTER.includes(road) ? motorwayPath(lang, road) : null, label: HOME_COPY[lang].motorwayBadge.replace("{road}", () => road) });
/** A text with `{name}` holes filled by markup: the text escaped, the markup as it is. */
const fillHtml = (text: string, vars: Readonly<Record<string, string>>): string => {
  const marks = Object.keys(vars).map((k, i) => [k, `\u0000${String(i)}\u0000`] as const);
  let out: string = esc(fill(text, Object.fromEntries(marks)));
  for (const [k, m] of marks) out = out.replace(m, vars[k] ?? "");
  return out;
};

function summaryHtml(lang: Lang, s: IndexSummary, thumb: string): string {
  const c = BLOCKS_COPY[lang].mwIndex.seo;
  const roads = (rs: readonly string[]): string => [...rs.slice(0, SUMMARY_ROADS_MAX).map((r) => shield(lang, r)), ...(rs.length > SUMMARY_ROADS_MAX ? [`<span class="motorway-index__n">+${String(rs.length - SUMMARY_ROADS_MAX)}</span>`] : [])].join(" ");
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

/** The reads the index stands on: the motorways (null: no answer in time) and the live map (null: none drawn). */
export type IndexReads = { readonly list: BlockRead | null; readonly map: Awaited<ReturnType<typeof readLiveMap>> };

/** A matched junction as the digest named it (`junctionHtml`): "AK Köln-Nord" on the German page, the kind in words elsewhere, linked to its exit page. */
function hitHtml(lang: Lang, road: string, h: IndexHit): string {
  const href = esc(motorwayExitPath(lang, road, exitSlug({ no: h.number, name: h.name })));
  const name = `<span translate="no">${esc(h.name)}</span>`;
  const type = h.kind === "interchange" ? "AK" : h.kind === "triangle" ? "AD" : "AS";
  const text = showsOriginal(lang) ? `<span translate="no">${esc(`${type} ${h.name}`)}</span>` : esc(tt(lang, type === "AS" ? "where.exit" : "where.interchange", { n: "\u0000" })).replace("\u0000", () => name);
  return `<a href="${href}">${text}</a>`;
}

/** The index from its reads; null for an answer of another shape. A text search lists the rows the API matched (`q`) with their junctions. */
export function renderMotorwayIndexFromApi(lang: Lang, x: IndexReads, query: IndexQuery, now: Date = new Date()): string | null {
  const text = isTextSearch(query.q);
  const c = BLOCKS_COPY[lang].mwIndex;
  const rows = x.list === null ? [] : indexRowsOf(x.list.data);
  if (rows === null) return null;
  // the owner rule: the Stand is the Autobahn GmbH tick (the freshest delivering source), not the oldest feed's check
  const s = x.list === null ? null : standOf(x.list.meta, MOTORWAY_STAND_FAMILY);
  const state = x.list === null || s === null ? "error" : x.list.stale || s.stale ? "stale" : "ok";
  const sign = x.list === null ? "" : ` ${freshHtml(lang, x.list, now, MOTORWAY_STAND_FAMILY)}`;
  const at = x.list === null ? now : atOf(x.list);
  const stand =
    state === "error"
      ? `<p class="motorway__error">${esc(c.page.liveError)}${sign}</p>`
      : state === "stale"
        ? `<p class="motorway__stale">${esc(fill(c.page.stale, { t: berlinWhen(lang, new Date(s?.at ?? at.toISOString()), at) }))}${sign}</p>`
        : `<p class="motorway__stand">${sign.trim()}</p>`;
  const hits = query.q === "" ? null : text ? rows.map((r) => r.road) : searchByNumber(rows.map((r) => r.road), query.q);
  const allowed = hits === null ? null : new Set(hits);
  const kept = allowed === null ? [...rows] : rows.filter((r) => allowed.has(r.road));
  const ordered = query.sort === "worst" ? kept.sort(worstFirst) : hits !== null ? hits.flatMap((h) => kept.filter((r) => r.road === h)) : kept;
  const all = `<a href="${esc(pathFor("motorways", lang))}">${esc(c.extras.showAll)}</a>`;
  const found =
    hits === null
      ? ""
      : hits.length === 0
        ? `<p class="motorway__none" role="status">${esc(fill(text ? c.noMatch : c.extras.noMatch, { q: query.q }))} ${all}</p>`
        : `<p class="motorway__note" role="status">${esc(pluralWith(lang, c.extras.found, hits.length, { n: hits.length, q: query.q }))} · ${all}</p>`;
  // #996: a town or junction found — which motorways, and where: each junction a link to that motorway's exit page
  const towns = !text || ordered.length === 0 ? "" : `<h2 class="motorway__h2">${esc(fill(c.townHits, { q: query.q }))}</h2><ul class="motorway-index__towns">${hits === null ? "" : hits.flatMap((road) => {
    const hs = rows.find((r) => r.road === road)?.hits ?? [];
    return hs.length === 0 ? [] : [`<li>${shield(lang, road)} ${fillHtml(c.atJunctions, { junctions: hs.map((h) => hitHtml(lang, road, h)).join(", ") })}</li>`];
  }).join("")}</ul>`;
  const lis = ordered.map((r) => {
    const counts = r.counts === null ? "" : r.counts.closures + r.counts.jams + r.counts.warnings + r.counts.roadworks === 0 ? ` <span class="motorway-index__n">${esc(c.page.nothing)}</span>` : ` <span class="motorway-index__n">${esc(countsText(lang, r.counts))}</span>`;
    const joins = r.meets.length === 0 ? "" : ` <span class="motorway-index__joins">${fillHtml(c.connects, { roads: r.meets.map((o) => shield(lang, o)).join(" ") })}</span>`;
    return `<li>${shield(lang, r.road)}${r.lamp === null ? "" : ` ${lampHtml(lang, r.lamp)}`}${counts}${joins}</li>`;
  });
  const summary = hits === null && state === "ok" ? summaryOf(rows) : null;
  const description = indexDescriptionOf(lang, summary);
  const map = hits === null && x.map !== null ? liveMapHtml(lang, x.map, { id: LIVE_MAP_INDEX_ID, frame: null, title: BLOCKS_COPY[lang].lmap.mapTitle, heading: true, order: ordered.map((r) => r.road) }) : "";
  const thumb = map === "" ? "" : `<a class="motorway__thumb" href="#mw-ov-h" aria-label="${esc(c.extras.mapHead)}"><svg viewBox="0 0 ${String(VG2500.width)} ${String(VG2500.height)}" aria-hidden="true" focusable="false"><use href="#mw-ov-g"/></svg></a>`;
  const foot = x.list === null ? "" : `<footer class="motorway__foot">${sourcesFoot(lang, creditsOf(contextOf(lang, x.list)))}</footer>`;
  return (
    `<section class="motorways" id="motorway-index" aria-label="${esc(c.label)}"${description === null ? "" : ` data-description="${esc(description)}"`}>` +
    stand +
    (summary === null ? "" : summaryHtml(lang, summary, thumb)) +
    formHtml(lang, query) +
    found +
    towns +
    map +
    (lis.length === 0 ? "" : `<ul class="motorway-index">${lis.join("")}</ul>`) +
    (query.sort === "worst" && state === "ok" ? `<p class="motorway__note">${esc(c.extras.worstNote)}</p>` : "") +
    (state !== "ok" ? "" : `<p class="motorway__note">${esc(c.page.countsNote)}</p>`) +
    foot +
    `</section>`
  );
}

/** Reads and writes the index (a text search asks `listMotorways` with `q`); null for no answer. */
export async function fetchMotorwayIndexFromApi(lang: Lang, cache: ApiCache, query: IndexQuery, o: { readonly timeoutMs?: number } = {}): Promise<string | null> {
  const [list, map] = await Promise.all([readBlock(cache, lang, "/v1/motorways", isTextSearch(query.q) ? { q: query.q } : undefined, { ...o, first: true }), query.q === "" ? readLiveMap(cache, lang, o) : Promise.resolve(null)]);
  if (list === null) return null;
  return renderMotorwayIndexFromApi(lang, { list, map }, query);
}
