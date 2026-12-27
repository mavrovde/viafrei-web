/**
 * One Bundes- or Landesstraße's page (#1027) from viafrei-api's `listRoadSituations` (proposed, `GET
 * /v1/roads/{road}/situations`), written in the main app's road page fragment contract (`renderRoadPage` in its digest),
 * so `roadHeadOf` and `RoadPage.astro` render it unchanged: the root carries the head (`data-title`,
 * `data-description`, `data-robots`, `data-road`, `data-lastmod`, `data-place`, `data-place-path`), then the first
 * block (the lamp, the counted sentence with its Stand, the items in force, a jump chip per section), the lead, the
 * summary, the groups (in force, announced, ended in the last seven days), the places along the road and the sources.
 *
 * The page's model is the main app's (`roadPageOf`): one publication read by two feeds is ONE item, credited to both,
 * the reading nearer to now kept; an item in force on a feed read within its cadence is "now", an ended one within
 * `ROAD_PAGE_RECENT_DAYS` "ended", an open one on a fresh feed "soon", anything else not shown. Each item says WHAT,
 * WHEN, WHERE (its Gemeinde's place page, or the map at its point, or that the publisher gave none) and WHO (its feed's
 * line, verbatim). The publisher's own words are printed on the German page only (#449).
 */
import { pagedRows } from "../lib/card-rows.js";
import { esc, jumpLinks, landNameOf, PAGE_HEAD_COPY, raw, statusLine, topItems, type JumpLink, type StatusLamp, type TopItem } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import type { Attribution } from "../shared/answer-meta.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import { ROAD_LAND_SLUGS, roadAddress, roadPath } from "../site/roads.js";
import { roadHeadOf, type RoadPageAnswer } from "../lib/road-page.js";
import { berlinWhen, contextOf, lacksSources, type BlockRead } from "./common.js";
import { creditsOf } from "../shared/credit-lines.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { roadHead, type HeadPair } from "./heads.js";
import { mapLink } from "./map-app.js";
import { apiLangOf } from "../api/client.js";
import { metaOf } from "../shared/answer-meta.js";
import { liveMapHtml, type LiveMapReads } from "../features/live-map/figure.js";
import { liveFrameOf } from "../features/live-map/frame.js";
import { readLiveMapWithin } from "../features/live-map/read.js";
import { LIVE_MAP_READ_MS, ROAD_LIVE_MAP_ID } from "../features/live-map/rules.js";
import { showsOriginal } from "../i18n/original.js";
import { isObj, num, str } from "../shared/json.js";
import { nameHtml } from "../shared/html.js";

const ROAD_SITUATIONS_PATH = "/v1/roads/{road}/situations" as const;
/** Rows a road page reads, newest first (the main app's page bound). */
export const ROAD_SITUATIONS_READ = SETTINGS.roadSituationsRead;
/** How long an ended item stays on the page (the main app's `ROAD_PAGE_RECENT_DAYS`). */
const ROAD_PAGE_RECENT_DAYS = 7;

type RoadKind = "closure" | "accident" | "jam" | "roadworks" | "restriction" | "warning" | "other";
const KINDS: ReadonlySet<string> = new Set<RoadKind>(["closure", "accident", "jam", "roadworks", "restriction", "warning", "other"]);
type RoadGroup = "now" | "soon" | "ended";
const RANK: Readonly<Record<RoadGroup, number>> = { now: 0, soon: 1, ended: 2 };

type RoadPlace = { readonly ags: string; readonly name: string; readonly slug: string | null };
type RoadItem = {
  readonly id: string;
  readonly group: RoadGroup;
  readonly kind: RoadKind;
  readonly closes: boolean;
  readonly since: Date | null;
  readonly until: Date | null;
  readonly endedAt: Date | null;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly place: RoadPlace | null;
  readonly placeText: string | null;
  readonly detailText: string | null;
  readonly detourVia: string | null;
  readonly families: readonly string[];
  readonly firstSeen: Date;
};
type RoadPageModel = {
  /** The road's label (`B 51`) and its Land's key (null for a Bundesstraße). */
  readonly road: string;
  readonly land: string | null;
  readonly at: Date;
  readonly items: readonly RoadItem[];
  readonly more: boolean;
  readonly indexable: boolean;
  readonly lastmod: Date | null;
  readonly mainPlace: RoadPlace | null;
  readonly places: readonly (RoadPlace & { readonly n: number })[];
  readonly counts: { readonly closures: number; readonly works: number; readonly other: number };
};

const date = (v: unknown): Date | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t);
};

/** The API's road and Land of a page id: `b51` → B51, `nw/l249` → L249 in Land 05. */
export function roadQueryOf(id: string): { readonly road: string; readonly state: string | null } | null {
  const [a, b] = id.split("/");
  const up = (r: string): string => `${r.slice(0, 1).toUpperCase()}${r.slice(1)}`;
  if (b === undefined) return a === undefined ? null : { road: up(a), state: null };
  const i = (ROAD_LAND_SLUGS as readonly string[]).indexOf(a ?? "");
  if (i < 0) return null;
  return { road: up(b), state: String(i + 1).padStart(2, "0") };
}

/**
 * The road's key of an answer, written as the site writes it: the class letter upper case, a letter suffix lower case
 * (`B33a`, `L201b`, `B96n`). The API answers the key upper-cased (`B33A`, its `RoadPageOf`), so the suffix is read
 * case-insensitively; a page that refused the API's spelling answered every suffixed road unavailable (a crawler's 503).
 */
export function roadKeyOf(v: unknown): string | null {
  const m = typeof v === "string" ? /^([BLS])([1-9]\d{0,3})([A-Z]?)$/iu.exec(v.trim()) : null;
  return m === null ? null : `${(m[1] ?? "").toUpperCase()}${m[2] ?? ""}${(m[3] ?? "").toLowerCase()}`;
}

/** The road's label as a reader writes it (`B 51`, `L 249`, `B 96n`). */
const labelOf = (road: string): string => road.replace(/^([BLS])/u, "$1 ");

/**
 * Which group a row belongs to, or null when the page does not show it: the API's `group` (now, soon, ended: the main
 * app's `groupOf`, applied by `listRoadSituations`), an ended row only within the page's last seven days.
 */
export function groupOf(r: { readonly group: unknown; readonly endedAt: Date | null }, at: Date): RoadGroup | null {
  if (r.group === "now" || r.group === "soon") return r.group;
  if (r.group !== "ended" || r.endedAt === null) return null;
  return r.endedAt.getTime() >= at.getTime() - ROAD_PAGE_RECENT_DAYS * 86_400_000 ? "ended" : null;
}

/** A short stable anchor id from the publication id (FNV-1a, 10 hex): the same item keeps its anchor across reads. */
function anchorOf(publicationId: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < publicationId.length; i += 1) {
    const c = publicationId.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return `r-${(h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).slice(0, 10)}`;
}

function placeOf(v: unknown): RoadPlace | null {
  if (!isObj(v)) return null;
  const ags = str(v["ags"]);
  const name = str(v["name"]);
  const slug = str(v["slug"]);
  return ags === null || name === null ? null : { ags, name, slug: slug !== null && isPlaceSlug(slug) ? slug : null };
}

/** The page's model from one `listRoadSituations` answer; null when its frame does not hold. */
export function roadPageModel(read: BlockRead, at: Date): RoadPageModel | null {
  const d = read.data;
  if (!isObj(d) || !Array.isArray(d["items"])) return null;
  const road = roadKeyOf(d["road"]);
  if (road === null) return null;
  const known = new Set(read.meta.attribution.map((a) => a.family));
  const byPub = new Map<string, RoadItem>();
  for (const r of d["items"]) {
    if (!isObj(r)) return null;
    const pub = str(r["publicationId"]);
    const family = str(r["sourceFamily"]);
    const firstSeen = date(r["firstSeen"]);
    if (pub === null || family === null || firstSeen === null) return null;
    // a row whose line the answer does not carry is never shown: nothing on the page goes uncredited
    if (!known.has(family)) continue;
    const endedAt = date(r["endedAt"]);
    const group = groupOf({ group: r["group"], endedAt }, at);
    if (group === null) continue;
    const k = str(r["kind"]);
    const kind: RoadKind = k !== null && KINDS.has(k) ? (k as RoadKind) : "other";
    const item: RoadItem = {
      id: anchorOf(pub),
      group,
      kind,
      closes: r["closes"] === true || kind === "closure",
      since: date(r["start"]),
      until: date(r["end"]),
      endedAt,
      lat: num(r["lat"]),
      lon: num(r["lon"]),
      place: placeOf(r["gemeinde"]),
      placeText: str(r["place"]),
      detailText: str(r["detail"]),
      detourVia: str(r["detourVia"]),
      families: [family],
      firstSeen,
    };
    const held = byPub.get(pub);
    if (held === undefined) byPub.set(pub, item);
    else {
      // the same publication from two feeds: the nearer-to-now reading wins, both are credited
      const keep = RANK[item.group] < RANK[held.group] ? item : held;
      byPub.set(pub, { ...keep, families: [...new Set([...held.families, ...item.families])] });
    }
  }
  const items = [...byPub.values()].sort((a, b) => RANK[a.group] - RANK[b.group] || (b.since?.getTime() ?? 0) - (a.since?.getTime() ?? 0) || a.id.localeCompare(b.id));
  const now = items.filter((i) => i.group === "now");
  const tally = (xs: readonly RoadItem[]): (RoadPlace & { n: number })[] => {
    const m = new Map<string, RoadPlace & { n: number }>();
    for (const i of xs) if (i.place !== null) m.set(i.place.ags, { ...i.place, n: (m.get(i.place.ags)?.n ?? 0) + 1 });
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "de"));
  };
  const places = tally(items);
  const main = tally(now)[0] ?? places[0] ?? null;
  const closures = now.filter((i) => i.closes).length;
  const works = now.filter((i) => !i.closes && i.kind === "roadworks").length;
  const stamps = items.flatMap((i) => [i.firstSeen.getTime(), ...(i.endedAt === null ? [] : [i.endedAt.getTime()])]).filter((t) => t <= at.getTime());
  const floor = at.getTime() - ROAD_PAGE_RECENT_DAYS * 86_400_000;
  const state = str(d["state"]);
  return {
    road: labelOf(road),
    land: state !== null && /^(0[1-9]|1[0-6])$/u.test(state) ? state : null,
    at,
    items,
    more: d["more"] === true,
    indexable: items.some((i) => i.group === "now" || (i.endedAt !== null && i.endedAt.getTime() >= floor)),
    lastmod: stamps.length === 0 ? null : new Date(Math.max(...stamps)),
    mainPlace: main === null ? null : { ags: main.ags, name: main.name, slug: main.slug },
    places,
    counts: { closures, works, other: now.length - closures - works },
  };
}

const hole = (text: string, html: string): string => esc(text).replace("\u0000", () => html);
const placeLink = (lang: Lang, p: RoadPlace): string => (p.slug === null ? nameHtml(p.name) : `<a href="${esc(placePath(lang, p.slug))}" translate="no">${esc(p.name)}</a>`);

/** The sixteen Länder's ISO codes by key, for a Land's road's title. */
const isoOf = (land: string): string => (ROAD_LAND_SLUGS[Number(land) - 1] ?? "").toUpperCase();

/**
 * The search head (seo-heads-spec 2026-12-22, owner 09:58: stable): "L 380 Baden-Württemberg: Sperrung, Baustelle
 * aktuell – ViaFrei" — the road and its Land, never the main place of the current situations; a Bundesstraße the road
 * alone (`roadHead`).
 */
export function roadPageHead(lang: Lang, m: Pick<RoadPageModel, "road" | "land">): HeadPair {
  return roadHead(lang, m.road, m.land === null ? null : landNameOf(lang, m.land), m.land === null ? null : isoOf(m.land) || null);
}

/** The counts of what is in force, "word: number" each; empty when nothing is. */
function roadPageCounts(lang: Lang, counts: RoadPageModel["counts"]): string {
  const c = BLOCKS_COPY[lang].road;
  return [
    ...(counts.closures > 0 ? [fill(c.closures, { n: counts.closures })] : []),
    ...(counts.works > 0 ? [fill(c.works, { n: counts.works })] : []),
    ...(counts.other > 0 ? [fill(c.more, { n: counts.other })] : []),
  ].join(", ");
}

/** #1182: the road's lamp — a closure in force is red, anything else in force amber, nothing in force green. */
function roadLampOf(m: Pick<RoadPageModel, "items">): StatusLamp {
  const now = m.items.filter((i) => i.group === "now");
  return now.some((i) => i.closes) ? "red" : now.length > 0 ? "amber" : "green";
}

function whenHtml(lang: Lang, i: RoadItem, now: Date): string {
  const c = BLOCKS_COPY[lang].road;
  if (i.group === "ended" && i.endedAt !== null) return esc(fill(c.endedAt, { t: berlinWhen(lang, i.endedAt, now) }));
  return esc(
    [...(i.since !== null ? [fill(c.since, { t: berlinWhen(lang, i.since, now) })] : []), ...(i.until !== null ? [fill(c.until, { t: berlinWhen(lang, i.until, now) })] : [])].join(" · "),
  );
}

function itemHtml(lang: Lang, i: RoadItem, now: Date, credit: (families: readonly string[]) => string): string {
  const c = BLOCKS_COPY[lang].road;
  const kinds = BLOCKS_COPY[lang].place.roads.kind;
  const what = i.closes && i.kind !== "closure" ? `${esc(kinds[i.kind])} · ${esc(kinds.closure)}` : esc(kinds[i.kind]);
  const when = whenHtml(lang, i, now);
  const map = mapLink(lang, i.lat, i.lon);
  const where = i.place !== null ? `${hole(fill(c.near, { place: "\u0000" }), placeLink(lang, i.place))}${map === "" ? "" : ` · ${map}`}` : map !== "" ? map : esc(c.noPoint);
  const words = [i.placeText, i.detailText].filter((x): x is string => x !== null);
  const text = words.length === 0 ? "" : showsOriginal(lang) ? `<p class="roadpage__text" lang="de">${esc(words.join(" – "))}</p>` : c.germanOnly === "" ? "" : `<p class="roadpage__note">${esc(c.germanOnly)}</p>`;
  const detour = i.detourVia === null ? "" : `<p class="roadpage__detour">${hole(fill(c.detour, { via: "\u0000" }), nameHtml(i.detourVia))}</p>`;
  return (
    `<li class="roadpage__item roadpage__item--${i.group}" id="${i.id}">` +
    `<p class="roadpage__what"><strong>${what}</strong>${when === "" ? "" : ` · <span class="roadpage__when">${when}</span>`}</p>` +
    `<p class="roadpage__where">${where}</p>` +
    text +
    detour +
    `<footer class="roadpage__src">${credit(i.families)}</footer>` +
    `</li>`
  );
}

/** #1182: the page opens like a motorway page — the lamp, the counted sentence with its Stand, the items in force and the jump chips. */
function roadFirstHtml(lang: Lang, m: RoadPageModel, gap: boolean): string {
  const c = BLOCKS_COPY[lang].road;
  const h = PAGE_HEAD_COPY[lang];
  const lamp = roadLampOf(m);
  const counts = roadPageCounts(lang, m.counts);
  const sentence = counts === "" && gap ? esc(BLOCKS_COPY[lang].gap.note) : counts === "" ? hole(fill(c.none, { road: "\u0000" }), nameHtml(m.road)) : `${nameHtml(m.road)}: ${esc(counts)}`;
  const stand = raw(esc(fill(c.stand, { t: berlinWhen(lang, m.at, m.at) })));
  const items: TopItem[] = m.items
    .filter((i) => i.group === "now")
    .map((i): TopItem => ({
      severity: i.closes ? "closure" : i.kind === "roadworks" ? "roadworks" : "disruption",
      what: raw(esc(i.closes ? h.what.closure : i.kind === "roadworks" ? h.what.roadworks : h.what.disruption)),
      where: raw(i.place !== null ? placeLink(lang, i.place) : `<a href="#${i.id}">${esc(m.road)}</a>`),
      when: i.until === null ? null : raw(esc(fill(h.until, { t: berlinWhen(lang, i.until, m.at) }))),
    }));
  const n = (g: RoadGroup): number => m.items.filter((i) => i.group === g).length;
  const jumps: JumpLink[] = [
    { target: "road-now", label: raw(esc(c.now)), count: n("now") },
    { target: "road-soon", label: raw(esc(c.soon)), count: n("soon") },
    { target: "road-ended", label: raw(esc(c.ended)), count: n("ended") },
    { target: "road-places", label: raw(esc(fill(c.places, { road: m.road }))), count: m.places.length },
  ];
  return (
    PAGE_FIRST_OPEN +
    String(statusLine({ lamp, lampWord: raw(esc(h.lamp[lamp])), sentence: raw(sentence), stand, id: "road-status" })) +
    String(topItems(items, raw(esc(h.top)))) +
    String(jumpLinks(jumps, raw(esc(h.jumps)))) +
    PAGE_FIRST_CLOSE
  );
}

/** The first block's frame, which the layout lifts under the H1 (`liftPlaceFirst`). */
const PAGE_FIRST_OPEN = '<div class="pagefirst" id="page-first">';
const PAGE_FIRST_CLOSE = "</div><!--/page-first-->";

const day = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * #1183 part 5: the live map cropped to the road's items (`liveFrameOf` their points): the motorways around it by their
 * state now, with the toggles, the slider and the layers (the main app's `roadMapHtml`). "" with no item placed, no
 * live map read or no motorway in the frame — no map and no heading.
 */
export function roadMapHtml(lang: Lang, m: Pick<RoadPageModel, "road" | "items">, live: LiveMapReads | null): string {
  if (live === null) return "";
  const frame = liveFrameOf(m.items.flatMap((i) => (i.lat === null || i.lon === null ? [] : [{ lat: i.lat, lon: i.lon }])));
  if (frame === null) return "";
  const title = `${m.road}: ${BLOCKS_COPY[lang].lmap.mapTitle}`;
  const fig = liveMapHtml(lang, live, { id: ROAD_LIVE_MAP_ID, frame, title, heading: false });
  return fig === "" ? "" : `<h2 class="roadpage__group" id="road-map">${esc(PAGE_HEAD_COPY[lang].map)}</h2>${fig}`;
}

/** The page's fragment, its head on the root (the main app's `renderRoadPage` contract). */
export function renderRoadPage(lang: Lang, read: BlockRead, m: RoadPageModel, live: LiveMapReads | null = null): string {
  const c = BLOCKS_COPY[lang].road;
  const land = m.land === null ? null : landNameOf(lang, m.land);
  const now = m.at;
  const ctx = contextOf(lang, read);
  const lines = new Map<string, Attribution>(read.meta.attribution.map((a) => [a.family, a]));
  const credit = (families: readonly string[]): string => creditsOf(ctx, families.flatMap((f) => lines.get(f) ?? []));
  const { title, description } = roadPageHead(lang, m);
  const robots = m.indexable ? "index, follow" : "noindex, follow";
  const lead = land === null ? hole(fill(c.lead, { road: "\u0000" }), nameHtml(m.road)) : esc(fill(c.leadLand, { road: "\u0000", land: "\u0001" })).replace("\u0000", () => nameHtml(m.road)).replace("\u0001", () => nameHtml(land));
  const counts = roadPageCounts(lang, m.counts);
  const stand = `<span class="roadpage__stand">${esc(fill(c.stand, { t: berlinWhen(lang, now, now) }))}</span>`;
  const gap = lacksSources(read);
  const missing = gap ? `<p class="roadpage__note">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : "";
  const summary = counts !== "" ? `<p class="roadpage__counts">${esc(counts)} · ${stand}</p>${missing}` : gap ? `${missing}<p>${stand}</p>` : `<p class="roadpage__none">${hole(fill(c.none, { road: "\u0000" }), nameHtml(m.road))} ${stand}</p>`;
  const groups = (["now", "soon", "ended"] as const)
    .map((g) => {
      const xs = m.items.filter((i) => i.group === g);
      return xs.length === 0 ? "" : `<h2 class="roadpage__group" id="road-${g}">${esc(c[g])}</h2>${pagedRows(lang, xs.map((i) => itemHtml(lang, i, now, credit)), '<ul class="roadpage__list">')}`;
    })
    .join("");
  const more = m.more ? `<p class="roadpage__more">${esc(fill(c.more, { n: "…" }))}</p>` : "";
  const places =
    m.places.length === 0
      ? ""
      : `<h2 class="roadpage__group" id="road-places">${hole(fill(c.places, { road: "\u0000" }), nameHtml(m.road))}</h2><ul class="roadpage__places">${m.places.map((p) => `<li>${placeLink(lang, p)}</li>`).join("")}</ul>`;
  // every line the shown items owe, and the gazetteer's (any other family the answer names) once a town is shown
  const shown = new Set(m.items.flatMap((i) => i.families));
  const owed = read.meta.attribution.filter((a) => shown.has(a.family) || (m.places.length > 0 && a.domain !== "roads"));
  const sources = owed.length === 0 ? "" : `<h2 class="roadpage__group">${esc(c.sources)}</h2><div class="roadpage__sources">${creditsOf(ctx, owed)}</div>`;
  const mainPath = m.mainPlace?.slug === null || m.mainPlace === null ? null : placePath(lang, m.mainPlace.slug);
  const head =
    ` data-title="${esc(title)}" data-description="${esc(description)}" data-robots="${robots}" data-road="${esc(m.road)}"` +
    (m.lastmod === null ? "" : ` data-lastmod="${day(m.lastmod)}"`) +
    (m.mainPlace === null || mainPath === null ? "" : ` data-place="${esc(m.mainPlace.name)}" data-place-path="${esc(mainPath)}"`);
  return `<section class="roadpage" id="roadpage"${head}>${roadFirstHtml(lang, m, lacksSources(read))}<p class="lead roadpage__intro">${lead}</p>${summary}${roadMapHtml(lang, m, live)}${groups}${more}${places}${sources}</section>`;
}

type RoadRead = { readonly kind: "ok"; readonly html: string } | { readonly kind: "missing"; /** by the API's own problem (`ApiCache`) */ readonly said?: true } | { readonly kind: "failed" };

/** One road's page by its canonical id: its 404 is no road (the 404 page), any other failure unavailable. */
export async function readRoadPage(cache: ApiCache, lang: Lang, id: string, o: { readonly timeoutMs?: number; readonly now?: () => Date } = {}): Promise<RoadRead> {
  const q = roadQueryOf(id);
  if (q === null) return { kind: "missing" };
  const params = { road: q.road, limit: ROAD_SITUATIONS_READ, ...(q.state === null ? {} : { state: q.state }) };
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  // the page's own read (`first`): it starts before every card read when calls queue, as a station's, a place's or a
  // motorway's own does; in the card lane it waited behind other pages' cards and failed at its deadline (a 503)
  const answerP = cache.get<unknown>(ROAD_SITUATIONS_PATH, params, { apiLang: apiLangOf(lang), first: true, ...t });
  // the live map's two reads, the index's, the Land's and the home's (kept and shared): asked after the road's own and
  // beside it, dropped past the map's budget, never waited for by a page whose road read failed
  const liveP = readLiveMapWithin(cache, lang, LIVE_MAP_READ_MS, t);
  const answer = await answerP;
  // the API's 404 is no such road (the 404 page); a road no reading names is a 200 with an empty list, its page
  if (answer.state === "not-found") return { kind: "missing", ...(answer.said === true ? { said: true } : {}) };
  if (answer.state !== "fresh" && answer.state !== "stale") return { kind: "failed" };
  const meta = metaOf(answer.envelope.meta);
  if (meta === null) return { kind: "failed" };
  const read: BlockRead = { data: answer.envelope.data, meta, heldMs: answer.ageMs, stale: answer.state === "stale" };
  const m = roadPageModel(read, o.now?.() ?? new Date(Date.parse(meta.generatedAt) + answer.ageMs));
  return m === null ? { kind: "failed" } : { kind: "ok", html: renderRoadPage(lang, read, m, await liveP) };
}

/**
 * `raw`: the address after `road/` (`b51`, `nw/l249`, or another spelling of one): the canonical id → the page, another
 * spelling → 301, anything else or a road the API does not know → the 404 page, the API not answering → 503.
 */
export async function resolveRoadPageFromApi(lang: Lang, raw: string, cache: ApiCache, o: { readonly timeoutMs?: number; readonly now?: () => Date } = {}): Promise<RoadPageAnswer> {
  const a = roadAddress(raw);
  if (a.kind === "none") return { kind: "missing" };
  if (a.kind === "respell") return { kind: "redirect", to: roadPath(lang, a.id) };
  const r = await readRoadPage(cache, lang, a.id, o);
  if (r.kind === "missing") return { kind: "missing", ...(r.said === true ? { gonePath: roadPath(lang, a.id) } : {}) };
  if (r.kind === "failed") return { kind: "unavailable" };
  return { kind: "page", id: a.id, path: roadPath(lang, a.id), head: roadHeadOf(r.html, lang) };
}
