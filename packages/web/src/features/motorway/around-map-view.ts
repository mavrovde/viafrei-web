/** What the radius map of the around block draws, before it is drawn: the line's runs in its frame, the marks by kind, the way to the road. */
import { clipPolyline, pointBox, type Pt, type Rect } from "../../blocks/map-context.js";
import { frameOf } from "../../blocks/state-map.js";
import type { Lang } from "../../site/pages.js";
import { junctionText } from "./around-words.js";
import type { Around, AroundItemKind } from "./around.js";

/** The mark class of each kind; a message and a bridge are listed, never drawn. */
export const MARK: Readonly<Record<AroundItemKind, string>> = {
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

/** How far outside the frame a point of the line still belongs to a run, so that the line reaches the frame's edge. */
const RUN_PAD = 15;

type AroundDrawing = {
  readonly u: number;
  readonly you: Pt;
  readonly centre: Pt;
  /** The line's runs that enter the frame. */
  readonly runs: readonly (readonly Pt[])[];
  readonly junctions: readonly Pt[];
  /** The items' marks in the frame by kind, in the order the kinds first appear. */
  readonly marks: ReadonlyMap<AroundItemKind, readonly Pt[]>;
  /** The way to the road, for a position off it: its entry with its name, and the road's nearest point. */
  readonly way: { readonly entry: Pt; readonly name: string; readonly nearest: Pt } | null;
  /** What the names of the map's context keep clear of. */
  readonly avoid: readonly Rect[];
};

export function aroundDrawingOf(lang: Lang, a: Around): AroundDrawing {
  const vb = a.frame;
  const u = Math.max(vb.w, vb.h) / 110;
  const frame = { x0: vb.x, y0: vb.y, x1: vb.x + vb.w, y1: vb.y + vb.h };
  const inBox = (q: Pt, pad: number): boolean => q.x >= frame.x0 - pad && q.x <= frame.x1 + pad && q.y >= frame.y0 - pad && q.y <= frame.y1 + pad;
  const chains = a.line.map((chain) => chain.map((p) => ({ q: frameOf(p.lat, p.lon), junction: p.junction })));
  const inside = chains.flat().filter(({ q }) => inBox(q, 0));
  const marks = new Map<AroundItemKind, Pt[]>();
  for (const i of a.items) {
    const q = frameOf(i.lat, i.lon);
    if (MARK[i.kind] !== "" && inBox(q, 0)) marks.set(i.kind, [...(marks.get(i.kind) ?? []), q]);
  }
  const entry = a.entry === null || a.onRoad ? undefined : a.junctions[a.entry.j];
  const way = entry === undefined ? null : { entry: frameOf(entry.lat, entry.lon), name: junctionText(lang, entry), nearest: frameOf(a.nearest.lat, a.nearest.lon) };
  return {
    u,
    you: frameOf(a.at.lat, a.at.lon),
    centre: frameOf(a.anchor.lat, a.anchor.lon),
    runs: chains.flatMap((chain) => runsOf(chain.map((p) => p.q), (q) => inBox(q, RUN_PAD))).filter((run) => clipPolyline(run, frame).length > 0),
    junctions: inside.filter((p) => p.junction).map((p) => p.q),
    marks,
    way,
    avoid: [
      ...inside.map(({ q }) => pointBox(q, u * 0.6)),
      ...[...marks.values()].flat().map((q) => pointBox(q, u * 1.2)),
      ...(way === null ? [] : [pointBox(way.entry, u * 1.5), pointBox(way.nearest, u * 1.2), { x0: way.entry.x + u * 1.2, y0: way.entry.y - u * 1.8, x1: way.entry.x + u * 1.8 + way.name.length * u * 1.2, y1: way.entry.y + u * 1.2 }]),
    ],
  };
}

/** The stretches of `points` whose points `keep` admits, each of two points or more. */
export function runsOf(points: readonly Pt[], keep: (p: Pt) => boolean): readonly (readonly Pt[])[] {
  const runs: Pt[][] = [[]];
  for (const p of points) {
    if (keep(p)) runs.at(-1)!.push(p);
    else runs.push([]);
  }
  return runs.filter((run) => run.length > 1);
}
