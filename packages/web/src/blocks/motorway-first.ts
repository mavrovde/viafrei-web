/**
 * The head of the API road page as today's page writes it (the main app's `motorwayFirstHtml`, `motorwayIntroHtml` and
 * `sourcesFootHtml`), from released reads alone:
 *
 *  - the first block (`#page-first`): the whole road's lamp and counted line with its Stand, the first reported items
 *    (each linked to its card), the publishers those statements come from (linked to `#mw-sources`) and one jump chip
 *    per section that holds something;
 *  - the intro: the map's thumbnail, then the road's course in one sentence — its ends, its length along the lines
 *    layer, its Länder, its junctions and interchanges — each figure a link to the section that shows it, where the page
 *    renders that section; then the junctions where something is reported now, each a link to its exit page;
 *  - the page's sources: only the publishers whose rows the page shows, never every family an answer lists.
 */
import { isWarningsFamily } from "../site/summary-credit.js";
import { alwaysShownText, esc, jumpLinks, PAGE_HEAD_COPY, pageLinesHtml, pageSourcesHtml, raw, sourcesOfTexts, statusLine, TOP_ITEMS_DESK, topItems, type JumpLink, type StatusLamp, type TopItem } from "@viafrei/design";
import { sourceCredit } from "../site/source-list.js";
import type { Attribution } from "../home/germany-now.js";
import { TAGS } from "../lib/dates.js";
import { listFormat } from "../lib/intl-formats.js";
import { motorwayExitPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { atOf, berlinWhen, lacksSources, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { wayOf } from "../home/report-text.js";
import { familiesOfSituation, phaseNow, phaseOf, type Situation } from "./entry.js";
import { distanceText } from "./place-fuel.js";
import { metresBetween } from "./site-search.js";
import type { PlacedReport } from "./motorway-sections.js";
import { junctionLinkHtml, junctionNameHtml, wholeJunction } from "./junction-name.js";

/** A junction of the road as viafrei-api lists it (`/v1/motorways`, `exits`); since 2.7.1 with its schematic kilometre and its place in the road's order (null where the register holds none). */
export type RoadJunction = { readonly id: string; readonly number: string | null; readonly name: string; readonly kind: string; readonly state: string | null; readonly lat: number; readonly lon: number; readonly km?: number | null; readonly order?: number | null };

/** The anchor of a junction's row in the route (`routeHtml`). */
export const junctionAnchor = (j: Pick<RoadJunction, "id">): string => `mw-j-${j.id.replace(/[^A-Za-z0-9_-]/g, "-")}`;
/** The anchor of the first junction of a Land in the route (today's `mw-land-<ags>`). */
export const landAnchor = (state: string): string => `mw-land-${state}`;

/** At most this many junctions named under the intro (today's `INTRO_JUNCTIONS_MAX`); the cards hold the rest. */
export const INTRO_JUNCTIONS_MAX = 5;

const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
const bare = (n: string): string => n.replace(/^(?:AS|AK|AD)\.?\s+/u, "").trim().toLocaleLowerCase("de");

/** The road's junction a report's position names (its number first, else its name), or null. */
export function junctionOfName(junctions: readonly RoadJunction[] | null, name: string | null | undefined, no: string | null | undefined): RoadJunction | null {
  if (junctions === null || name === null || name === undefined || name.trim() === "") return null;
  if (no !== null && no !== undefined && no !== "") {
    const byNo = junctions.find((j) => j.number === no && bare(j.name) === bare(name));
    if (byNo !== undefined) return byNo;
  }
  return junctions.find((j) => bare(j.name) === bare(name)) ?? null;
}

/** The junction a report is placed at: the first its position names. */
export function junctionOfReport(junctions: readonly RoadJunction[] | null, s: Situation): RoadJunction | null {
  const p = s.position;
  return junctionOfName(junctions, p?.junctionFrom, p?.junctionFromNumber) ?? junctionOfName(junctions, p?.junctionTo, p?.junctionToNumber);
}

// ---------------------------------------------------------------------------
// The first block
// ---------------------------------------------------------------------------

const SEVERITY = { closures: "closure", jams: "jam", warnings: "disruption", roadworks: "roadworks" } as const;
const LAMP: Readonly<Record<"red" | "amber" | "green", StatusLamp>> = { red: "red", amber: "amber", green: "green" };

/** A listed stretch as today's first block writes it: "AS X - AS Y" without the "AS" mark, an en dash between; null when the report names no junction. */
export function stretchOf(s: Situation): string | null {
  const strip = (n: string | null | undefined): string => (n ?? "").replace(/\bAS\s+/gu, "").trim();
  const a = strip(s.position?.junctionFrom);
  const b = strip(s.position?.junctionTo);
  if (a !== "" && b !== "" && a !== b) return `${a} – ${b}`;
  const t = a === "" ? b : a;
  return t === "" ? null : t;
}

/** Since or until when a report holds, as the first block says it. */
export function whenOf(lang: Lang, card: PlacedReport["card"], from: Date, until: Date | null, now: Date): Exclude<TopItem["when"], undefined> {
  const h = PAGE_HEAD_COPY[lang];
  const since = (d: Date): string => esc(fill(h.since, { t: berlinWhen(lang, d, now) }));
  const till = (d: Date): string => esc(fill(h.until, { t: berlinWhen(lang, d, now) }));
  const begun = !Number.isNaN(from.getTime()) && from.getTime() <= now.getTime();
  // a jam says since when; a closure or works with an end says since when too, once it has begun, so a long one reads as long
  if (card === "jams") return begun ? raw(since(from)) : null;
  if (until === null) return null;
  const works = card === "closures" || card === "roadworks";
  return works && begun && from < until ? [raw(since(from)), raw(till(until))] : raw(till(until));
}

/** `whenOf` for a report: its phase's own time where the answer states one (its words are the phase's), and from when one that has not begun, a closure told as a whole too. */
export function whenOfRow(lang: Lang, card: PlacedReport["card"], s: Situation, now: Date): Exclude<TopItem["when"], undefined> {
  const phase = phaseOf(s);
  // a phase without a stated start says its end alone: the whole work's start is not its own; an end reached, with the next phase not read, is no end of the closure
  const { from, until } = phase === null ? { from: new Date(s.validity.from), until: s.validity.until === null ? null : new Date(s.validity.until) } : { from: phase.from ?? new Date(Number.NaN), until: phaseNow(s, now) === "reached" ? null : phase.until };
  if ((phase !== null || s.blocked) && from.getTime() > now.getTime()) return raw(esc(fill(BLOCKS_COPY[lang].entries.when.from, { a: berlinWhen(lang, from, now) })));
  return whenOf(lang, card, from, until, now);
}

/** One report as a first-block item: what, where (linked to its card) with its direction, and since or until when. */
function itemOf(lang: Lang, road: string, x: PlacedReport, now: Date): TopItem {
  const h = PAGE_HEAD_COPY[lang];
  const s = x.s;
  const severity = SEVERITY[x.card];
  const when = whenOfRow(lang, x.card, s, now);
  const way = wayOf(s.directionText);
  const both = way?.both === true ? esc(BLOCKS_COPY[lang].entries.dir.both) : "";
  const dir = way === null ? "" : ` · ${both || nameHtml(way.to)}`;
  const section = [s.position?.junctionFrom, s.position?.junctionTo].filter((v): v is string => v !== null && v !== undefined && v !== "").join(" - ");
  return {
    severity,
    what: raw(esc(h.what[severity])),
    where: raw(`<a class="mw-in" href="#mwk-${x.card}">${nameHtml(stretchOf(s) ?? road)}</a>${dir}`),
    when,
    key: `${severity}|${section}|${s.directionText ?? ""}`,
    length: x.card === "jams" && s.delayMin !== null ? s.delayMin : null,
  };
}

export type FirstInput = {
  readonly road: string;
  readonly lamp: "red" | "amber" | "green";
  readonly cond: BlockRead;
  readonly counts: { readonly closures: number; readonly jams: number; readonly warnings: number; readonly roadworks: number };
  /** The road-wide counted line ("1 Sperrung, 2 Staus"), null when nothing is reported. */
  readonly countsLine: string | null;
  /** The lamp's first reason in words, where nothing is counted under a lamp that is not green. */
  readonly reason?: string | null;
  /** That nothing in force is reported, where a closure still to come, or over, is listed. */
  readonly idle?: string | null;
  readonly placed: readonly PlacedReport[];
  readonly junctions: readonly RoadJunction[] | null;
  readonly list: BlockRead | null;
  /** Whether the page draws its map (`#mw-map-h`). */
  readonly map: boolean;
  /** Autobahn GmbH was never read for this road: the situation is unknown (today's `error`), with no Stand. */
  readonly unread?: boolean;
  /** An exit page's two directions (`#exit-ways`), which take the road's first items' place under the lamp, as today's exit page; absent or "": the items. */
  readonly ways?: string;
};

/** The reports the first block may show, the gravest cards first. */
const topPlaced = (i: FirstInput): readonly PlacedReport[] => (i.cond.stale ? [] : (["closures", "jams", "warnings", "roadworks"] as const).flatMap((card) => i.placed.filter((x) => x.card === card).slice(0, TOP_ITEMS_DESK)));

/** The register lines the first block's statements come from: the Autobahn GmbH's sweep, the sources of the reports its line counts (a lamp's weather reason: the warnings'), and the junctions' register when the route is counted. */
function firstSources(i: FirstInput): readonly string[] {
  if (i.cond.stale) return [];
  const shown = new Set(i.placed.flatMap((x) => familiesOfSituation(x.s)));
  const live = i.cond.meta.attribution.filter((a) => a.family === "autobahn" || shown.has(a.family) || (i.countsLine === null && (i.reason ?? null) !== null && isWarningsFamily(a.family))).map((a) => a.text);
  const route = i.junctions !== null && i.junctions.length > 0 && i.list !== null ? i.list.meta.attribution.filter((a) => a.family === "bast_lcl").map((a) => a.text) : [];
  return [...live, ...route].filter((x, k, xs) => xs.indexOf(x) === k);
}

/** The first block's sentence: the error when Autobahn GmbH was not read, the stale one, the counted line, that a source did not answer, or "nothing". */
function firstSentence(lang: Lang, h: (typeof PAGE_HEAD_COPY)[Lang], i: FirstInput): string {
  if (i.unread === true) return h.error;
  if (i.cond.stale) return h.stale;
  return i.countsLine ?? i.reason ?? i.idle ?? (lacksSources(i.cond) ? BLOCKS_COPY[lang].gap.note : h.nothing);
}

/** The first block: the lamp and the counted line, the first items, the sources, the jump chips. */
export function motorwayFirstHtml(lang: Lang, i: FirstInput, now: Date): string {
  const h = PAGE_HEAD_COPY[lang];
  const kind = BLOCKS_COPY[lang].mw.cards.kind;
  const lamp: StatusLamp = i.cond.stale ? "unknown" : LAMP[i.lamp];
  const sentence = firstSentence(lang, h, i);
  const stand = i.unread === true ? null : fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, atOf(i.cond), now) });
  const items = topPlaced(i).map((x) => itemOf(lang, i.road, x, now));
  const texts = firstSources(i);
  const n = i.cond.stale ? { closures: 0, jams: 0, roadworks: 0 } : i.counts;
  const links: JumpLink[] = [
    { target: "mwk-closures", label: raw(esc(kind.closures)), count: n.closures },
    { target: "mwk-jams", label: raw(esc(kind.jams)), count: n.jams },
    { target: "mwk-roadworks", label: raw(esc(kind.roadworks)), count: n.roadworks },
    ...(i.map ? [{ target: "mw-map-h", label: raw(esc(h.map)), count: null }] : []),
    { target: "mw-route", label: raw(esc(BLOCKS_COPY[lang].mw.page.route)), count: i.junctions?.length ?? 0 },
  ];
  return (
    String(statusLine({ lamp, lampWord: raw(esc(h.lamp[lamp])), sentence: raw(esc(sentence)), stand: stand === null ? null : raw(esc(stand)), id: "road-status" })) +
    (i.ways === undefined || i.ways === "" ? String(topItems(items, raw(esc(h.top)))) : i.ways) +
    pageLinesHtml(texts.filter(alwaysShownText)) +
    pageSourcesHtml(lang, sourcesOfTexts(texts, "#mw-sources")) +
    String(jumpLinks(links, raw(esc(h.jumps))))
  );
}

// ---------------------------------------------------------------------------
// The intro
// ---------------------------------------------------------------------------

/** The road's length along its own chains of the lines layer, km (the steps between two chains not counted); null without a line. */
export function roadKm(lines: BlockRead | null, road: string): number | null {
  const data = lines?.data;
  const features = typeof data === "object" && data !== null && Array.isArray((data as { features?: unknown }).features) ? ((data as { features: unknown[] }).features as { geometry?: { type?: string; coordinates?: unknown }; properties?: { road?: unknown } }[]) : [];
  let m = 0;
  for (const f of features) {
    if (f.properties?.road !== road) continue;
    for (const chain of chainsOf(f.geometry)) m += chainMetres(chain);
  }
  return m >= 1000 ? m / 1000 : null;
}

type Chain = readonly (readonly number[])[];

/** A chain of at most this many points is a stub, and a SPUR when it touches the road's long chains (the platform's `STUB_MAX_POINTS`). */
const STUB_MAX_POINTS = 2;
/** How near a stub must come to a long chain to be its spur, and a junction to a chain to stand on it (the platform's `SPUR_TOUCH_M`). */
const SPUR_TOUCH_M = 1_000;

/** The road's chains of the lines layer, in the layer's (the road's) order, as [lon, lat] points. */
function roadChains(lines: BlockRead | null, road: string): readonly Chain[] {
  const data = lines?.data;
  const features = typeof data === "object" && data !== null && Array.isArray((data as { features?: unknown }).features) ? ((data as { features: unknown[] }).features as { geometry?: { type?: string; coordinates?: unknown }; properties?: { road?: unknown } }[]) : [];
  return features.filter((f) => f.properties?.road === road).flatMap((f) => chainsOf(f.geometry)).filter((c) => c.length > 0);
}

const near = (p: readonly number[], lat: number, lon: number): number => metresBetween({ lat: p[1]!, lon: p[0]! }, { lat, lon });

/**
 * F4b (today's `chainGaps`): the breaks of the road's line, each named by the last junction before it and the first after
 * it in the road's order — one between each two consecutive chains that are not spurs. A junction stands on the chain it is
 * nearest to, within {@link SPUR_TOUCH_M}; a break with no junction on either side, or the same one, is not named.
 */
export function roadGaps(lines: BlockRead | null, road: string, junctions: readonly RoadJunction[]): readonly { readonly a: RoadJunction; readonly b: RoadJunction }[] {
  const chains = roadChains(lines, road);
  const long = chains.filter((c) => c.length > STUB_MAX_POINTS).flat();
  const kept = chains.filter((c) => c.length > STUB_MAX_POINTS || long.length === 0 || !c.some((p) => long.some((q) => near(q, p[1]!, p[0]!) <= SPUR_TOUCH_M)));
  if (kept.length < 2) return [];
  const on = junctions.map((j) => {
    let best = -1;
    let bestM = SPUR_TOUCH_M;
    kept.forEach((c, k) => {
      for (const p of c) {
        const m = near(p, j.lat, j.lon);
        if (m <= bestM) {
          bestM = m;
          best = k;
        }
      }
    });
    return best;
  });
  const out: { a: RoadJunction; b: RoadJunction }[] = [];
  for (let k = 1; k < kept.length; k += 1) {
    const before = on.flatMap((c, i) => (c >= 0 && c < k ? [i] : []));
    const after = on.flatMap((c, i) => (c >= k ? [i] : []));
    if (before.length === 0 || after.length === 0) continue;
    const a = Math.max(...before);
    const b = Math.min(...after);
    if (a !== b) out.push({ a: junctions[a]!, b: junctions[b]! });
  }
  return out;
}

/** A line's chains: a LineString's one, a MultiLineString's each, none of anything else. */
function chainsOf(g: { type?: string; coordinates?: unknown } | undefined): readonly Chain[] {
  if (g?.type === "LineString") return [g.coordinates as Chain];
  if (g?.type === "MultiLineString") return g.coordinates as readonly Chain[];
  return [];
}

/** A chain's length along its points, metres. */
function chainMetres(chain: Chain): number {
  let m = 0;
  for (let k = 1; k < chain.length; k += 1) {
    const a = chain[k - 1]!;
    const b = chain[k]!;
    m += metresBetween({ lat: a[1]!, lon: a[0]! }, { lat: b[1]!, lon: b[0]! });
  }
  return m;
}

/** The ids an HTML text renders: a link is made only to one of these. */
export const idsIn = (html: string): ReadonlySet<string> => new Set([...html.matchAll(/\sid="([^"]+)"/gu)].map((x) => x[1]!));

/** A template with HTML slots: the template escaped, the slots put in as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>): string {
  const keys = Object.keys(slots);
  let out: string = esc(fill(template, Object.fromEntries(keys.map((k, n) => [k, `\u0000${String(n)}\u0000`]))));
  keys.forEach((k, n) => {
    out = out.replace(`\u0000${String(n)}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

/** The figure inside a counted phrase as a link: from its first digit to the end, a closing bracket or full stop left outside. */
function linkFigure(text: string, id: string, link: (id: string, html: string) => string): string {
  const m = /\d/u.exec(text);
  if (m === null) return esc(text);
  // the closing brackets and full stops at the end, counted back from it (no regular expression: linear on any text)
  let end = text.length;
  while (end > m.index && (text[end - 1] === ")" || text[end - 1] === ".")) end -= 1;
  const tail = text.slice(end);
  const body = text.slice(m.index, end);
  return `${esc(text.slice(0, m.index))}${link(id, esc(body))}${esc(tail)}`;
}

export type IntroInput = {
  readonly road: string;
  readonly junctions: readonly RoadJunction[] | null;
  readonly lines: BlockRead | null;
  readonly placed: readonly PlacedReport[];
  /** The rest of the page, rendered: its ids are the links' targets, its map's frame the thumbnail's. */
  readonly page: string;
  /** The lead to stand in for the course when the route's ends are not held. */
  readonly fallback: string;
  readonly stale: boolean;
  /** An exit page's path segment (the page's `junctionSlug`). */
  readonly slug: (j: RoadJunction) => string;
};

/** "Betroffen: AS X, AK Y." — the junctions with a closure, a jam or roadworks reported now, in road order, each linked to its exit page; "" when none. */
export function happeningHtml(lang: Lang, i: Pick<IntroInput, "road" | "junctions" | "placed" | "stale" | "slug">): string {
  if (i.stale || i.junctions === null) return "";
  const js = i.junctions;
  const at = [...new Set(i.placed.filter((x) => x.card !== "warnings").flatMap((x) => {
    const j = junctionOfReport(js, x.s);
    return j === null ? [] : [js.indexOf(j)];
  }))]
    .sort((a, b) => a - b)
    .slice(0, INTRO_JUNCTIONS_MAX)
    .map((k) => {
      const j = js[k]!;
      return junctionLinkHtml(lang, wholeJunction(j), motorwayExitPath(lang, i.road, i.slug(j)));
    });
  return at.length === 0 ? "" : fillHtml(BLOCKS_COPY[lang].mw.faq.at, { list: at.join(", ") });
}

/** The intro paragraph and, under it, the junctions where something is reported now. */
export function motorwayIntroHtml(lang: Lang, i: IntroInput): string {
  const c = BLOCKS_COPY[lang].mw.intro;
  const ids = idsIn(i.page);
  const link = (id: string, html: string): string => (ids.has(id) ? `<a class="mw-in" href="#${esc(id)}">${html}</a>` : html);
  const js = i.junctions ?? [];
  const first = js[0];
  const last = js.at(-1);
  const vb = /<svg class="motorway__svg" viewBox="([^"]+)"/u.exec(i.page)?.[1];
  const thumb = vb === undefined || !ids.has("mw-map-g") ? "" : `<a class="motorway__thumb" href="#mw-map-h" aria-label="${esc(PAGE_HEAD_COPY[lang].map)}"><svg viewBox="${esc(vb)}" aria-hidden="true" focusable="false"><use href="#mw-map-g"/></svg></a>`;
  const happening = happeningHtml(lang, i);
  if (js.length < 2 || first === undefined || last === undefined || first.name.trim() === "" || last.name.trim() === "") {
    const after = happening === "" ? "" : " " + happening;
    return `<p class="lead motorway__intro">${thumb}${esc(i.fallback)}${after}</p>`;
  }
  const parts = [fillHtml(c.route, { road: nameHtml(i.road), a: link(junctionAnchor(first), junctionNameHtml(lang, wholeJunction(first))), b: link(junctionAnchor(last), junctionNameHtml(lang, wholeJunction(last))) })];
  const km = roadKm(i.lines, i.road);
  if (km !== null) parts.push(fillHtml(c.km, { km: link("mw-route", esc(distanceText(lang, km * 1000))) }));
  const names = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  const lands = [...new Set(js.map((j) => j.state).filter((s): s is string => s !== null && names[s] !== undefined))];
  if (lands.length > 0) {
    const keys = lands.map((_, k) => `\u0001${String(k)}\u0001`);
    let list: string = esc(listFormat(TAGS[lang], { type: "conjunction" }).format(keys));
    lands.forEach((s, k) => {
      list = list.replace(keys[k]!, () => link(landAnchor(s), esc(names[s]!)));
    });
    parts.push(fillHtml(c.lands, { list }));
  }
  parts.push(linkFigure(plural(lang, c.junctions, js.length), "mw-junctions", link));
  // an interchange or a triangle by its kind (the API names it bare) or by the type word a whole name carries
  const k = js.filter((j) => /^(?:AK|AD)\b/u.test(wholeJunction(j))).length;
  if (k > 0) parts.push(linkFigure(plural(lang, c.interchanges, k), "mwk-crossings", link));
  // F4b: where the road's line breaks, named by the junctions on either side (three or more: counted)
  const gaps = roadGaps(i.lines, i.road, js);
  const jn = (j: RoadJunction): string => link(junctionAnchor(j), junctionNameHtml(lang, wholeJunction(j)));
  if (gaps.length === 1) parts.push(fillHtml(c.gap, { a: jn(gaps[0]!.a), b: jn(gaps[0]!.b) }));
  else if (gaps.length === 2) parts.push(fillHtml(c.gaps2, { a: jn(gaps[0]!.a), b: jn(gaps[0]!.b), c: jn(gaps[1]!.a), d: jn(gaps[1]!.b) }));
  else if (gaps.length > 2) parts.push(esc(plural(lang, c.gapsN, gaps.length)));
  const under = happening === "" ? "" : `<p class="motorway__note">${happening}</p>`;
  return `<p class="lead motorway__intro">${thumb}${parts.join("")}${esc(c.end)}</p>${under}`;
}

// ---------------------------------------------------------------------------
// The page's sources
// ---------------------------------------------------------------------------

/** The families a read's rows name (`sourceFamily`, `forecastFamily`, `family`, `alsoFamilies`, `alsoFrom`, `alsoSourceFamilies`), anywhere in its data. */
export function familiesIn(v: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(v)) for (const x of v) familiesIn(x, out);
  else if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) familiesOfEntry(k, x, out);
  return out;
}

/** One key of an object: the family it names, the families it lists, or, for any other key, the families inside it. */
function familiesOfEntry(k: string, x: unknown, out: Set<string>): void {
  if ((k === "sourceFamily" || k === "forecastFamily" || k === "family") && typeof x === "string") out.add(x);
  else if ((k === "alsoFamilies" || k === "alsoFrom" || k === "alsoSourceFamilies") && Array.isArray(x)) {
    for (const f of x) if (typeof f === "string") out.add(f);
  } else familiesIn(x, out);
}

/** Whether a read holds a row: a non-empty list anywhere in its data. */
function holdsRows(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return typeof v === "object" && v !== null && Object.values(v).some(holdsRows);
}

/** The register's line for the Länder the route names (BKG administrative units), as an answer's attribution. */
/** A line of the source list (`site/source-list.ts`) as the page's sources list it, for a statement no read of this render carries. */
export function registerAttribution(id: string): Attribution {
  const r = sourceCredit(id);
  if (r === undefined) throw new Error(`the register holds no ${id} line`);
  return { family: id, domain: "reference", publisher: r.text, text: r.text, licence: r.licence?.name ?? "", licenceUrl: r.licence?.url ?? "", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: r.url };
}

export function landsAttribution(): Attribution {
  return registerAttribution("bkg_gvisys");
}

export type UsedInput = {
  readonly cond: BlockRead;
  readonly placed: readonly PlacedReport[];
  /** Families of the conditions the page states beyond the reports listed (the measured state, `measuredFamilies`). */
  readonly stated?: readonly string[];
  readonly list: BlockRead | null;
  /** Whether the route names the junctions (the BASt register) and their Länder (the BKG's). */
  readonly route: boolean;
  /** The further reads whose cards the page shows; a stale one, or one without a row, states nothing. */
  readonly reads: readonly (BlockRead | null | undefined)[];
  /** Whether the page names places of the BASt register beside the route (the head's two ends, `MOTORWAY_ENDS`; the measured state's): the register is credited even when the list read failed. */
  readonly ends?: boolean;
};

/**
 * The attributions of what the page shows, each family once: the Autobahn GmbH's for the live state, the publishers of
 * the reports listed, the junctions' register and the Länder's for the route, and, of every further read, the families
 * its rows name (all its lines when its rows name none). A read that is stale or holds no row adds nothing.
 */
export function usedAttributions(i: UsedInput): readonly Attribution[] {
  const out: Attribution[] = [];
  const add = (r: BlockRead, keep: (a: Attribution) => boolean): void => {
    for (const a of r.meta.attribution) if (keep(a)) out.push(a);
  };
  if (!i.cond.stale) {
    const shown = new Set(i.placed.flatMap((x) => familiesOfSituation(x.s)));
    add(i.cond, (a) => a.family === "autobahn" || shown.has(a.family));
  }
  if (i.route && i.list !== null) {
    add(i.list, (a) => a.family === "bast_lcl");
    out.push(landsAttribution());
  }
  if (i.ends === true && !out.some((a) => a.family === "bast_lcl")) out.push(registerAttribution("bast_lcl"));
  if (!i.cond.stale) add(i.cond, (a) => i.stated?.includes(a.family) === true);
  for (const r of i.reads) {
    if (r === null || r === undefined || r.stale || !holdsRows(r.data)) continue;
    const named = familiesIn(r.data);
    add(r, (a) => named.size === 0 || named.has(a.family));
  }
  return out.filter((a, k, all) => all.findIndex((b) => b.family === a.family && b.text === a.text) === k);
}
