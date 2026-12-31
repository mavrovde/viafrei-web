/** The road's map (`mw-map-h`): the road's line, its junctions, the reports that carry a point and the service layers, each mark linked to its row. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, contextOf } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { hatchedHtml } from "../../blocks/hatched-marks.js";
import { junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import { roadGaps, type RoadJunction } from "../../blocks/motorway-first.js";
import { youMapLegendHtml, youMapSvg } from "../../blocks/motorway-you.js";
import { oneDecimal as r1 } from "../map/path.js";
import { frameOf } from "../map/projection.js";
import { VG2500, VG2500_CREDIT_DE } from "../../generated/vg2500.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { showsOriginal } from "../../i18n/original.js";
import { creditLines, oncePerFamily, summaryCredit } from "../../shared/credit-lines.js";
import { fillHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { withEntryLink } from "../../site/source-entry.js";
import { alteredLineOf, isWarningsFamily } from "../../site/summary-credit.js";
import { renderContext } from "../map/context.js";
import { contextSources } from "../map/layers.js";
import { publishedHeadline } from "../situation/headline.js";
import { familiesOfSituation } from "../situation/sources.js";
import type { PlacedReport } from "./junctions.js";
import { type FramePoint, networkOf, townsOf } from "./map-geometry.js";
import { type PointMark, type RoadMapInput, svgJunction, svgName } from "./map-layers.js";
import { type MarkKind, type RoadMap, roadMapOf } from "./map-view.js";

/** The register's line for our summary of the DWD warnings' areas ("Datenbasis: …, zusammengefasst"): the M25 marks' credit. */
const DWD_SUMMARY = alteredLineOf("dwd_warnings");

/** The credit of the warning marks: what they show, the summary line, the link to the source's entry and the notes the warnings' answer owes. */
export function marksCreditHtml(lang: Lang, shows: string, warnings: BlockRead | null): string {
  if (DWD_SUMMARY === null) return "";
  const by = warnings?.meta.attribution.find((a) => isWarningsFamily(a.family));
  return summaryCredit(lang, shows, DWD_SUMMARY, warnings === null || by === undefined ? null : { meta: warnings.meta, source: by });
}

type Context = ReturnType<typeof renderContext>;
const KINDS = ["closure", "roadworks", "jam"] as const;
const dot = (p: FramePoint): string => `M${r1(p.x)} ${r1(p.y)}h0`;
const dots = (ps: readonly FramePoint[]): string => ps.map(dot).join("");
const pointsOf = (m: RoadMap, kind: MarkKind): readonly FramePoint[] => m.reports.filter((x) => x.kind === kind).map((x) => x.p);

/** The drawing, from the ground up; `ctx`: what stands around the road. */
function drawingHtml(m: RoadMap, ctx: Context): string {
  const { u, sites } = m;
  const path = (html: (line: string) => string, d: string, width: number): string => (d === "" ? "" : html(`d="${d}" stroke-width="${r1(width)}"`));
  const marks = (cls: string, ps: readonly FramePoint[], size: number): string => path((l) => `<path class="${cls}" ${l}/>`, dots(ps), u * size);
  const runs = (rs: RoadMap["ahead"]): string => rs.map((run) => `M${run.map((q) => `${r1(q.x)} ${r1(q.y)}`).join("L")}`).join("");
  const works = dots(pointsOf(m, "roadworks"));
  return [
    `<path class="mw-land" d="${VG2500.outline}"/>`,
    `<path class="mw-borders" d="${VG2500.borders}"/>`,
    ctx.under,
    path((l) => `<path class="mw-behind" ${l}/>`, runs(m.behind), u * 3),
    path((l) => `<path class="mw-ahead" ${l}/>`, runs(m.ahead), u * 3),
    // M25: the DWD mark on the line, under it
    path((l) => `<path class="mw-warn" ${l}/>`, m.warned, u * 2.2),
    path((l) => `<path class="mw-line" ${l}/>`, m.line, u * 0.7),
    // F4b: each chain's two ends capped in the line's colour, so a break reads as one
    path((l) => `<path class="mw-ends" ${l}/>`, dots(m.chains.flatMap((ch) => [ch[0]!, ch.at(-1)!])), u * 1.3),
    path((l) => `<path class="mw-junctions" ${l}/>`, dots(m.junctions), u / 3),
    ctx.over,
    // #891 (K1–K6): a ring on a drawn site's own point for what its publisher states present, under the site's dot
    ...sites.parking.map((s) => (s.amen == null ? "" : `<path class="mw-amen" d="${dot(s.p)}" stroke-width="${r1(u * 2)}"><title>${esc(s.amen)}</title></path>`)),
    marks("mw-parking", sites.parking.map((s) => s.p), 0.8),
    marks("mw-charging", sites.charging.map((s) => s.p), 0.7),
    marks("mw-weather", sites.weather.map((s) => s.p), 0.8),
    marks("mw-roadworks", pointsOf(m, "roadworks"), 1.5),
    works === "" ? "" : hatchedHtml("mw-hatch", works, u * 1.5),
    marks("mw-jam", pointsOf(m, "jam"), 1.5),
    marks("mw-closure", pointsOf(m, "closure"), 1.5),
    m.delays.length === 0 ? "" : `<g class="mw-delay">${m.delays.map((l) => `<text x="${r1(l.x)}" y="${r1(l.y)}" font-size="${r1(u * 1.9)}">${esc(l.text)}</text>`).join("")}</g>`,
  ].join("");
}

/**
 * Where a report's mark stands: its stretch in the page's words (#449), never the publisher's German title; the German
 * page keeps the title; a report without its publisher's title is named by its stretch there too.
 */
function markWhere(lang: Lang, s: PlacedReport["s"]): string {
  const title = publishedHeadline(s);
  if (showsOriginal(lang) && title !== "") return ` · ${svgName(title)}`;
  const ends = [s.position?.junctionFrom, s.position?.junctionTo].flatMap((n) => (n == null || n.trim() === "" ? [] : [n]));
  return ends.length === 0 ? "" : ` · ${[...new Set(ends)].map((n) => svgJunction(lang, n)).join(" – ")}`;
}
/**
 * The marks' links, each to its row, where this render holds it (2.4.8, #1085 AC 2). The reports' stand last: an SVG has no
 * z-index, and a report's target must lie above a site's at the same spot.
 */
function linksHtml(lang: Lang, m: RoadMap, linkable: (anchor: string) => boolean): string {
  const words = BLOCKS_COPY[lang].mw.map;
  const sites = [...m.sites.parking, ...m.sites.charging, ...m.sites.weather];
  const reports = m.reports.map(({ kind, report, p }) => ({ p, anchor: report.anchor, label: `${esc(words[kind])}${markWhere(lang, report.s)}` }));
  return [...sites, ...reports]
    .filter((x) => linkable(x.anchor))
    .map((x) => `<a class="map-link" href="#${esc(x.anchor)}"><title>${x.label}</title><path class="map-hit" d="${dot(x.p)}"/></a>`)
    .join("");
}

/** What each kind of report counts on the map: "3 closures", as the legend and the description say it. */
const countsOf = (lang: Lang, m: RoadMap): readonly { readonly kind: MarkKind; readonly text: string }[] =>
  KINDS.flatMap((kind) => {
    const n = pointsOf(m, kind).length;
    return n === 0 ? [] : [{ kind, text: `${BLOCKS_COPY[lang].mw.map[kind]} (${String(n)})` }];
  });

function svgHtml(lang: Lang, road: string, i: RoadMapInput, m: RoadMap, ctx: Context, stand: string): string {
  const c = BLOCKS_COPY[lang].mw.map;
  const { frame: f, u } = m;
  const links = linksHtml(lang, m, i.linkable ?? (() => true));
  const [a, b] = [i.junctions?.[0], i.junctions?.at(-1)];
  const counts = countsOf(lang, m).map((x) => x.text).join(", ");
  const desc = a === undefined || b === undefined ? "" : `${fillHtml(c.desc, { a: svgJunction(lang, a.name), b: svgJunction(lang, b.name) }, { road })}${counts === "" ? "" : ` ${esc(counts)}.`} ${esc(stand)}.`;
  return (
    `<svg class="motorway__svg" viewBox="${r1(f.x)} ${r1(f.y)} ${r1(f.w)} ${r1(f.h)}" role="${links === "" ? "img" : "group"}" aria-labelledby="mw-map-t${desc === "" ? "" : " mw-map-d"}" preserveAspectRatio="xMidYMid meet">` +
    `<title id="mw-map-t">${esc(fill(c.title, { road }))}</title>` +
    (desc === "" ? "" : `<desc id="mw-map-d">${desc}</desc>`) +
    `<g id="mw-map-g">${drawingHtml(m, ctx)}</g>` +
    (links === "" ? "" : `<g class="map-links">${links}</g>`) +
    // the position last, above every mark and every mark's link (#1085 AC 2), outside the drawn group (the thumbnail's)
    (i.you == null ? "" : youMapSvg(i.you, u, frameOf, r1)) +
    `<text class="mw-stand" x="${r1(f.x + u)}" y="${r1(f.y + f.h - u)}" font-size="${r1(u * 1.9)}">${esc(stand)}</text>` +
    `</svg>`
  );
}

/** The keys of what is drawn, in today's tier order: the line, the reports, then the parking, the chargers and the stations. */
function keysHtml(lang: Lang, m: RoadMap): string {
  const c = BLOCKS_COPY[lang].mw.map;
  const you = BLOCKS_COPY[lang].mw.you;
  const key = (cls: string, text: string, drawn = true): string => (drawn ? `<li><span class="mw-key mw-key--${cls}" aria-hidden="true"></span>${esc(text)}</li>` : "");
  return [
    key("line", c.junction),
    ...countsOf(lang, m).map((x) => key(x.kind, x.text)),
    key("warn", c.warning, m.warned !== ""),
    key("ahead", you.mapAhead, m.ahead.length > 0),
    key("behind", you.mapBehind, m.behind.length > 0),
    key("parking", c.parking, m.sites.parking.length > 0),
    key("amen", c.amenities, m.sites.parking.some((s) => s.amen != null)),
    key("charging", c.charging, m.sites.charging.length > 0),
    key("weather", c.weather, m.sites.weather.length > 0),
  ].join("");
}

/** The sources of what is drawn: the lines' own (the BASt LCL), the towns' GN250 line exactly when towns are drawn (M32), the reports' publishers, each drawn layer's own. */
function mapCreditsHtml(lang: Lang, i: RoadMapInput, m: RoadMap, drawn: Context["drawn"]): string {
  const of = (r: BlockRead | null | undefined, keep: (family: string) => boolean): readonly string[] => (r == null ? [] : creditsOf(lang, r, (a) => keep(a.family)));
  const reported = new Set(m.reports.flatMap((x) => familiesOfSituation(x.report.s)));
  const sited = (marks: readonly PointMark[]) => (family: string) => marks.some((s) => s.family === family);
  const lines = [
    ...of(i.lines, () => true),
    ...of(i.towns, (f) => drawn.includes("mwc-towns") && contextSources(drawn).includes(f)),
    ...of(i.cond, (f) => reported.has(f)),
    ...of(i.parking, sited(m.sites.parking)),
    ...of(i.charging, sited(m.sites.charging)),
    ...of(i.roadWeather, () => m.sites.weather.length > 0),
    // the warning marks are our summary of the DWD's areas: its "Datenbasis: …, zusammengefasst" line, never its Quelle line
    ...(m.warned === "" ? [] : [marksCreditHtml(lang, BLOCKS_COPY[lang].mw.map.marksCredit, i.warnings ?? null)]),
  ];
  return [...new Set(lines)].join("");
}

/** F4b (today's `gapsHtml`): each break of the line, named from the junctions on either side of it. */
function gapsHtml(lang: Lang, road: string, lines: BlockRead, junctions: readonly RoadJunction[]): string {
  const name = (j: RoadJunction): string => junctionNameHtml(lang, wholeJunction(j));
  const gaps = roadGaps(lines, road, junctions).map((g) => `<li>${fillHtml(BLOCKS_COPY[lang].mw.map.gap, { a: name(g.a), b: name(g.b) })}</li>`);
  return gaps.length === 0 ? "" : `<ul class="motorway__gaps">${gaps.join("")}</ul>`;
}

/**
 * The road's map (today's page's `motorwayMapHtml`): Germany's outline and Länder, the other motorways, the road's line,
 * its two ends and its junctions, the scale, the north arrow and the Land names, the parking sites, the chargers and the
 * road-weather stations, and a mark at each closure, roadworks and jam that carries a point, every mark linked to its
 * row. "" when the lines are not read or hold no line of the road: today's page draws no map for a road whose course it
 * does not hold, and its heading goes with it. Nor does a read that failed leave a word: every report of the map is in the
 * lists below it.
 */
export function roadMapHtml(lang: Lang, road: string, i: RoadMapInput, now: Date): string {
  const { lines } = i;
  const m = lines === null ? null : roadMapOf(lang, road, { ...i, lines });
  if (lines === null || m === null) return "";
  const c = BLOCKS_COPY[lang].mw.map;
  const stand = fill(c.stand, { t: berlinWhen(lang, atOf(i.cond), now) });
  // #984: the context (the Land names, the Großstädte of `getMapTowns`, the other motorways, the scale and the north
  // arrow), as 0.11.7's overview draws it, its labels kept clear of the line and the marks
  const ctx = renderContext({ vb: m.frame, u: m.u, mode: "overview", road, context: { towns: townsOf(i.towns), network: networkOf(lines, road) }, avoid: m.avoid });
  const note = (text: string): string => `<p class="motorway__note">${esc(text)}</p>`;
  return (
    `<figure class="motorway__map" aria-labelledby="mw-map-h">` +
    `<h2 class="motorway__h2" id="mw-map-h">${esc(c.head)}</h2>` +
    svgHtml(lang, road, i, m, ctx, stand) +
    `<figcaption><ul class="motorway__legend" aria-label="${esc(c.legend)}">${keysHtml(lang, m)}</ul>${i.you == null ? "" : youMapLegendHtml(lang, i.you)}` +
    note(stand) + note(c.schematic) + gapsHtml(lang, road, lines, i.junctions ?? []) + (m.unplaced === 0 ? "" : note(fill(c.notDrawn, { n: m.unplaced }))) +
    `<div class="motorway__mapsrc">${withEntryLink(lang, VG2500_CREDIT_DE)}${mapCreditsHtml(lang, i, m, ctx.drawn)}</div></figcaption>` +
    `</figure>`
  );
}

/** The credit lines of `r`'s attributions that `keep` admits, each family once, as the answer states them. */
const creditsOf = (lang: Lang, r: BlockRead, keep: (a: Attribution) => boolean): readonly string[] => creditLines(contextOf(lang, r), oncePerFamily(r.meta.attribution).filter(keep));
