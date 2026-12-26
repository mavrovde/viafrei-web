/** The road's map (`mw-map-h`): the road's line, its junctions, the reports that carry a point and the service layers, each mark linked to its row. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, contextOf } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { familiesOfSituation, publishedHeadline } from "../../blocks/entry.js";
import { hatchedHtml } from "../../blocks/hatched-marks.js";
import { junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import { pathsOf } from "../../blocks/live-map.js";
import { contextSources, renderContext } from "../../blocks/map-context.js";
import { roadGaps, type RoadJunction } from "../../blocks/motorway-first.js";
import { aheadBehind, youMapLegendHtml, youMapSvg } from "../../blocks/motorway-you.js";
import { frameOf } from "../../blocks/state-map.js";
import { VG2500, VG2500_CREDIT_DE } from "../../generated/vg2500.js";
import type { Attribution } from "../../home/germany-now.js";
import { showsOriginal } from "../../i18n/original.js";
import { creditLines, oncePerFamily, summaryCredit } from "../../shared/credit-lines.js";
import { fillHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { withEntryLink } from "../../site/source-entry.js";
import { alteredLineOf, isWarningsFamily } from "../../site/summary-credit.js";
import type { PlacedReport } from "./junctions.js";
import { chainsOfPath, type FramePoint, networkOf, placeDelayLabels, pointBox, r1, radiusFrame, roadFrame, townsOf, warnedPath } from "./map-geometry.js";
import { type PointMark, pointMarks, type RoadMapInput, svgJunction, svgName } from "./map-layers.js";

type MarkKind = "closure" | "roadworks" | "jam";

const MARK_OF: Readonly<Record<PlacedReport["card"], MarkKind | null>> = { closures: "closure", roadworks: "roadworks", jams: "jam", warnings: null };

/** The register's line for our summary of the DWD warnings' areas ("Datenbasis: …, zusammengefasst"): the M25 marks' credit. */
const DWD_SUMMARY = alteredLineOf("dwd_warnings");

/** The credit of the warning marks: what they show, the summary line, the link to the source's entry and the notes the warnings' answer owes. */
export function marksCreditHtml(lang: Lang, shows: string, warnings: BlockRead | null): string {
  if (DWD_SUMMARY === null) return "";
  const by = warnings?.meta.attribution.find((a) => isWarningsFamily(a.family));
  return summaryCredit(lang, shows, DWD_SUMMARY, warnings === null || by === undefined ? null : { meta: warnings.meta, source: by });
}

export function roadMapHtml(lang: Lang, road: string, i: RoadMapInput, now: Date): string {
  const { lines, junctions, reports, cond } = i;
  if (lines === null) return "";
  const d = pathsOf(lines.data).get(road);
  if (d === undefined || d === "") return "";
  const c = BLOCKS_COPY[lang].mw.map;
  const js = junctions ?? [];
  const chains = chainsOfPath(d);
  const pts = chains.flat();
  const jp = js.map((j) => frameOf(j.lat, j.lon));
  // with a position the map is drawn in the radius's frame (0.11.7's `aroundBox`), else the road's own box
  const zoom = i.you == null ? null : radiusFrame(i.you);
  const vb = zoom ?? roadFrame(pts.length === 0 ? jp : pts);
  const u = Math.max(vb.w, vb.h) / 110;
  // in the radius's frame a point is drawn (and keyed in the legend) only where the frame shows it
  const shown = (p: FramePoint): boolean => zoom === null || (p.x >= zoom.x && p.x <= zoom.x + zoom.w && p.y >= zoom.y && p.y <= zoom.y + zoom.h);
  const marks = reports.flatMap((r) => {
    const k = MARK_OF[r.card];
    if (k === null || r.s.location === null) return [];
    const p = frameOf(r.s.location.lat, r.s.location.lon);
    return shown(p) ? [{ r, k, p }] : [];
  });
  const of = (k: MarkKind): typeof marks => marks.filter((m) => m.k === k);
  const dot = (p: { readonly x: number; readonly y: number }): string => `M${r1(p.x)} ${r1(p.y)}h0`;
  const first = jp[0];
  const last = jp.at(-1);
  const all0 = pointMarks(lang, i);
  const layer = { parking: all0.parking.filter((m) => shown(m.p)), charging: all0.charging.filter((m) => shown(m.p)), weather: all0.weather.filter((m) => shown(m.p)) };
  const warnD = warnedPath(chains, i.warnings, shown);
  // D13: with a direction the stretch ahead of the person and behind them shaded (off the road, cut at the entry)
  const cut = i.you == null ? null : i.you.entry !== null && !i.you.onRoad ? i.you.entry.j : i.you.anchor;
  const sides = i.you == null || cut === null ? null : aheadBehind(chains, frameOf(cut.lat, cut.lon), i.you.dir);
  const runsD = (runs: readonly (readonly FramePoint[])[]): string => runs.map((run) => `M${run.map((q) => `${r1(q.x)} ${r1(q.y)}`).join("L")}`).join("");
  const delays = placeDelayLabels(
    of("jam").flatMap((m) => (m.r.s.delayMin === null || m.r.s.delayMin <= 0 ? [] : [{ x: m.p.x, y: m.p.y, delayMin: m.r.s.delayMin }])),
    (m) => fill(BLOCKS_COPY[lang].mw.messages.delay, { m }),
    u,
  );
  const avoid = [...pts.map((p) => pointBox(p, u * 0.6)), ...marks.map((m) => pointBox(m.p, u * 1.2)), ...delays.map((l) => l.box)];
  // #984: the context (the Land names, the Großstädte of `getMapTowns`, the other motorways, the scale and the north
  // arrow), as 0.11.7's overview draws it (`renderContext`), its labels kept clear of the line and the marks
  const ctx = renderContext({ vb, u, mode: "overview", road, context: { towns: townsOf(i.towns), network: networkOf(lines, road) }, avoid });
  const dots = (cls: string, ms: readonly PointMark[], size: number): string[] => (ms.length === 0 ? [] : [`<path class="${cls}" d="${ms.map((m) => dot(m.p)).join("")}" stroke-width="${r1(u * size)}"/>`]);
  const parts = [
    `<path class="mw-land" d="${VG2500.outline}"/>`,
    `<path class="mw-borders" d="${VG2500.borders}"/>`,
    ctx.under,
    ...(sides === null || sides.behind.length === 0 ? [] : [`<path class="mw-behind" d="${runsD(sides.behind)}" stroke-width="${r1(u * 3)}"/>`]),
    ...(sides === null || sides.ahead.length === 0 ? [] : [`<path class="mw-ahead" d="${runsD(sides.ahead)}" stroke-width="${r1(u * 3)}"/>`]),
    // M25: the DWD mark on the line, under it
    ...(warnD === "" ? [] : [`<path class="mw-warn" d="${warnD}" stroke-width="${r1(u * 2.2)}"/>`]),
    `<path class="mw-line" d="${d}" stroke-width="${r1(u * 0.7)}"/>`,
    // F4b: each chain's two ends capped in the line's colour, so a break reads as one
    ...(chains.length === 0 ? [] : [`<path class="mw-ends" d="${chains.flatMap((ch) => [dot(ch[0]!), dot(ch.at(-1)!)]).join("")}" stroke-width="${r1(u * 1.3)}"/>`]),
    ...(jp.length === 0 ? [] : [`<path class="mw-junctions" d="${jp.map(dot).join("")}" stroke-width="${r1(u / 3)}"/>`]),
    ctx.over,
    // #891 (K1–K6): a ring on a drawn site's own point for what its publisher states present, under the site's dot
    ...layer.parking.flatMap((m) => (m.amen == null ? [] : [`<path class="mw-amen" d="${dot(m.p)}" stroke-width="${r1(u * 2)}"><title>${esc(m.amen)}</title></path>`])),
    ...dots("mw-parking", layer.parking, 0.8),
    ...dots("mw-charging", layer.charging, 0.7),
    ...dots("mw-weather", layer.weather, 0.8),
    ...(["roadworks", "jam", "closure"] as const).flatMap((k) => (of(k).length === 0 ? [] : [`<path class="mw-${k}" d="${of(k).map((m) => dot(m.p)).join("")}" stroke-width="${r1(u * 1.5)}"/>${k === "roadworks" ? hatchedHtml("mw-hatch", of(k).map((m) => dot(m.p)).join(""), u * 1.5) : ""}`])),
    ...(delays.length === 0 ? [] : [`<g class="mw-delay">${delays.map((l) => `<text x="${r1(l.x)}" y="${r1(l.y)}" font-size="${r1(u * 1.9)}">${esc(l.text)}</text>`).join("")}</g>`]),
  ];
  const word: Readonly<Record<MarkKind, string>> = { closure: c.closure, roadworks: c.roadworks, jam: c.jam };
  // a report's mark is named by its stretch in the page's words (#449), never by the publisher's German title; the German
  // page keeps the title; a report without its publisher's title is named by its stretch there too
  const markWhere = (s: PlacedReport["s"]): string => {
    const title = publishedHeadline(s);
    if (showsOriginal(lang) && title !== "") return ` · ${svgName(title)}`;
    const ends = [s.position?.junctionFrom ?? null, s.position?.junctionTo ?? null].filter((n): n is string => n !== null && n.trim() !== "");
    return ends.length === 0 ? "" : ` · ${[...new Set(ends)].map((n) => svgJunction(lang, n)).join(" – ")}`;
  };
  const linkOf = (anchor: string, label: string, p: { readonly x: number; readonly y: number }): string => `<a class="map-link" href="#${esc(anchor)}"><title>${label}</title><path class="map-hit" d="${dot(p)}"/></a>`;
  // the reports' links last: an SVG has no z-index, and a report's target must lie above a site's at the same spot
  // 2.4.8 (#1085 AC 2): every mark whose row this render holds links to it; a row the page does not render, no link
  const linkable = i.linkable ?? ((): boolean => true);
  const links = [...[...layer.parking, ...layer.charging, ...layer.weather].filter((m) => linkable(m.anchor)).map((m) => linkOf(m.anchor, m.label, m.p)), ...marks.filter((m) => linkable(m.r.anchor)).map((m) => linkOf(m.r.anchor, `${esc(word[m.k])}${markWhere(m.r.s)}`, m.p))];
  const stand = fill(c.stand, { t: berlinWhen(lang, atOf(cond), now) });
  const counted = (t: string, n: number): string => `${t} (${String(n)})`;
  const kinds = (["closure", "roadworks", "jam"] as const).filter((k) => of(k).length > 0);
  const countsDesc = kinds.map((k) => counted(word[k], of(k).length)).join(", ");
  const ja = js[0];
  const jb = js.at(-1);
  const countedPart = countsDesc === "" ? "" : " " + esc(countsDesc) + ".";
  const desc = first === undefined || last === undefined || ja === undefined || jb === undefined ? "" : `${fillHtml(c.desc, { a: svgJunction(lang, ja.name), b: svgJunction(lang, jb.name) }, { road })}${countedPart} ${esc(stand)}.`;
  const svg =
    `<svg class="motorway__svg" viewBox="${r1(vb.x)} ${r1(vb.y)} ${r1(vb.w)} ${r1(vb.h)}" role="${links.length > 0 ? "group" : "img"}" aria-labelledby="mw-map-t${desc === "" ? "" : " mw-map-d"}" preserveAspectRatio="xMidYMid meet">` +
    `<title id="mw-map-t">${esc(fill(c.title, { road }))}</title>` +
    (desc === "" ? "" : `<desc id="mw-map-d">${desc}</desc>`) +
    `<g id="mw-map-g">${parts.join("")}</g>` +
    (links.length === 0 ? "" : `<g class="map-links">${links.join("")}</g>`) +
    // the position last, above every mark and every mark's link (#1085 AC 2), outside the drawn group (the thumbnail's)
    (i.you == null ? "" : youMapSvg(i.you, u, frameOf, r1)) +
    `<text class="mw-stand" x="${r1(vb.x + u)}" y="${r1(vb.y + vb.h - u)}" font-size="${r1(u * 1.9)}">${esc(stand)}</text>` +
    `</svg>`;
  // the keys in today's tier order: the line, the reports, then the parking, the chargers and the stations
  const key = (cls: string, t: string): string => `<li><span class="mw-key mw-key--${cls}" aria-hidden="true"></span>${esc(t)}</li>`;
  const keys = [
    key("line", c.junction),
    ...kinds.map((k) => key(k, counted(word[k], of(k).length))),
    ...(warnD === "" ? [] : [key("warn", c.warning)]),
    ...(sides === null || sides.ahead.length === 0 ? [] : [key("ahead", BLOCKS_COPY[lang].mw.you.mapAhead)]),
    ...(sides === null || sides.behind.length === 0 ? [] : [key("behind", BLOCKS_COPY[lang].mw.you.mapBehind)]),
    ...(layer.parking.length === 0 ? [] : [key("parking", c.parking)]),
    ...(layer.parking.some((m) => m.amen != null) ? [key("amen", c.amenities)] : []),
    ...(layer.charging.length === 0 ? [] : [key("charging", c.charging)]),
    ...(layer.weather.length === 0 ? [] : [key("weather", c.weather)]),
  ];
  const notDrawn = reports.filter((r) => MARK_OF[r.card] !== null && r.s.location === null).length;
  // the sources of what is drawn: the base map, the lines' own line (the BASt LCL), the reports' publishers, and each
  // drawn layer's own publishers
  const drawnFamilies = new Set(marks.flatMap((m) => familiesOfSituation(m.r.s)));
  const layerCredits = (r: BlockRead | null | undefined, ms: readonly PointMark[], all = false): readonly string[] => (r === undefined || r === null || ms.length === 0 ? [] : creditsOf(lang, r, (a) => all || ms.some((m) => m.family === a.family)));
  const credits = [
    ...creditsOf(lang, lines, () => true),
    // the towns' GN250 line exactly when towns are drawn (M32)
    ...(i.towns == null || !ctx.drawn.includes("mwc-towns") ? [] : creditsOf(lang, i.towns, (a) => contextSources(ctx.drawn).includes(a.family))),
    ...creditsOf(lang, cond, (a) => drawnFamilies.has(a.family)),
    ...layerCredits(i.parking, layer.parking),
    ...layerCredits(i.charging, layer.charging),
    ...layerCredits(i.roadWeather, layer.weather, true),
    // the warning marks are our summary of the DWD's areas: its "Datenbasis: …, zusammengefasst" line, never its Quelle line
    ...(warnD === "" ? [] : [marksCreditHtml(lang, c.marksCredit, i.warnings ?? null)]),
  ]
    .filter((x, k, xs) => xs.indexOf(x) === k)
    .join("");
  // F4b (today's `gapsHtml`): each break of the line, named from the junctions on either side of it
  const gaps = roadGaps(lines, road, js);
  const gapName = (j: RoadJunction): string => junctionNameHtml(lang, wholeJunction(j));
  const gapsHtml = gaps.length === 0 ? "" : `<ul class="motorway__gaps">${gaps.map((g) => `<li>${esc(fill(c.gap, { a: "\u0000a", b: "\u0000b" })).replace("\u0000a", () => gapName(g.a)).replace("\u0000b", () => gapName(g.b))}</li>`).join("")}</ul>`;
  return (
    `<figure class="motorway__map" aria-labelledby="mw-map-h">` +
    `<h2 class="motorway__h2" id="mw-map-h">${esc(c.head)}</h2>` +
    svg +
    `<figcaption><ul class="motorway__legend" aria-label="${esc(c.legend)}">${keys.join("")}</ul>${i.you == null ? "" : youMapLegendHtml(lang, i.you)}<p class="motorway__note">${esc(stand)}</p><p class="motorway__note">${esc(c.schematic)}</p>${gapsHtml}` +
    (notDrawn === 0 ? "" : `<p class="motorway__note">${esc(fill(c.notDrawn, { n: notDrawn }))}</p>`) +
    `<div class="motorway__mapsrc"><p class="motorway__subhead">${esc(c.sources)}</p>${withEntryLink(lang, VG2500_CREDIT_DE)}${credits}</div></figcaption>` +
    `</figure>`
  );
}

/** The credit lines of `r`'s attributions that `keep` admits, each family once, as the answer states them. */
const creditsOf = (lang: Lang, r: BlockRead, keep: (a: Attribution) => boolean): readonly string[] => creditLines(contextOf(lang, r), oncePerFamily(r.meta.attribution).filter(keep));
