/** The context of one frame, drawn from what `layers.ts` admits: what stands under a map's own line, and what over it. */
import { escQuoted } from "../../shared/html.js";
import { type Box, clipPolyline, clipRing, inside, lengthOf, overlaps, type Pt, type Rect, rectOf, simplifyPts, within } from "./geometry.js";
import { CTX_CHAR_EM, type LabelAsk, OVERVIEW_LABELS_MAX, OVERVIEW_MIN_POPULATION, placeLabels, ZOOM_LABEL_RINGS, ZOOM_LABELS_MAX } from "./labels.js";
import { type BaseMap, type MapContext, type MapContextLayer, VG2500_BASE, VG2500_MIN_RADIUS_KM } from "./layers.js";
import { frameNum, parsePath, pathStep, relPath } from "./path.js";
import { STREETS_BYTES_OVERVIEW, STREETS_BYTES_ZOOMED, streetsSvg } from "./streets.js";

/** At most this many number shields of other motorways on one map (and never more than the label cap). */
const SHIELDS_MAX = 6;

/** The scale bar's length: the 1–2–5 step nearest below a fifth of the frame's width, in km. */
export function scaleKm(widthKm: number): number {
  const target = widthKm / 5;
  const p = 10 ** Math.floor(Math.log10(target));
  const m = target / p;
  return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
}

/** A km figure as the scale bar prints it (a tenth below 1 km). */
const kmText = (km: number): string => (km >= 1 ? String(km) : String(Math.round(km * 10) / 10));

type ContextAsk = {
  /** The frame (the SVG's view box), km in the asset's frame. */
  readonly vb: Box;
  /** The map's mark unit (`max(w, h) / 110`). */
  readonly u: number;
  /** "zoomed": the around map (VG2500 only from `VG2500_MIN_RADIUS_KM`); "overview": the motorway's own map. */
  readonly mode: "zoomed" | "overview";
  /** The zoomed map's radius, km (VG2500's gate). */
  readonly radiusKm?: number;
  /** The page's own motorway: never drawn as context (it is the route line). */
  readonly road: string;
  readonly context: MapContext | null;
  readonly base?: BaseMap;
  /** the small-radius borders by kind, as the answer carries them (frame km); cut to the frame here again. */
  readonly vg250?: readonly { readonly kind: string; readonly runs: readonly (readonly Pt[])[] }[];
  /** Boxes the labels keep clear of: the event and item marks, the route line's points — never the person's position. */
  readonly avoid?: readonly Rect[];
  /** Drop the frame fill (the overview has its own ground, the VG2500 outline). */
  readonly fill?: boolean;
  /**
   * the shields that are LINKS at a point of this road — each Kreuz or Dreieck (and each related motorway's
   * contact) in the frame, to the other motorway's page there, with that page's lamp. Placed before every other shield.
   */
  readonly shieldLinks?: readonly ShieldLink[];
  /**
   * a plain shield's road page (href and accessible name). Given, EVERY shield of the map is a link — a road
   * without a page gets no shield — and they are drawn in the reachable `mwc-links` group; absent, the shields stay
   * decorative (`mwc-shields`, aria-hidden), as on the overview.
   */
  readonly roadLink?: (road: string) => { readonly href: string; readonly label: string } | null;
};

/** one linked shield — the other road's number at `at`, to `href`, named `label`, with its lamp's colour. */
export type ShieldLink = { readonly road: string; readonly at: Pt; readonly href: string; readonly label: string; readonly lamp: "red" | "yellow" | "green" | "grey" };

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

/**
 * One context group. `names`: it carries proper names (towns, Länder, road numbers), which a browser's translator must
 * leave alone — `translate="no"`, as the page marks every name.
 */
const g = (cls: MapContextLayer, body: string, decorative = true, names = false): string =>
  `<g class="${cls}"${decorative ? ' aria-hidden="true"' : ""}${names ? ' translate="no"' : ""}>${body}</g>`;

/**
 * The context of one frame. Every element is cut to the frame here, per request, from the national `MapContext`; the
 * caller emits `under` before its route line and `over` after it, and credits `contextSources(drawn)`.
 */
export function renderContext(ask: ContextAsk): ContextRender {
  const { vb, u, mode } = ask;
  const r1 = frameNum(u);
  const base = ask.base ?? VG2500_BASE;
  const frame = rectOf(vb);
  const drawn: MapContextLayer[] = [];
  const under: string[] = [];
  const over: string[] = [];
  const taken: Rect[] = [...(ask.avoid ?? [])];
  const step = pathStep(vb);
  const vgOk = mode === "overview" || (ask.radiusKm ?? 0) >= VG2500_MIN_RADIUS_KM;
  const add = (layer: MapContextLayer, where: string[], body: string, decorative = true, names = false): void => {
    if (body === "") return;
    where.push(g(layer, body, decorative, names));
    drawn.push(layer);
  };

  // 1. The ground. Zoomed: a square of our own fill below VG2500's radius; from it, the land as the asset's outline cut
  // to the frame (VG2500 data, credited). The overview keeps its own VG2500 ground (`mw-land`) and adds no fill.
  if (mode === "zoomed") {
    if (!vgOk) {
      if (ask.fill !== false) add("mwc-fill", under, `<rect x="${r1(vb.x)}" y="${r1(vb.y)}" width="${r1(vb.w)}" height="${r1(vb.h)}"/>`);
      // (M33): under VG2500's radius, VG250's border lines — the national border, the Land and the Kreis borders,
      // each kind one path of its own class — at a hundredth of a km, cut to the frame and credited when drawn.
      const runs = (ask.vg250 ?? []).map((x) => ({ kind: x.kind, runs: x.runs.flatMap((r) => clipPolyline(r, frame)) })).filter((x) => x.runs.length > 0);
      add("mwc-vg250", under, runs.map((x) => `<path class="mwc-vg250--${x.kind}" d="${relPath(x.runs.map((r) => simplifyPts(r, Math.max(vb.w, vb.h) / 1000)), 0.01)}"/>`).join(""));
    } else {
      const rings = parsePath(base.outline)
        .filter((r) => r.closed)
        .map((r) => clipRing(r.pts, frame))
        .filter((r) => r.length >= 3);
      add("mwc-land", under, rings.length === 0 ? "" : `<path d="${relPath(rings, 0.1, true)}"/>`);
      const arcs = parsePath(base.borders).flatMap((a) => clipPolyline(a.pts, frame));
      add("mwc-borders", under, arcs.length === 0 ? "" : `<path d="${relPath(arcs, 0.1)}"/>`);
    }
  }

  // 1b. the streets (OpenStreetMap), on the ground and under everything else — this frame's own, if read.
  const st = streetsSvg(ask.context?.streets, frame, u, mode === "overview" ? STREETS_BYTES_OVERVIEW : STREETS_BYTES_ZOOMED);
  add("mwc-streets", under, st.svg);

  // 2. The other motorways: the LCL chains cut to the frame, thin and grey under the route line.
  const roads: { road: string; runs: Pt[][] }[] = [];
  const tol = mode === "overview" ? Math.max(vb.w, vb.h) / 300 : Math.max(vb.w, vb.h) / 800;
  for (const [road, chains] of ask.context?.network ?? new Map<string, readonly (readonly Pt[])[]>()) {
    if (road === ask.road) continue;
    const runs = chains.flatMap((ch) => clipPolyline(ch, frame)).map((r) => simplifyPts(r, tol));
    if (runs.length > 0) roads.push({ road, runs });
  }
  roads.sort((a, b) => (a.road < b.road ? -1 : a.road > b.road ? 1 : 0));
  const roadD = relPath(roads.flatMap((x) => x.runs), step);
  add("mwc-roads", under, roadD === "" ? "" : `<path d="${roadD}" stroke-width="${r1(u * (mode === "overview" ? 0.35 : 0.45))}"/>`);

  // 3. The scale bar (bottom left) and the north arrow (top left): ours, placed first so no label covers them.
  const km = scaleKm(vb.w);
  const sx = vb.x + u * 2.5;
  const sy = vb.y + vb.h - u * 2.5;
  const tick = u * 0.9;
  const fs = u * 1.6;
  add(
    "mwc-scale",
    over,
    `<path d="M${r1(sx)} ${r1(sy - tick)}v${r1(tick)}h${r1(km)}v${r1(-tick)}"/><text x="${r1(sx)}" y="${r1(sy - tick - u * 0.5)}" font-size="${r1(fs)}">${kmText(km)} km</text>`,
  );
  taken.push({ x0: sx - u, y0: sy - tick - u * 0.5 - fs * 1.3, x1: sx + Math.max(km, 6 * fs * CTX_CHAR_EM) + u, y1: sy + u });
  const nx = vb.x + u * 3;
  const ny = vb.y + u * 3.5;
  add("mwc-north", over, `<path d="M${r1(nx)} ${r1(ny - u * 2)}L${r1(nx + u)} ${r1(ny + u)}L${r1(nx)} ${r1(ny + u * 0.3)}L${r1(nx - u)} ${r1(ny + u)}Z"/>`);
  taken.push({ x0: nx - u * 1.5, y0: ny - u * 2.5, x1: nx + u * 1.5, y1: ny + u * 1.5 });

  // One cap over every context label (M32): the shields first, the Land names and the towns share what is left.
  const cap = mode === "overview" ? OVERVIEW_LABELS_MAX : ZOOM_LABELS_MAX;
  // 4. The shields of the other motorways: the LCL road number only, at the middle of its longest run in the frame.
  const shieldSize = u * (mode === "overview" ? 1.4 : 1.6);
  const shields: string[] = [];
  const linked: string[] = [];
  const shieldCap = Math.min(SHIELDS_MAX, cap);
  const boxAt = (p: Pt, w: number, h: number): Rect => ({ x0: p.x - w / 2, y0: p.y - h / 2, x1: p.x + w / 2, y1: p.y + h / 2 });
  /** One shield's markup at `p`: its box, (a lamp dot,) the number. */
  const shieldSvg = (road: string, p: Pt, w: number, h: number, lamp: ShieldLink["lamp"] | null): string => {
    const b = boxAt(p, w, h);
    const dot = lamp === null ? "" : `<circle class="mwc-lamp mwc-lamp--${lamp}" cx="${r1(b.x0 + shieldSize * 0.55)}" cy="${r1(p.y)}" r="${r1(shieldSize * 0.3)}"/>`;
    const tx = lamp === null ? p.x : p.x + shieldSize * 0.45;
    return `<rect x="${r1(b.x0)}" y="${r1(b.y0)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(shieldSize * 0.3)}"/>${dot}<text x="${r1(tx)}" y="${r1(p.y + shieldSize * 0.36)}" font-size="${r1(shieldSize)}">${escQuoted(road)}</text>`;
  };
  const anchor = (href: string, label: string, body: string): string => `<a href="${escQuoted(href)}" aria-label="${escQuoted(label)}">${body}</a>`;
  // the shields at this road's own interchanges (and related contacts) first, each a link beside its point
  const linkedRoads = new Set<string>();
  for (const l of mode === "overview" ? [] : (ask.shieldLinks ?? [])) {
    if (shields.length + linked.length >= shieldCap) break;
    if (!inside(l.at, frame)) continue;
    const w = ([...l.road].length * CTX_CHAR_EM + 0.8 + 0.9) * shieldSize;
    const h = shieldSize * 1.35;
    // beside its point: the eight spots around it, then two wider rings (a junction where several roads meet is crowded)
    const spots = [1, 2, 3].flatMap((k) => ([[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const).map(([dx, dy]) => [dx * k, dy * k] as const));
    for (const [dx, dy] of spots) {
      const p = { x: l.at.x + dx * (w / 2 + u * 0.8), y: l.at.y + dy * (h / 2 + u * 0.8) };
      const b = boxAt(p, w, h);
      if (!within(b, frame) || taken.some((t) => overlaps(t, b))) continue;
      taken.push(b);
      linked.push(anchor(l.href, l.label, shieldSvg(l.road, p, w, h, l.lamp)));
      linkedRoads.add(l.road);
      break;
    }
  }
  const longestOf = (runs: readonly Pt[][]): Pt[] => runs.reduce((m, r) => (lengthOf(r) > lengthOf(m) ? r : m), [] as Pt[]);
  // the roads with the most of themselves in the frame first, then by number (a stable order)
  const byLength = mode === "overview" ? [] : roads.map((x) => ({ road: x.road, longest: longestOf(x.runs) })).sort((a, b) => lengthOf(b.longest) - lengthOf(a.longest));
  for (const { road, longest } of byLength) {
    if (shields.length + linked.length >= shieldCap) break;
    // a road already linked at its interchange gets no second shield; with links, a road without a page gets none
    if (linkedRoads.has(road)) continue;
    const to = ask.roadLink === undefined ? null : ask.roadLink(road);
    if (ask.roadLink !== undefined && to === null) continue;
    const total = lengthOf(longest);
    for (const share of [0.5, 0.3, 0.7]) {
      let left = total * share;
      let p = longest[0]!;
      for (let i = 1; i < longest.length; i += 1) {
        const seg = Math.hypot(longest[i]!.x - longest[i - 1]!.x, longest[i]!.y - longest[i - 1]!.y);
        if (seg >= left) {
          const t = seg === 0 ? 0 : left / seg;
          p = { x: longest[i - 1]!.x + (longest[i]!.x - longest[i - 1]!.x) * t, y: longest[i - 1]!.y + (longest[i]!.y - longest[i - 1]!.y) * t };
          break;
        }
        left -= seg;
      }
      const w = ([...road].length * CTX_CHAR_EM + 0.8) * shieldSize;
      const h = shieldSize * 1.35;
      const box: Rect = { x0: p.x - w / 2, y0: p.y - h / 2, x1: p.x + w / 2, y1: p.y + h / 2 };
      if (!within(box, frame) || taken.some((t) => overlaps(t, box))) continue;
      taken.push(box);
      const body = shieldSvg(road, p, w, h, null);
      if (to === null) shields.push(body);
      else linked.push(anchor(to.href, to.label, body));
      break;
    }
  }
  add("mwc-shields", over, shields.join(""), true, true);
  // the linked shields: a group a reader reaches (never aria-hidden), handed back apart for the caller to place
  const links: string[] = [];
  add("mwc-links", links, linked.join(""), false, true);

  // 5. Place labels under one cap: the Land names first (VG2500, where allowed), then the towns by population.
  const landSize = u * (mode === "overview" ? 1.7 : 1.8);
  const landAsks: LabelAsk[] = [];
  const lands = base.lands ?? [];
  if (vgOk && lands.length > 0) {
    if (mode === "overview") {
      for (const l of lands) if (inside(l, frame)) landAsks.push({ x: l.x, y: l.y, text: l.name, size: landSize, dot: false });
    } else {
      // Zoomed: where a border crosses the frame, each Land's name on its own side of it.
      const sides = base.borderLands ?? [];
      const seen = new Set<number>();
      parsePath(base.borders).forEach((arc, i) => {
        const pair = sides[i];
        if (pair === undefined) return;
        for (const run of clipPolyline(arc.pts, frame)) {
          if (lengthOf(run) < Math.min(vb.w, vb.h) * 0.2) continue;
          const mid = Math.floor(run.length / 2);
          const a = run[Math.max(0, mid - 1)]!;
          const b = run[Math.min(run.length - 1, mid)]!;
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          // the left normal of the arc's direction (y south): the build script's own convention
          const n = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
          const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          for (const [k, sgn] of [[pair[0], 1], [pair[1], -1]] as const) {
            if (k < 0 || seen.has(k) || lands[k] === undefined) continue;
            seen.add(k);
            // clear of the border by a gap plus half the name's extent along the normal, so the two names never meet
            const w = [...lands[k].name].length * landSize * CTX_CHAR_EM;
            const off = landSize * 1.2 + Math.abs(n.x) * (w / 2) + Math.abs(n.y) * landSize * 0.6;
            landAsks.push({ x: m.x + n.x * off * sgn, y: m.y + n.y * off * sgn + landSize * 0.35, text: lands[k].name, size: landSize, dot: false });
          }
        }
      });
    }
  }
  const landPlaced = placeLabels(landAsks, rectOf(vb, u * 0.5), taken, cap - shields.length - linked.length);
  add("mwc-lands", over, landPlaced.map((l) => `<text x="${r1(l.x)}" y="${r1(l.y)}" font-size="${r1(l.size)}">${escQuoted(l.text)}</text>`).join(""), false, true);

  const townSize = u * (mode === "overview" ? 1.6 : 1.9);
  const minPop = mode === "overview" ? OVERVIEW_MIN_POPULATION : 0;
  const townAsks: LabelAsk[] = [];
  for (const t of ask.context?.towns ?? []) {
    if (t.pop < minPop) break; // largest first: nothing after this one qualifies
    if (!inside(t, rectOf(vb, u))) continue;
    townAsks.push({ x: t.x, y: t.y, text: t.name, size: townSize, dot: true });
    if (townAsks.length >= 400) break; // a bound on the work, far above any cap
  }
  const towns = placeLabels(townAsks, rectOf(vb, u * 0.5), taken, cap - shields.length - linked.length - landPlaced.length, mode === "zoomed" ? ZOOM_LABEL_RINGS : [1]);
  add(
    "mwc-towns",
    over,
    towns.length === 0
      ? ""
      : `<path d="${towns.map((t) => `M${r1(t.at.x)} ${r1(t.at.y)}h0`).join("")}" stroke-width="${r1(townSize * 0.42)}"/>` +
          towns.map((t) => `<text x="${r1(t.x)}" y="${r1(t.y)}" font-size="${r1(t.size)}"${t.anchor === "start" ? "" : ` text-anchor="${t.anchor}"`}>${escQuoted(t.text)}</text>`).join(""),
    false,
    true,
  );
  return { under: under.join(""), over: over.join(""), drawn, labels: shields.length + linked.length + landPlaced.length + towns.length, linkedShields: links.join("") };
}
