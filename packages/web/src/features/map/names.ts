/** The names a map asks to write: the Länder and the towns. Which of them find room is `placeLabels`' to say. */
import { type Box, clipPolyline, inside, lengthOf, type Pt, rectOf } from "./geometry.js";
import { CTX_CHAR_EM, type LabelAsk } from "./labels.js";
import type { BaseMap, MapTown } from "./layers.js";
import { parsePath } from "./path.js";

/** A bound on the work, far above any cap of labels. */
const TOWNS_ASKED_MAX = 400;

/** Every Land whose label point lies in the frame, its name there. */
export const landsInFrame = (lands: NonNullable<BaseMap["lands"]>, vb: Box, size: number): readonly LabelAsk[] =>
  lands.filter((l) => inside(l, rectOf(vb))).map((l) => ({ x: l.x, y: l.y, text: l.name, size, dot: false }));

/** Beside the middle of a border's run, the name on its left (`side` 1) or right (−1), clear of the border by a gap plus half the name's extent along the normal, so the two names never meet. */
function besideBorder(run: readonly Pt[], side: 1 | -1, name: string, size: number): LabelAsk {
  const mid = Math.floor(run.length / 2);
  const a = run[Math.max(0, mid - 1)]!;
  const b = run[Math.min(run.length - 1, mid)]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  // the left normal of the arc's direction (y south): the build script's own convention
  const n = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const w = [...name].length * size * CTX_CHAR_EM;
  const off = size * 1.2 + Math.abs(n.x) * (w / 2) + Math.abs(n.y) * size * 0.6;
  return { x: m.x + n.x * off * side, y: m.y + n.y * off * side + size * 0.35, text: name, size, dot: false };
}

/** Where a border crosses the frame, each Land's name on its own side of it, each Land once. */
export function landsAtBorders(base: BaseMap, vb: Box, size: number): readonly LabelAsk[] {
  const lands = base.lands ?? [];
  if (lands.length === 0) return [];
  const out: LabelAsk[] = [];
  const seen = new Set<number>();
  parsePath(base.borders).forEach((arc, i) => {
    const pair = base.borderLands?.[i];
    if (pair === undefined) return;
    for (const run of clipPolyline(arc.pts, rectOf(vb))) {
      if (lengthOf(run) < Math.min(vb.w, vb.h) * 0.2) continue;
      for (const [k, side] of [[pair[0], 1], [pair[1], -1]] as const) {
        const land = lands[k];
        if (k < 0 || seen.has(k) || land === undefined) continue;
        seen.add(k);
        out.push(besideBorder(run, side, land.name, size));
      }
    }
  });
  return out;
}

/** The towns of the frame with at least `minPop` people, in the order given (the largest first), each with its dot. */
export function townsInFrame(towns: readonly MapTown[], minPop: number, vb: Box, u: number, size: number): readonly LabelAsk[] {
  const frame = rectOf(vb, u);
  const from = towns.findIndex((t) => t.pop < minPop);
  return (from < 0 ? towns : towns.slice(0, from))
    .filter((t) => inside(t, frame))
    .slice(0, TOWNS_ASKED_MAX)
    .map((t) => ({ x: t.x, y: t.y, text: t.name, size, dot: true }));
}
