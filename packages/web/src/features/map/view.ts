/** What stands around a map's own line, cut to its frame: the ground, the other motorways, and every label with its place. Nothing is printed here. */
import { type Box, clipPolyline, clipRing, type Pt, type Rect, rectOf, simplifyPts } from "./geometry.js";
import { OVERVIEW_LABELS_MAX, OVERVIEW_MIN_POPULATION, type PlacedLabel, placeLabels, ZOOM_LABEL_RINGS, ZOOM_LABELS_MAX } from "./labels.js";
import { type BaseMap, type MapContext, VG2500_BASE, VG2500_MIN_RADIUS_KM } from "./layers.js";
import { landsAtBorders, landsInFrame, townsInFrame } from "./names.js";
import { parsePath } from "./path.js";
import { type RoadRuns, type Shield, type ShieldLink, shieldsOf } from "./shields.js";

export type ContextAsk = {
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
  /** The shields at this road's own interchanges (`shieldsOf`'s `linked`); the overview draws none. */
  readonly shieldLinks?: readonly ShieldLink[];
  /** A road's page for its shield (`shieldsOf`'s `roadLink`). */
  readonly roadLink?: (road: string) => { readonly href: string; readonly label: string } | null;
};

/**
 * The zoomed map's ground. Below VG2500's radius a square of our own fill and (M33) VG250's border lines — the national
 * border, the Land and the Kreis borders, each kind apart; from it on, the land as VG2500's outline cut to the frame,
 * and its borders. The overview keeps its own VG2500 ground (`mw-land`): null.
 */
type Ground =
  | { readonly by: "vg250"; readonly filled: boolean; readonly borders: readonly { readonly kind: string; readonly runs: readonly (readonly Pt[])[] }[] }
  | { readonly by: "vg2500"; readonly land: readonly (readonly Pt[])[]; readonly borders: readonly (readonly Pt[])[] };

/** Whether VG2500's shapes and names may be drawn (ruling, layer 3). */
const drawsVg2500 = (ask: ContextAsk): boolean => ask.mode === "overview" || (ask.radiusKm ?? 0) >= VG2500_MIN_RADIUS_KM;

function groundOf(ask: ContextAsk, base: BaseMap): Ground | null {
  if (ask.mode === "overview") return null;
  const frame = rectOf(ask.vb);
  if (!drawsVg2500(ask)) {
    const tol = Math.max(ask.vb.w, ask.vb.h) / 1000;
    const borders = (ask.vg250 ?? []).map((x) => ({ kind: x.kind, runs: x.runs.flatMap((r) => clipPolyline(r, frame)).map((r) => simplifyPts(r, tol)) }));
    return { by: "vg250", filled: ask.fill !== false, borders: borders.filter((x) => x.runs.length > 0) };
  }
  const land = parsePath(base.outline)
    .filter((r) => r.closed)
    .map((r) => clipRing(r.pts, frame))
    .filter((r) => r.length >= 3);
  return { by: "vg2500", land, borders: parsePath(base.borders).flatMap((a) => clipPolyline(a.pts, frame)) };
}

/** The other motorways: the LCL chains cut to the frame, by number. */
function roadsOf(ask: ContextAsk): readonly RoadRuns[] {
  const frame = rectOf(ask.vb);
  const tol = Math.max(ask.vb.w, ask.vb.h) / (ask.mode === "overview" ? 300 : 800);
  return [...(ask.context?.network ?? [])]
    .filter(([road]) => road !== ask.road)
    .map(([road, chains]) => ({ road, runs: chains.flatMap((ch) => clipPolyline(ch, frame)).map((r) => simplifyPts(r, tol)) }))
    .filter((x) => x.runs.length > 0)
    .sort((a, b) => (a.road < b.road ? -1 : a.road > b.road ? 1 : 0));
}

/** The font sizes in mark units, per mode; the overview carries no shield. */
const SIZE_U = { zoomed: { shield: 1.6, land: 1.8, town: 1.9 }, overview: { shield: 0, land: 1.7, town: 1.6 } } as const;

type ContextView = {
  readonly ground: Ground | null;
  readonly roads: readonly RoadRuns[];
  readonly shieldSize: number;
  readonly shields: readonly Shield[];
  readonly lands: readonly PlacedLabel[];
  readonly townSize: number;
  readonly towns: readonly PlacedLabel[];
};

/** The context of one frame, cut from the national `MapContext`. `taken`: the boxes of what is drawn before any label (the scale bar and the north arrow). */
export function contextOf(ask: ContextAsk, taken0: readonly Rect[]): ContextView {
  const { vb, u, mode } = ask;
  const zoomed = mode === "zoomed";
  const base = ask.base ?? VG2500_BASE;
  const roads = roadsOf(ask);
  const taken = [...(ask.avoid ?? []), ...taken0];
  // one cap over every context label (M32): the shields first, the Land names and the towns share what is left
  const cap = zoomed ? ZOOM_LABELS_MAX : OVERVIEW_LABELS_MAX;
  const size = SIZE_U[mode];
  const shieldSize = u * size.shield;
  const shields = zoomed ? shieldsOf({ frame: rectOf(vb), u, size: shieldSize, cap, roads, linked: ask.shieldLinks ?? [], roadLink: ask.roadLink }, taken) : [];
  const room = rectOf(vb, u * 0.5);
  const landSize = u * size.land;
  const landAsks = !drawsVg2500(ask) ? [] : zoomed ? landsAtBorders(base, vb, landSize) : landsInFrame(base.lands ?? [], vb, landSize);
  const lands = placeLabels(landAsks, room, taken, cap - shields.length);
  // the towns by population, the largest first
  const townSize = u * size.town;
  const townAsks = townsInFrame(ask.context?.towns ?? [], zoomed ? 0 : OVERVIEW_MIN_POPULATION, vb, u, townSize);
  const towns = placeLabels(townAsks, room, taken, cap - shields.length - lands.length, zoomed ? ZOOM_LABEL_RINGS : [1]);
  return { ground: groundOf(ask, base), roads, shieldSize, shields, lands, townSize, towns };
}
