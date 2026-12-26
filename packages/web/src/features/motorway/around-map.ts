/** The radius map of the around block: the line, the marks, the way to the road, the shields and the position, with its legend. */
import AROUND_COPY from "../../blocks/copy/motorway-around.json" with { type: "json" };
import { hatchedHtml } from "../../blocks/hatched-marks.js";
import { clipPolyline, contextSources, frameNum, pointBox, type Pt, type Rect, renderContext, type ShieldLink } from "../../blocks/map-context.js";
import { frameOf } from "../../blocks/state-map.js";
import { escQuoted } from "../../shared/html.js";
import { MOTORWAY_REGISTER, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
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

/** The mark class of each kind; a message and a bridge are listed, never drawn. */
const MARK: Readonly<Record<AroundItemKind, string>> = {
  closure: "mw-closure",
  roadworks: "mw-roadworks",
  jam: "mw-jam",
  warning: "mwa-warning",
  parking: "mw-parking",
  charging: "mw-charging",
  service: "mwa-service",
  camera: "mw-camera",
  weather: "mw-weather",
  dwd: "mwa-dwd",
  message: "",
  bridge: "",
};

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

/**
 * The zoomed SVG: the context under everything, the line inside the frame, one mark per listed item, the radius, the
 * way on, and the position on top. `sources`: the register ids of what the SVG draws.
 */
export function aroundMapSvg(lang: Lang, a: Around, v: Pick<AroundView, "how">): { readonly svg: string; readonly sources: ReadonlySet<string>; readonly legend: string } {
  const c = COPY[lang].around;
  const vb = a.frame;
  const u = Math.max(vb.w, vb.h) / 110;
  const r1 = frameNum(u);
  const dots = (ps: readonly Pt[]): string => dotsAt(r1, ps);
  const sources = new Set<string>();
  const frame = { x0: vb.x, y0: vb.y, x1: vb.x + vb.w, y1: vb.y + vb.h };
  const inBox = (q: Pt, pad: number): boolean => q.x >= vb.x - pad && q.x <= vb.x + vb.w + pad && q.y >= vb.y - pad && q.y <= vb.y + vb.h + pad;
  const runs: string[] = [];
  const jPts: Pt[] = [];
  const linePts: Pt[] = [];
  for (const ch of a.line) {
    let run: Pt[] = [];
    const flush = (): void => {
      if (run.length > 1 && clipPolyline(run, frame).length > 0) runs.push(`M${run.map((z) => `${r1(z.x)} ${r1(z.y)}`).join("L")}`);
      run = [];
    };
    for (const p of ch) {
      const q = frameOf(p.lat, p.lon);
      if (inBox(q, 15)) {
        run.push(q);
        if (inBox(q, 0)) linePts.push(q);
        if (p.junction && inBox(q, 0)) jPts.push(q);
      } else flush();
    }
    flush();
  }
  if (runs.length > 0 || jPts.length > 0) sources.add("bast_lcl");
  const parts: string[] = [];
  const centre = frameOf(a.anchor.lat, a.anchor.lon);
  const ctxUnderAt = parts.length;
  parts.push("");
  parts.push(`<path class="mwa-radius" d="${circle(centre, a.radiusKm)}"/>`);
  if (runs.length > 0) parts.push(`<path class="mw-line" d="${runs.join("")}" stroke-width="${r1(u * 0.7)}"/>`);
  if (jPts.length > 0) parts.push(`<path class="mw-junctions" d="${dots(jPts)}" stroke-width="${r1(u * 0.35)}"/>`);
  const ctxOverAt = parts.length;
  parts.push("");
  const byKind = new Map<AroundItemKind, Pt[]>();
  for (const i of a.items) {
    if (MARK[i.kind] === "") continue;
    const q = frameOf(i.lat, i.lon);
    if (!inBox(q, 0)) continue;
    const l = byKind.get(i.kind) ?? [];
    l.push(q);
    byKind.set(i.kind, l);
  }
  for (const [kind, ps] of byKind) parts.push(`<path class="mwa-mark ${MARK[kind]}" d="${dots(ps)}" stroke-width="${r1(u * 1.4)}"/>${kind === "roadworks" ? hatchedHtml("mwa-hatch", dots(ps), u * 1.4) : ""}`);
  if (byKind.has("service")) sources.add("bast_lcl");
  const you = frameOf(a.at.lat, a.at.lon);
  const avoid: Rect[] = [...linePts.map((q) => pointBox(q, u * 0.6)), ...[...byKind.values()].flat().map((q) => pointBox(q, u * 1.2))];
  const entryJ = a.entry === null ? undefined : a.junctions[a.entry.j];
  if (!a.onRoad && entryJ !== undefined) {
    const e = frameOf(entryJ.lat, entryJ.lon);
    const n = frameOf(a.nearest.lat, a.nearest.lon);
    parts.push(`<path class="mwa-way" d="M${r1(you.x)} ${r1(you.y)}L${r1(e.x)} ${r1(e.y)}" stroke-width="${r1(u * 0.5)}" stroke-dasharray="${r1(u * 1.2)} ${r1(u * 0.8)}"/>`);
    parts.push(`<path class="mwa-nearest" d="${dots([n])}" stroke-width="${r1(u * 1.2)}"/>`);
    parts.push(`<path class="mwa-entry" d="${dots([e])}" stroke-width="${r1(u * 1.8)}"/>`);
    const name = junctionText(lang, entryJ);
    parts.push(`<text class="mwa-entry-t" x="${r1(e.x + u * 1.5)}" y="${r1(e.y + u * 0.6)}" font-size="${r1(u * 2)}" translate="no">${escQuoted(name)}</text>`);
    sources.add("bast_lcl");
    avoid.push(pointBox(e, u * 1.5), pointBox(n, u * 1.2), { x0: e.x + u * 1.2, y0: e.y - u * 1.8, x1: e.x + u * 1.8 + name.length * u * 1.2, y1: e.y + u * 1.2 });
  }
  const roadLink = (road: string): { readonly href: string; readonly label: string } | null => (hasMotorwayPage(road) ? { href: motorwayPath(lang, road), label: fillCopy(COPY[lang].badge, { road }) } : null);
  const ctx = renderContext({
    vb,
    u,
    mode: "zoomed",
    radiusKm: a.radiusKm,
    road: a.road,
    context: a.context,
    vg250: a.vg250,
    avoid,
    shieldLinks: shieldLinksOf(lang, a),
    roadLink,
  });
  parts[ctxUnderAt] = ctx.under;
  parts[ctxOverAt] = ctx.over;
  for (const id of contextSources(ctx.drawn)) sources.add(id);
  const youMark = youMarkSvg(you, u, v.how, Math.min(IP_AREA_KM, a.radiusKm));
  const body = ctx.linkedShields === "" ? parts.join("") + youMark : `<g aria-hidden="true">${parts.join("")}</g>${ctx.linkedShields}<g aria-hidden="true">${youMark}</g>`;
  const svg =
    `<svg class="motorway__svg mwa__svg" viewBox="${r1(vb.x)} ${r1(vb.y)} ${r1(vb.w)} ${r1(vb.h)}" role="${ctx.linkedShields === "" ? "img" : "group"}" aria-labelledby="mwa-map-t mwa-map-d" preserveAspectRatio="xMidYMid meet">` +
    `<title id="mwa-map-t">${escQuoted(fillCopy(c.mapTitle, { road: a.road, r: a.radiusKm }))}</title>` +
    `<desc id="mwa-map-d">${escQuoted(fillCopy(c.mapDesc, { road: a.road, r: a.radiusKm }))}</desc>` +
    body +
    `</svg>`;
  return { svg, sources, legend: aroundLegendHtml(lang, runs.length > 0, new Set(byKind.keys()), ctx.drawn.includes("mwc-streets")) };
}
