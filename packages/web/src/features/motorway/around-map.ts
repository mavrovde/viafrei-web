/** The radius map of the around block: the line, the marks, the way to the road, the shields and the position, with its legend. */
import AROUND_COPY from "../../blocks/copy/motorway-around.json" with { type: "json" };
import { hatchedHtml } from "../../blocks/hatched-marks.js";
import { renderContext } from "../map/context.js";
import type { Pt } from "../map/geometry.js";
import { contextSources } from "../map/layers.js";
import { frameNum } from "../map/path.js";
import type { ShieldLink } from "../map/shields.js";
import { frameOf } from "../../blocks/state-map.js";
import { escQuoted } from "../../shared/html.js";
import { MOTORWAY_REGISTER, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { aroundDrawingOf, MARK } from "./around-map-view.js";
import { type AroundHow, type AroundView, COPY, fillCopy, junctionText } from "./around-words.js";
import type { Around, AroundItemKind } from "./around.js";

/** The IP approximation is an area of this radius, never a pin (the platform's `IP_AREA_M`). */
export const IP_AREA_KM = 5;

const r2 = (v: number): string => (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, "");

/** A circle as two exact half arcs (the platform's `circlePath`). */
const circle = (c: Pt, r: number): string => {
  const R = Math.round(r * 100) / 100;
  return `M${r2(c.x - R)} ${r2(c.y)}a${r2(R)} ${r2(R)} 0 1 0 ${r2(2 * R)} 0a${r2(R)} ${r2(R)} 0 1 0 ${r2(-2 * R)} 0Z`;
};

const dotsAt = (r1: (v: number) => string, ps: readonly Pt[]): string => ps.map((p) => `M${r1(p.x)} ${r1(p.y)}h0`).join("");

const kindIcon = (k: string): string => {
  const id = (AROUND_COPY.icons as Readonly<Record<string, string>>)[k];
  return id === undefined ? "" : `<svg class="mwi" aria-hidden="true" focusable="false"><use href="#${id}"/></svg>`;
};

const hasMotorwayPage = (road: string): boolean => MOTORWAY_REGISTER.includes(road);

/** The "you are here" mark: a pin with its ring and halo; the IP approximation an area. */
export function youMarkSvg(you: Pt, u: number, how: AroundHow, areaKm: number): string {
  if (how === "ip") return `<g class="mwa-you mwa-you--area"><path class="mwa-area" d="${circle(you, Math.max(areaKm, u * 2.5))}"/></g>`;
  return `<g class="mwa-you"><path class="mwa-halo" d="${circle(you, u * 4.5)}"/><path class="mwa-pin" d="${circle(you, u * 2.5)}" stroke-width="${frameNum(u)(u * 0.9)}"/></g>`;
}

/** The radius map's legend: its key, its words and its kind's icon per drawn mark class, in this order. */
const AROUND_KEYS: readonly { readonly kind: AroundItemKind; readonly key: string; readonly icon: string | null }[] = [
  { kind: "closure", key: "mw-key--closure", icon: "closures" },
  { kind: "jam", key: "mw-key--jam", icon: "jams" },
  { kind: "warning", key: "mw-key--msg", icon: "warnings" },
  { kind: "dwd", key: "mw-key--msg", icon: "weather" },
  { kind: "weather", key: "mw-key--weather", icon: "roadweather" },
  { kind: "roadworks", key: "mw-key--roadworks", icon: "roadworks" },
  { kind: "parking", key: "mw-key--parking", icon: "parking" },
  { kind: "service", key: "mw-key--service", icon: null },
  { kind: "charging", key: "mw-key--charging", icon: "charging" },
  { kind: "camera", key: "mw-key--camera", icon: "cameras" },
];

function aroundKeyText(lang: Lang, kind: AroundItemKind): string {
  const m = COPY[lang].map;
  const k = COPY[lang].around.kinds;
  switch (kind) {
    case "closure":
    case "roadworks":
    case "jam":
    case "parking":
    case "charging":
    case "camera":
    case "weather":
      return m[kind];
    case "warning":
    case "service":
    case "dwd":
      return k[kind];
    default:
      return "";
  }
}

/** The legend of the radius map: one entry per class the SVG draws (the line, then each mark kind in `AROUND_KEYS`). */
function aroundLegendHtml(lang: Lang, line: boolean, kinds: ReadonlySet<string>, streets = false): string {
  const m = COPY[lang].map;
  const li = [
    ...(line ? [`<li><span class="mw-key mw-key--line" aria-hidden="true"></span>${escQuoted(m.junction)}</li>`] : []),
    ...(streets ? [`<li><span class="mw-key mw-key--streets" aria-hidden="true"></span>${escQuoted(m.streets)}</li>`] : []),
    ...AROUND_KEYS.filter((x) => kinds.has(x.kind)).map((x) => `<li><span class="mw-key ${x.key}" aria-hidden="true"></span>${x.icon === null ? "" : kindIcon(x.icon)}${escQuoted(aroundKeyText(lang, x.kind))}</li>`),
  ];
  return li.length === 0 ? "" : `<ul class="motorway__legend mwa__keys" aria-label="${escQuoted(m.legend)}">${li.join("")}</ul>`;
}

/** The linked shields: one at each of this road's interchanges (and related contacts) in the answer, to the other road's page there. */
function shieldLinksOf(lang: Lang, a: Around): ShieldLink[] {
  const c = COPY[lang].crossings;
  const out: ShieldLink[] = [];
  for (const s of a.shields) {
    const j = a.junctions[s.j];
    if (j === undefined || !hasMotorwayPage(s.road)) continue;
    const href = `${motorwayPath(lang, s.road)}${s.segment === null ? "" : `/${s.segment}`}`;
    if (out.some((x) => x.href === href)) continue;
    const word = s.lamp === "grey" ? (s.asOf ? COPY[lang].stale : c.grey) : COPY[lang].ampelLamp[s.lamp];
    const plain = junctionText(lang, j);
    out.push({ road: s.road, at: frameOf(j.lat, j.lon), href, lamp: s.lamp, label: fillCopy(c.shield, { road: s.road, junction: plain, lamp: fillCopy(c.lamp, { lamp: word }) }) });
  }
  return out;
}

/** The drawing under the position, from the ground up; `ctx`: what stands around the road. */
function drawingHtml(a: Around, m: ReturnType<typeof aroundDrawingOf>, ctx: ReturnType<typeof renderContext>): string {
  const { u, way } = m;
  const r1 = frameNum(u);
  const dots = (ps: readonly Pt[]): string => dotsAt(r1, ps);
  const xy = (p: Pt): string => `${r1(p.x)} ${r1(p.y)}`;
  return [
    ctx.under,
    `<path class="mwa-radius" d="${circle(m.centre, a.radiusKm)}"/>`,
    m.runs.length === 0 ? "" : `<path class="mw-line" d="${m.runs.map((run) => `M${run.map(xy).join("L")}`).join("")}" stroke-width="${r1(u * 0.7)}"/>`,
    m.junctions.length === 0 ? "" : `<path class="mw-junctions" d="${dots(m.junctions)}" stroke-width="${r1(u * 0.35)}"/>`,
    ctx.over,
    ...[...m.marks].map(([kind, ps]) => `<path class="mwa-mark ${MARK[kind]}" d="${dots(ps)}" stroke-width="${r1(u * 1.4)}"/>${kind === "roadworks" ? hatchedHtml("mwa-hatch", dots(ps), u * 1.4) : ""}`),
    way === null
      ? ""
      : `<path class="mwa-way" d="M${xy(m.you)}L${xy(way.entry)}" stroke-width="${r1(u * 0.5)}" stroke-dasharray="${r1(u * 1.2)} ${r1(u * 0.8)}"/>` +
        `<path class="mwa-nearest" d="${dots([way.nearest])}" stroke-width="${r1(u * 1.2)}"/>` +
        `<path class="mwa-entry" d="${dots([way.entry])}" stroke-width="${r1(u * 1.8)}"/>` +
        `<text class="mwa-entry-t" x="${r1(way.entry.x + u * 1.5)}" y="${r1(way.entry.y + u * 0.6)}" font-size="${r1(u * 2)}" translate="no">${escQuoted(way.name)}</text>`,
  ].join("");
}

/**
 * The zoomed SVG: the context under everything, the line inside the frame, one mark per listed item, the radius, the
 * way on, and the position on top. `sources`: the register ids of what the SVG draws.
 */
export function aroundMapSvg(lang: Lang, a: Around, v: Pick<AroundView, "how">): { readonly svg: string; readonly sources: ReadonlySet<string>; readonly legend: string } {
  const c = COPY[lang].around;
  const m = aroundDrawingOf(lang, a);
  const { frame: vb, radiusKm } = a;
  const r1 = frameNum(m.u);
  const ctx = renderContext({
    vb,
    u: m.u,
    mode: "zoomed",
    radiusKm,
    road: a.road,
    context: a.context,
    vg250: a.vg250,
    avoid: m.avoid,
    shieldLinks: shieldLinksOf(lang, a),
    roadLink: (road) => (hasMotorwayPage(road) ? { href: motorwayPath(lang, road), label: fillCopy(COPY[lang].badge, { road }) } : null),
  });
  const registered = m.runs.length > 0 || m.junctions.length > 0 || m.marks.has("service") || m.way !== null;
  const drawing = drawingHtml(a, m, ctx);
  const you = youMarkSvg(m.you, m.u, v.how, Math.min(IP_AREA_KM, radiusKm));
  const linked = ctx.linkedShields !== "";
  const vars = { road: a.road, r: radiusKm };
  const svg =
    `<svg class="motorway__svg mwa__svg" viewBox="${r1(vb.x)} ${r1(vb.y)} ${r1(vb.w)} ${r1(vb.h)}" role="${linked ? "group" : "img"}" aria-labelledby="mwa-map-t mwa-map-d" preserveAspectRatio="xMidYMid meet">` +
    `<title id="mwa-map-t">${escQuoted(fillCopy(c.mapTitle, vars))}</title><desc id="mwa-map-d">${escQuoted(fillCopy(c.mapDesc, vars))}</desc>` +
    (linked ? `<g aria-hidden="true">${drawing}</g>${ctx.linkedShields}<g aria-hidden="true">${you}</g>` : drawing + you) +
    `</svg>`;
  return { svg, sources: new Set([...(registered ? ["bast_lcl"] : []), ...contextSources(ctx.drawn)]), legend: aroundLegendHtml(lang, m.runs.length > 0, new Set(m.marks.keys()), ctx.drawn.includes("mwc-streets")) };
}
