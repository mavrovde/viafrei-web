/** The context of one frame, drawn from what `layers.ts` admits: what stands under a map's own line, and what over it. */
import { escQuoted } from "../../shared/html.js";
import { type Box, rectOf } from "./geometry.js";
import type { PlacedLabel } from "./labels.js";
import type { MapContextLayer } from "./layers.js";
import { frameNum, pathStep, relPath } from "./path.js";
import { northArrow, scaleBar } from "./scale.js";
import { type Shield, shieldBox } from "./shields.js";
import { STREETS_BYTES_OVERVIEW, STREETS_BYTES_ZOOMED, streetsSvg } from "./streets.js";
import { type ContextAsk, contextOf } from "./view.js";

/** What the context adds to an SVG: the parts under the route line, the parts over it, and the groups drawn. */
type ContextRender = {
  /** Fill, land, borders, the other motorways: drawn before the route line. */
  readonly under: string;
  /** Shields, towns, Land names, the scale and the north arrow: after the line, before the marks. */
  readonly over: string;
  /** Each context group drawn (non-empty), in drawing order. */
  readonly drawn: readonly MapContextLayer[];
  /** The context labels placed (shields, Land names and towns), for the caps and the tests. */
  readonly labels: number;
  /**
   * the linked shields (`mwc-links`), apart from `over` — the caller draws them where a reader reaches them, outside
   * any aria-hidden group, before its own topmost mark. "" when none.
   */
  readonly linkedShields: string;
};

type Num = (v: number) => string;

/**
 * One context group; an empty one is not drawn. `reached`: a reader meets it (the rest is decoration, aria-hidden).
 * `names`: it carries proper names (towns, Länder, road numbers), which a browser's translator must leave alone —
 * `translate="no"`, as the page marks every name.
 */
type Group = { readonly layer: MapContextLayer; readonly body: string; readonly reached?: true; readonly names?: true };
const groupsSvg = (groups: readonly Group[]): string =>
  groups.map((x) => (x.body === "" ? "" : `<g class="${x.layer}"${x.reached === true ? "" : ' aria-hidden="true"'}${x.names === true ? ' translate="no"' : ""}>${x.body}</g>`)).join("");

function groundGroups(ground: ReturnType<typeof contextOf>["ground"], vb: Box, n: Num): readonly Group[] {
  if (ground === null) return [];
  if (ground.by === "vg250") {
    return [
      { layer: "mwc-fill", body: ground.filled ? `<rect x="${n(vb.x)}" y="${n(vb.y)}" width="${n(vb.w)}" height="${n(vb.h)}"/>` : "" },
      { layer: "mwc-vg250", body: ground.borders.map((x) => `<path class="mwc-vg250--${x.kind}" d="${relPath(x.runs, 0.01)}"/>`).join("") },
    ];
  }
  return [
    { layer: "mwc-land", body: ground.land.length === 0 ? "" : `<path d="${relPath(ground.land, 0.1, true)}"/>` },
    { layer: "mwc-borders", body: ground.borders.length === 0 ? "" : `<path d="${relPath(ground.borders, 0.1)}"/>` },
  ];
}

/** One shield: its box, (a lamp dot,) the number, in its link when it has one. */
function shieldSvg(s: Shield, size: number, n: Num): string {
  const { at } = s;
  const b = shieldBox(at, s.w, s.h);
  const dot = s.lamp === null ? "" : `<circle class="mwc-lamp mwc-lamp--${s.lamp}" cx="${n(b.x0 + size * 0.55)}" cy="${n(at.y)}" r="${n(size * 0.3)}"/>`;
  const x = s.lamp === null ? at.x : at.x + size * 0.45;
  const body = `<rect x="${n(b.x0)}" y="${n(b.y0)}" width="${n(s.w)}" height="${n(s.h)}" rx="${n(size * 0.3)}"/>${dot}<text x="${n(x)}" y="${n(at.y + size * 0.36)}" font-size="${n(size)}">${escQuoted(s.road)}</text>`;
  return s.to === null ? body : `<a href="${escQuoted(s.to.href)}" aria-label="${escQuoted(s.to.label)}">${body}</a>`;
}

const labelSvg = (l: PlacedLabel, n: Num): string => `<text x="${n(l.x)}" y="${n(l.y)}" font-size="${n(l.size)}"${l.anchor === "start" ? "" : ` text-anchor="${l.anchor}"`}>${escQuoted(l.text)}</text>`;
/** The Land names: centred by the stylesheet (`mwc-lands`), so no name says its anchor. */
const landsSvg = (lands: readonly PlacedLabel[], n: Num): string => lands.map((l) => labelSvg({ ...l, anchor: "start" }, n)).join("");
const townsSvg = (towns: readonly PlacedLabel[], size: number, n: Num): string =>
  towns.length === 0 ? "" : `<path d="${towns.map((t) => `M${n(t.at.x)} ${n(t.at.y)}h0`).join("")}" stroke-width="${n(size * 0.42)}"/>${towns.map((t) => labelSvg(t, n)).join("")}`;

/**
 * The context of one frame. Every element is cut to the frame per request, from the national `MapContext`; the caller
 * emits `under` before its route line and `over` after it, and credits `contextSources(drawn)`.
 */
export function renderContext(ask: ContextAsk): ContextRender {
  const { vb, u } = ask;
  const overview = ask.mode === "overview";
  const n = frameNum(u);
  const [scale, north] = [scaleBar(vb, u, n), northArrow(vb, u, n)];
  const v = contextOf(ask, [scale.box, north.box]);
  const roads = relPath(v.roads.flatMap((x) => x.runs), pathStep(vb));
  const shields = (linked: boolean): string => v.shields.filter((s) => (s.to !== null) === linked).map((s) => shieldSvg(s, v.shieldSize, n)).join("");
  const under: readonly Group[] = [
    ...groundGroups(v.ground, vb, n),
    // the streets (OpenStreetMap), on the ground and under everything else — this frame's own, if read
    { layer: "mwc-streets", body: streetsSvg(ask.context?.streets, rectOf(vb), u, overview ? STREETS_BYTES_OVERVIEW : STREETS_BYTES_ZOOMED).svg },
    // thin and grey under the route line
    { layer: "mwc-roads", body: roads === "" ? "" : `<path d="${roads}" stroke-width="${n(u * (overview ? 0.35 : 0.45))}"/>` },
  ];
  const ours: readonly Group[] = [{ layer: "mwc-scale", body: scale.svg }, { layer: "mwc-north", body: north.svg }, { layer: "mwc-shields", body: shields(false), names: true }];
  const shieldLinks: readonly Group[] = [{ layer: "mwc-links", body: shields(true), reached: true, names: true }];
  const names: readonly Group[] = [
    { layer: "mwc-lands", body: landsSvg(v.lands, n), reached: true, names: true },
    { layer: "mwc-towns", body: townsSvg(v.towns, v.townSize, n), reached: true, names: true },
  ];
  return {
    under: groupsSvg(under),
    over: groupsSvg([...ours, ...names]),
    drawn: [...under, ...ours, ...shieldLinks, ...names].filter((x) => x.body !== "").map((x) => x.layer),
    labels: v.shields.length + v.lands.length + v.towns.length,
    linkedShields: groupsSvg(shieldLinks),
  };
}
