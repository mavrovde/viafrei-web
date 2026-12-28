/**
 * One Bundes- or Landesstraße's page (#1027) from viafrei-api's `listRoadSituations` (`GET
 * /v1/roads/{road}/situations`) and what lies on it whatever is reported (`getRoadFacts`, `road-facts.ts`), written in
 * the main app's road page fragment contract (`renderRoadPage` in its digest), so `roadHeadOf` and
 * `RoadPage.astro` render it unchanged: the root carries the head (`data-title`,
 * `data-description`, `data-robots`, `data-road`, `data-lastmod`, `data-place`, `data-place-path`), then the first
 * block (the lamp, the counted sentence with its Stand, the items in force, a jump chip per section), the lead, the
 * summary, the groups (in force, announced, ended in the last seven days), the places along the road, its lasting facts
 * and the sources. Facts not read now leave their parts out: the page still answers.
 *
 * The page's model is the main app's (`roadPageOf`): one publication read by two feeds is ONE item, credited to both,
 * the reading nearer to now kept; an item in force on a feed read within its cadence is "now", an ended one within
 * `ROAD_PAGE_RECENT_DAYS` "ended", an open one on a fresh feed "soon", anything else not shown. Each item says WHAT,
 * WHEN, WHERE (its Gemeinde's place page, or the map at its point, or that the publisher gave none) and WHO (its feed's
 * line, verbatim). The publisher's own words are printed on the German page only (#449).
 */
import { pagedRows } from "../lib/card-rows.js";
import { esc, jumpLinks, LAND_KEYS, landNameOf, PAGE_HEAD_COPY, raw, statusLine, topItems, type JumpLink, type StatusLamp, type TopItem } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { currentAgentClass } from "../lib/agent-class.js";
import { noteApiProblem, ROAD_FACTS_UNREAD } from "../lib/api-problems.js";
import { withDeadline } from "../lib/fill.js";
import { roadIsLasting } from "../lib/road-list.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { placePath } from "../site/places.js";
import { ROAD_LAND_SLUGS, roadAddress, roadPath } from "../site/roads.js";
import { roadHeadOf, type RoadPageAnswer } from "../lib/road-page.js";
import { berlinWhen, blockReadOf, contextOf, instant, lacksSources, type BlockRead } from "./common.js";
import { creditsOf, creditsOfSeveral } from "../shared/credit-lines.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { roadHead, type HeadPair } from "./heads.js";
import { mapLink } from "./map-app.js";
import { roadFactsOf, roadFactsParts, roadFactsStandHtml, type RoadFacts } from "./road-facts.js";
import { roadFuelSlot } from "./road-fuel.js";
import { roadPlaceLink, roadPlaceOf, roadTowns, roadTownsHtml, type RoadPlace } from "./road-places.js";
import { roadQueryOf } from "./road-query.js";
import { apiLangOf } from "../api/client.js";
import { metaOf } from "../shared/answer-meta.js";
import { liveMapHtml, type LiveMapReads } from "../features/live-map/figure.js";
import { liveFrameOf } from "../features/live-map/frame.js";
import { readLiveMapWithin } from "../features/live-map/read.js";
import { LIVE_MAP_READ_MS, ROAD_LIVE_MAP_ID } from "../features/live-map/rules.js";
import { showsOriginal } from "../i18n/original.js";
import { isObj, num, str } from "../shared/json.js";
import { fillHtml, nameHtml } from "../shared/html.js";

const ROAD_SITUATIONS_PATH = "/v1/roads/{road}/situations" as const;
const ROAD_FACTS_PATH = "/v1/roads/{road}/facts" as const;
/** How long a person's page waits for what stands beside its reports (`WEB_ROAD_FACTS_READ_MS`). */
export const ROAD_FACTS_READ_MS = SETTINGS.roadFactsReadMs;
/** Rows a road page reads, newest first (the main app's page bound). */
export const ROAD_SITUATIONS_READ = SETTINGS.roadSituationsRead;
/** How long an ended item stays on the page (the main app's `ROAD_PAGE_RECENT_DAYS`). */
const ROAD_PAGE_RECENT_DAYS = 7;

type RoadKind = "closure" | "accident" | "jam" | "roadworks" | "restriction" | "warning" | "other";
const KINDS: ReadonlySet<string> = new Set<RoadKind>(["closure", "accident", "jam", "roadworks", "restriction", "warning", "other"]);
type RoadGroup = "now" | "soon" | "ended";
const RANK: Readonly<Record<RoadGroup, number>> = { now: 0, soon: 1, ended: 2 };

type RoadItem = {
  readonly id: string;
  readonly group: RoadGroup;
  readonly kind: RoadKind;
  readonly closes: boolean;
  readonly since: Date | null;
  readonly until: Date | null;
  /** When it ended, of an ended one alone. */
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
  readonly lastmod: Date | null;
  readonly mainPlace: RoadPlace | null;
  readonly places: readonly (RoadPlace & { readonly n: number })[];
  readonly counts: { readonly closures: number; readonly works: number; readonly other: number };
};

/**
 * The road's key of an answer, written as the site writes it: the class letter upper case, a letter suffix lower case
 * (`B33a`, `L201b`, `B96n`). The API answers the key upper-cased (`B33A`, its `RoadPageOf`), so the suffix is read
 * case-insensitively; a page that refused the API's spelling answered every suffixed road unavailable (a crawler's 503).
 */
export function roadKeyOf(v: unknown): string | null {
  const key = str(v);
  return key !== null && ROAD_KEY.test(key) ? `${key.slice(0, 1).toUpperCase()}${key.slice(1).toLowerCase()}` : null;
}
const ROAD_KEY = /^[BLS][1-9]\d{0,3}[A-Z]?$/iu;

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

/** One row of the answer in its group: what it says of the event at `at`. */
function itemOf(r: Readonly<Record<string, unknown>>, own: Pick<RoadItem, "id" | "group" | "families" | "firstSeen">): RoadItem {
  const said = str(r["kind"]) ?? "";
  const kind: RoadKind = KINDS.has(said) ? (said as RoadKind) : "other";
  return {
    ...own,
    kind,
    closes: r["closes"] === true || kind === "closure",
    since: instant(r["start"]),
    until: instant(r["end"]),
    endedAt: own.group === "ended" ? instant(r["endedAt"]) : null,
    lat: num(r["lat"]),
    lon: num(r["lon"]),
    place: roadPlaceOf(r["gemeinde"]),
    placeText: str(r["place"]),
    detailText: str(r["detail"]),
    detourVia: str(r["detourVia"]),
  };
}

/** The answer's rows as the page's items, one per publication; null when a row does not say which, whose or since when it is known. */
function itemsOf(rows: readonly unknown[], known: ReadonlySet<string>, at: Date): readonly RoadItem[] | null {
  const byPub = new Map<string, RoadItem>();
  for (const r of rows) {
    if (!isObj(r)) return null;
    const pub = str(r["publicationId"]);
    const family = str(r["sourceFamily"]);
    const firstSeen = instant(r["firstSeen"]);
    if (pub === null || family === null || firstSeen === null) return null;
    const group = groupOf({ group: r["group"], endedAt: instant(r["endedAt"]) }, at);
    // a row whose line the answer does not carry is never shown: nothing on the page goes uncredited
    if (group === null || !known.has(family)) continue;
    const item = itemOf(r, { id: anchorOf(pub), group, families: [family], firstSeen });
    const held = byPub.get(pub) ?? item;
    // the same publication from two feeds: the nearer-to-now reading wins, both are credited
    const keep = RANK[item.group] < RANK[held.group] ? item : held;
    byPub.set(pub, { ...keep, families: [...new Set([...held.families, family])] });
  }
  return [...byPub.values()].sort((a, b) => RANK[a.group] - RANK[b.group] || (b.since?.getTime() ?? 0) - (a.since?.getTime() ?? 0) || a.id.localeCompare(b.id));
}

/** The towns the items lie in, the one with the most first. */
function placesOf(items: readonly RoadItem[]): readonly (RoadPlace & { readonly n: number })[] {
  const m = new Map<string, RoadPlace & { n: number }>();
  for (const { place } of items) if (place !== null) m.set(place.ags, { ...place, n: (m.get(place.ags)?.n ?? 0) + 1 });
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "de"));
}

/** The page's model from one `listRoadSituations` answer; null when its frame does not hold. */
export function roadPageModel(read: BlockRead, at: Date): RoadPageModel | null {
  const d = read.data;
  if (!isObj(d) || !Array.isArray(d["items"])) return null;
  const road = roadKeyOf(d["road"]);
  const items = itemsOf(d["items"], new Set(read.meta.attribution.map((a) => a.family)), at);
  if (road === null || items === null) return null;
  const now = items.filter((i) => i.group === "now");
  const places = placesOf(items);
  const main = placesOf(now)[0] ?? places[0] ?? null;
  const closures = now.filter((i) => i.closes).length;
  const works = now.filter((i) => !i.closes && i.kind === "roadworks").length;
  const stamps = items.flatMap((i) => [i.firstSeen, i.endedAt]).flatMap((t) => (t === null || t > at ? [] : [t.getTime()]));
  return {
    road: labelOf(road),
    land: LAND_KEYS.find((k) => k === d["state"]) ?? null,
    at,
    items,
    more: d["more"] === true,
    lastmod: stamps.length === 0 ? null : new Date(Math.max(...stamps)),
    mainPlace: main === null ? null : { ags: main.ags, name: main.name, slug: main.slug },
    places,
    counts: { closures, works, other: now.length - closures - works },
  };
}

/** The sixteen Länder's ISO codes by key, for a Land's road's title. */
const LAND_ISO: ReadonlyMap<string | null, string> = new Map(LAND_KEYS.map((key, i) => [key, String(ROAD_LAND_SLUGS[i]).toUpperCase()]));

/**
 * The search head (seo-heads-spec 2026-12-22, owner 09:58: stable): "L 380 Baden-Württemberg: Sperrung, Baustelle
 * aktuell – ViaFrei" — the road and its Land, never the main place of the current situations; a Bundesstraße the road
 * alone (`roadHead`).
 */
export function roadPageHead(lang: Lang, m: Pick<RoadPageModel, "road" | "land">): HeadPair {
  return roadHead(lang, m.road, landNameOf(lang, m.land), LAND_ISO.get(m.land) ?? null);
}

/** The counts of what is in force, "word: number" each; empty when nothing is. */
function roadPageCounts(lang: Lang, counts: RoadPageModel["counts"]): string {
  const c = BLOCKS_COPY[lang].road;
  const all: readonly (readonly [string, number])[] = [
    [c.closures, counts.closures],
    [c.works, counts.works],
    [c.more, counts.other],
  ];
  return all.flatMap(([form, n]) => (n > 0 ? [fill(form, { n })] : [])).join(", ");
}

/** #1182: the road's lamp — a closure in force is red, anything else in force amber, nothing in force green. */
function roadLampOf(counts: RoadPageModel["counts"]): StatusLamp {
  if (counts.closures > 0) return "red";
  return counts.works + counts.other > 0 ? "amber" : "green";
}

/** Since and until when it stands, as far as the publisher said; of an ended one when it ended. */
function whenHtml(lang: Lang, i: RoadItem, now: Date): string {
  const c = BLOCKS_COPY[lang].road;
  const at = (form: string, t: Date | null): readonly string[] => (t === null ? [] : [fill(form, { t: berlinWhen(lang, t, now) })]);
  return esc((i.group === "ended" ? at(c.endedAt, i.endedAt) : [...at(c.since, i.since), ...at(c.until, i.until)]).join(" · "));
}

/** Where it is: its town, its point on the map, or that the publisher gave neither. */
function whereHtml(lang: Lang, i: RoadItem): string {
  const c = BLOCKS_COPY[lang].road;
  const town = i.place === null ? "" : fillHtml(c.near, { place: roadPlaceLink(lang, i.place) });
  const said = [town, mapLink(lang, i.lat, i.lon)].filter((x) => x !== "");
  return said.length === 0 ? esc(c.noPoint) : said.join(" · ");
}

/** The publisher's own words on the German page, elsewhere that they are to be read there. */
function wordsHtml(lang: Lang, i: RoadItem): string {
  const words = [i.placeText, i.detailText].filter((x) => x !== null);
  if (words.length === 0) return "";
  return showsOriginal(lang) ? `<p class="roadpage__text" lang="de">${esc(words.join(" – "))}</p>` : `<p class="roadpage__note">${esc(BLOCKS_COPY[lang].road.germanOnly)}</p>`;
}

function itemHtml(lang: Lang, i: RoadItem, now: Date, sources: string): string {
  const kinds = BLOCKS_COPY[lang].place.roads.kind;
  const what = [...new Set([kinds[i.kind], ...(i.closes ? [kinds.closure] : [])])].map((k) => esc(k)).join(" · ");
  const when = whenHtml(lang, i, now);
  const whenPart = when === "" ? "" : ` · <span class="roadpage__when">${when}</span>`;
  const detour = i.detourVia === null ? "" : `<p class="roadpage__detour">${fillHtml(BLOCKS_COPY[lang].road.detour, { via: nameHtml(i.detourVia) })}</p>`;
  return (
    `<li class="roadpage__item roadpage__item--${i.group}" id="${i.id}">` +
    `<p class="roadpage__what"><strong>${what}</strong>${whenPart}</p>` +
    `<p class="roadpage__where">${whereHtml(lang, i)}</p>` +
    wordsHtml(lang, i) +
    detour +
    `<footer class="roadpage__src">${sources}</footer>` +
    `</li>`
  );
}

const noneHtml = (lang: Lang, road: string): string => fillHtml(BLOCKS_COPY[lang].road.none, { road: nameHtml(road) });

/** The counted sentence; with nothing counted that nothing is reported, or that a source has not answered. */
function sentenceOf(lang: Lang, m: RoadPageModel, gap: boolean): string {
  const counts = roadPageCounts(lang, m.counts);
  if (counts !== "") return `${nameHtml(m.road)}: ${esc(counts)}`;
  return gap ? esc(BLOCKS_COPY[lang].gap.note) : noneHtml(lang, m.road);
}

/** What an item in force is in the first block. */
function headKindOf(i: RoadItem): "closure" | "roadworks" | "disruption" {
  if (i.closes) return "closure";
  return i.kind === "roadworks" ? "roadworks" : "disruption";
}

const GROUPS = ["now", "soon", "ended"] as const;
const ofGroup = (m: RoadPageModel, g: RoadGroup): readonly RoadItem[] => m.items.filter((i) => i.group === g);

/** #1182: the page opens like a motorway page — the lamp, the counted sentence with its Stand, the items in force and the jump chips. */
function roadFirstHtml(lang: Lang, m: RoadPageModel, gap: boolean, towns: number, lasting: readonly JumpLink[]): string {
  const c = BLOCKS_COPY[lang].road;
  const h = PAGE_HEAD_COPY[lang];
  const lamp = roadLampOf(m.counts);
  const stand = raw(esc(fill(c.stand, { t: berlinWhen(lang, m.at, m.at) })));
  const items = ofGroup(m, "now").map((i): TopItem => ({
    severity: headKindOf(i),
    what: raw(esc(h.what[headKindOf(i)])),
    where: raw(i.place === null ? `<a href="#${i.id}">${esc(m.road)}</a>` : roadPlaceLink(lang, i.place)),
    when: i.until === null ? null : raw(esc(fill(h.until, { t: berlinWhen(lang, i.until, m.at) }))),
  }));
  const jumps: readonly JumpLink[] = [
    ...GROUPS.map((g) => ({ target: `road-${g}`, label: raw(esc(c[g])), count: ofGroup(m, g).length })),
    { target: "road-places", label: raw(esc(fill(c.places, { road: m.road }))), count: towns },
    ...lasting,
  ];
  return (
    PAGE_FIRST_OPEN +
    String(statusLine({ lamp, lampWord: raw(esc(h.lamp[lamp])), sentence: raw(sentenceOf(lang, m, gap)), stand, id: "road-status" })) +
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
  const frame = liveFrameOf(m.items);
  if (frame === null) return "";
  const title = `${m.road}: ${BLOCKS_COPY[lang].lmap.mapTitle}`;
  const fig = liveMapHtml(lang, live, { id: ROAD_LIVE_MAP_ID, frame, title, heading: false });
  return fig === "" ? "" : `<h2 class="roadpage__group" id="road-map">${esc(PAGE_HEAD_COPY[lang].map)}</h2>${fig}`;
}

/** What the page rests on under its lead: the counts with their Stand, and what is said where a source is lacking. */
function summaryHtml(lang: Lang, m: RoadPageModel, gap: boolean): string {
  const counts = roadPageCounts(lang, m.counts);
  const stand = `<span class="roadpage__stand">${esc(fill(BLOCKS_COPY[lang].road.stand, { t: berlinWhen(lang, m.at, m.at) }))}</span>`;
  const missing = gap ? `<p class="roadpage__note">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : "";
  if (counts !== "") return `<p class="roadpage__counts">${esc(counts)} · ${stand}</p>${missing}`;
  return gap ? `${missing}<p>${stand}</p>` : `<p class="roadpage__none">${noneHtml(lang, m.road)} ${stand}</p>`;
}

/** One group's items under its head; "" without one. */
function groupHtml(lang: Lang, m: RoadPageModel, g: RoadGroup, credit: (families: readonly string[]) => string): string {
  const rows = ofGroup(m, g).map((i) => itemHtml(lang, i, m.at, credit(i.families)));
  if (rows.length === 0) return "";
  return `<h2 class="roadpage__group" id="road-${g}">${esc(BLOCKS_COPY[lang].road[g])}</h2>${pagedRows(lang, rows, '<ul class="roadpage__list">')}`;
}

/** What the page's head reads off the root. */
function headAttrs(lang: Lang, m: RoadPageModel, indexable: boolean): string {
  const { title, description } = roadPageHead(lang, m);
  const main = m.mainPlace;
  return (
    ` data-title="${esc(title)}" data-description="${esc(description)}" data-robots="${indexable ? "index, follow" : "noindex, follow"}" data-road="${esc(m.road)}"` +
    (m.lastmod === null ? "" : ` data-lastmod="${day(m.lastmod)}"`) +
    (main?.slug == null ? "" : ` data-place="${esc(main.name)}" data-place-path="${esc(placePath(lang, main.slug))}"`)
  );
}

/**
 * What the page shows beside its reports: whether it may be indexed, the road's facts ("unread": they could not be read
 * now, which the page says), the live map's reads.
 */
type RoadBeside = { readonly id: string; readonly indexable: boolean; readonly facts?: RoadFacts | "unread" | null; readonly live?: LiveMapReads | null };

/** The page's fragment, its head on the root (the main app's `renderRoadPage` contract). */
export function renderRoadPage(lang: Lang, read: BlockRead, m: RoadPageModel, { id, indexable, facts: known = null, live = null }: RoadBeside): string {
  const facts = known === "unread" ? null : known;
  const c = BLOCKS_COPY[lang].road;
  const land = landNameOf(lang, m.land);
  const ctx = contextOf(lang, read);
  const { attribution } = read.meta;
  const credit = (families: readonly string[]): string => creditsOf(ctx, families.flatMap((family) => attribution.filter((a) => a.family === family)));
  const road = nameHtml(m.road);
  const lead = land === null ? fillHtml(c.lead, { road }) : fillHtml(c.leadLand, { road, land: nameHtml(land) });
  const gap = lacksSources(read);
  const groups = GROUPS.map((g) => groupHtml(lang, m, g, credit)).join("");
  const more = m.more ? `<p class="roadpage__more">${esc(fill(c.more, { n: "…" }))}</p>` : "";
  const lasting = facts === null ? null : roadFactsParts(lang, m.road, facts);
  const towns = roadTowns(facts?.towns ?? [], m.places);
  // every line the shown items owe, and the gazetteer's (any other family the answer names) once a town is shown; then
  // the lines of the facts, less those that stand beside their own rows
  const shown = new Set(m.items.flatMap((i) => i.families));
  const owed = attribution.filter((a) => shown.has(a.family) || (m.places.length > 0 && a.domain !== "roads"));
  const all = [...owed, ...(lasting?.owed ?? [])];
  const sources = all.length === 0 ? "" : `<h2 class="roadpage__group">${esc(c.sources)}</h2><div class="roadpage__sources">${creditsOfSeveral(lang, [read.meta, facts?.read.meta], all)}</div>`;
  // the filling stations are asked for by a person's script, for every road that may have some
  const unread = known === "unread" ? `<p class="roadpage__note">${esc(c.facts.unread)}</p>` : "";
  const fuel = known === null ? "" : roadFuelSlot(lang, id);
  const first = roadFirstHtml(lang, m, gap, towns.length, lasting?.jumps ?? []);
  return `<section class="roadpage" id="roadpage"${headAttrs(lang, m, indexable)}>${first}<p class="lead roadpage__intro">${lead}</p>${summaryHtml(lang, m, gap)}${roadMapHtml(lang, m, live)}${groups}${more}${roadTownsHtml(lang, m.road, towns)}${lasting?.html ?? ""}${facts === null ? "" : roadFactsStandHtml(lang, facts, m.at)}${unread}${fuel}${sources}</section>`;
}

type RoadRead = { readonly kind: "ok"; readonly html: string; readonly copyMaxAgeMs?: number } | { readonly kind: "missing"; /** by the API's own problem (`ApiCache`) */ readonly said?: true } | { readonly kind: "failed" };

type RoadPageOptions = {
  readonly timeoutMs?: number;
  readonly now?: () => Date;
  /** The sitemaps' cache (`sitemapApiCache`), whose list of lasting roads is what the road sitemap holds. */
  readonly catalogue?: ApiCache;
};

/**
 * Whether a road's page may be indexed: it is lasting by the road list (`listed`, what the sitemap holds) or by its own
 * facts (`permanent`), whatever is reported on it now. Only a road one of the two says is not lasting, and neither says is,
 * is kept out: with both unknown nothing is claimed, as a page taken out of the index for a missed read comes back late.
 */
export const roadIsIndexable = (listed: boolean | null, permanent: boolean | null): boolean => listed === true || permanent === true || (listed === null && permanent === null);

/**
 * A read beside the page's reports: a person's page waits `ROAD_FACTS_READ_MS` for it at most, then does without it (the
 * read runs on, and the next view finds its answer held); a verified crawler's waits as long as its page may.
 */
const besideReports = <T>(p: Promise<T>, missed: T): Promise<T> => (currentAgentClass() === "search" ? p : withDeadline(p, ROAD_FACTS_READ_MS, missed));

/** One road's page by its canonical id: its 404 is no road (the 404 page), any other failure unavailable. */
export async function readRoadPage(cache: ApiCache, lang: Lang, id: string, o: RoadPageOptions = {}): Promise<RoadRead> {
  const q = roadQueryOf(id);
  if (q === null) return { kind: "missing" };
  const road = { road: q.road, ...(q.state === null ? {} : { state: q.state }) };
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  // the page's own read (`first`): it starts before every card read when calls queue, as a station's, a place's or a
  // motorway's own does; in the card lane it waited behind other pages' cards and failed at its deadline (a 503)
  const answerP = cache.get<unknown>(ROAD_SITUATIONS_PATH, { ...road, limit: ROAD_SITUATIONS_READ }, { apiLang: apiLangOf(lang), first: true, ...t });
  const factsP = besideReports(cache.get<unknown>(ROAD_FACTS_PATH, road, { apiLang: apiLangOf(lang), first: true, ...t }), { state: "error" });
  // the live map's two reads, the index's, the Land's and the home's (kept and shared): asked after the road's own and
  // beside it, dropped past the map's budget, never waited for by a page whose road read failed
  const liveP = readLiveMapWithin(cache, lang, LIVE_MAP_READ_MS, t);
  const listedP = o.catalogue === undefined ? null : besideReports(roadIsLasting(o.catalogue, id, o.timeoutMs), null);
  const answer = await answerP;
  // the API's 404 is no such road (the 404 page); a road no reading names is a 200 with an empty list, its page
  if (answer.state === "not-found") return { kind: "missing", ...(answer.said === true ? { said: true } : {}) };
  if (answer.state !== "fresh" && answer.state !== "stale") return { kind: "failed" };
  const meta = metaOf(answer.envelope.meta);
  if (meta === null) return { kind: "failed" };
  const read: BlockRead = { data: answer.envelope.data, meta, heldMs: answer.ageMs, stale: answer.state === "stale" };
  const m = roadPageModel(read, o.now?.() ?? new Date(Date.parse(meta.generatedAt) + answer.ageMs));
  if (m === null) return { kind: "failed" };
  const [live, listed, factsAnswer] = await Promise.all([liveP, listedP, factsP]);
  const facts = roadFactsOf(blockReadOf(factsAnswer));
  // the API's own 404: the road has no point in the location-code list and no stored message, so nothing lasting
  const none = "said" in factsAnswer;
  // facts missing for any other reason: counted on the page's log line, which also keeps this render from being the
  // copy a verified crawler's later misses get (`lib/page-held.ts`)
  if (facts === null && !none) noteApiProblem(ROAD_FACTS_UNREAD);
  const indexable = roadIsIndexable(listed, none ? false : (facts?.permanent ?? null));
  // a page with the facts may be shown again only as long as the facts themselves
  const copy = facts === null ? {} : { copyMaxAgeMs: Math.max(0, SETTINGS.roadFactsMaxStaleMs - facts.read.heldMs) };
  return { kind: "ok", ...copy, html: renderRoadPage(lang, read, m, { id, indexable, facts: facts ?? (none ? null : "unread"), live }) };
}

/**
 * `raw`: the address after `road/` (`b51`, `nw/l249`, or another spelling of one): the canonical id → the page, another
 * spelling → 301, anything else or a road the API does not know → the 404 page, the API not answering → 503.
 */
export async function resolveRoadPageFromApi(lang: Lang, raw: string, cache: ApiCache, o: RoadPageOptions = {}): Promise<RoadPageAnswer> {
  const a = roadAddress(raw);
  if (a.kind === "none") return { kind: "missing" };
  if (a.kind === "respell") return { kind: "redirect", to: roadPath(lang, a.id) };
  const r = await readRoadPage(cache, lang, a.id, o);
  if (r.kind === "missing") return { kind: "missing", ...(r.said === true ? { gonePath: roadPath(lang, a.id) } : {}) };
  if (r.kind === "failed") return { kind: "unavailable" };
  return { kind: "page", id: a.id, path: roadPath(lang, a.id), head: roadHeadOf(r.html, lang), ...(r.copyMaxAgeMs === undefined ? {} : { copyMaxAgeMs: r.copyMaxAgeMs }) };
}
