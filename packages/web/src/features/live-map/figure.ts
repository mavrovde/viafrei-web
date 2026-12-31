/**
 * THE live map's figure: complete without a script. The base, every road in the frame a path inside a link to its page,
 * the hot ones (a closure or a jam) drawn again on top by reference, the legend and the credit lines of what is drawn.
 */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { VG2500 } from "../../generated/vg2500.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import type { Box } from "../map/geometry.js";
import { oneDecimal } from "../map/path.js";
import { liveBarHtml, liveLegendHtml } from "./controls.js";
import { sourcesLineHtml } from "../../lib/sources-line.js";
import { baseCredit, creditsOfRead } from "./credits.js";
import { pathInFrame } from "./frame.js";
import { pathsOf } from "./lines.js";
import { type MapRoad, roadsOnMap } from "./roads.js";
import { LIVE_MAP_INDEX_ID, MAP_HOT_W, MAP_LINE_W } from "./rules.js";

/** The live map's reads: the lines (the figure stands or falls with them) and the states (null: not read, the lines coloured by nothing, which the legend says). */
export type LiveMapReads = { readonly lines: BlockRead; readonly states: BlockRead | null };

/**
 * Where a figure stands: its id, its frame (null: Germany), its title, whether it carries its own heading; `order`: the
 * roads as the list beside the figure has them (the index's rows), which its lines and so its Tab order follow, a road
 * the list lacks after them by number.
 */
type LiveMapPlace = { readonly id: string; readonly frame: Box | null; readonly title: string; readonly heading: boolean; readonly order?: readonly string[] };

const isHot = (r: MapRoad): boolean => r.state === "closure" || r.state === "jam";

/** The roads in the order of the list beside the map. */
export function inListOrder(roads: readonly MapRoad[], order: readonly string[]): readonly MapRoad[] {
  const rank = (road: string): number => (order.includes(road) ? order.indexOf(road) : order.length);
  return [...roads].sort((a, b) => rank(a.road) - rank(b.road));
}

/** A cropped map is drawn finer: the share of a stroke's width it keeps. */
export const strokeShare = (f: Box | null): number => (f === null ? 1 : Math.sqrt(Math.min(1, f.w / VG2500.width)));

/** The ids of the figure's title, description, group and heading. */
function partIds(id: string): Readonly<Record<"t" | "d" | "g" | "h", string>> {
  const of = id === LIVE_MAP_INDEX_ID ? "mw-ov" : id;
  return { t: `${of}-t`, d: `${of}-d`, g: `${of}-g`, h: `${of}-h` };
}

function svgHtml(lang: Lang, at: LiveMapPlace, roads: readonly MapRoad[], paths: ReadonlyMap<string, string>): string {
  const ids = partIds(at.id);
  const f = at.frame ?? { x: 0, y: 0, w: VG2500.width, h: VG2500.height };
  const viewBox = [f.x, f.y, f.w, f.h].map((n) => (at.frame === null ? String(n) : oneDecimal(n))).join(" ");
  const width = (w: number): string => oneDecimal(w * strokeShare(at.frame));
  const pathId = (road: string): string => `${at.id}-${road.replace(/[^A-Za-z0-9]/gu, "")}`;
  const lines = roads.map((r) => `<a href="${esc(motorwayPath(lang, r.road))}" aria-label="${esc(r.label)}"><path id="${pathId(r.road)}" d="${paths.get(r.road) ?? ""}"/></a>`).join("");
  const hot = roads.filter(isHot).map((r) => `<use href="#${pathId(r.road)}"/>`).join("");
  return (
    `<svg class="motorway__svg motorway-overview__svg" viewBox="${viewBox}" role="group" aria-labelledby="${ids.t}" aria-describedby="${ids.d}" preserveAspectRatio="xMidYMid meet">` +
    `<title id="${ids.t}">${esc(at.title)}</title><desc id="${ids.d}">${esc(BLOCKS_COPY[lang].lmap.mapDesc)}</desc>` +
    `<g id="${ids.g}"><path class="mw-land" d="${VG2500.outline}"/><path class="mw-borders" d="${VG2500.borders}"/>` +
    `<g class="mw-line lmap__roads" stroke-width="${width(MAP_LINE_W)}">${lines}</g>` +
    `<g class="mw-hot lmap__hot" stroke-width="${width(MAP_HOT_W)}">${hot}</g>` +
    `</g></svg>`
  );
}

/** The figure; "" when no road is drawn. */
export function liveMapHtml(lang: Lang, x: LiveMapReads, at: LiveMapPlace): string {
  const paths = pathsOf(x.lines.data);
  const { frame } = at;
  const drawn = [...paths].filter(([, d]) => frame === null || pathInFrame(d, frame)).map(([road]) => road);
  if (drawn.length === 0) return "";
  const t = BLOCKS_COPY[lang].lmap;
  const ids = partIds(at.id);
  const roads = inListOrder(roadsOnMap(lang, drawn, x.states?.data), at.order ?? []);
  const hot = roads.some(isHot);
  const key = `<li><span class="mw-key mw-key--line" aria-hidden="true"></span>${esc(t.mapLine)}</li>`;
  // without the states no road is hot, which is not "no closure and no jam": the key says so
  const unread = x.states === null ? `: ${esc(BLOCKS_COPY[lang].mw.cards.unread)}` : "";
  const hotKey = hot || unread !== "" ? `<li><span class="mw-key mw-key--hot" aria-hidden="true"></span>${esc(t.mapHot)}${unread}</li>` : "";
  const credits = baseCredit(lang) + creditsOfRead(lang, x.lines) + (hot ? creditsOfRead(lang, x.states, x.lines) : "");
  return (
    `<figure class="motorway__map motorway-overview lmap" id="${at.id}" aria-labelledby="${at.heading ? ids.h : ids.t}"${frame === null ? "" : ` data-gw="${String(VG2500.width)}"`}>` +
    (at.heading ? `<h2 class="motorway__h2" id="${ids.h}">${esc(t.mapHead)}</h2>` : "") +
    liveBarHtml(lang) +
    `<div class="lmap__view">${svgHtml(lang, at, roads, paths)}<p class="lmap__tip" aria-hidden="true" hidden></p></div>` +
    `<figcaption><ul class="motorway__legend">${key}${hotKey}</ul>${liveLegendHtml(lang)}<div class="motorway__mapsrc">${sourcesLineHtml(lang, credits)}</div><ul class="lmap__twin" hidden></ul><div class="lmap__sasrc" hidden></div></figcaption></figure>`
  );
}

/** Whether a page's part carries a live map, whatever its id, so its page declares the script and the middleware writes the nonce. */
export const hasLiveMap = (html: string): boolean => html.includes('<figure class="motorway__map motorway-overview lmap" id="lmap');
