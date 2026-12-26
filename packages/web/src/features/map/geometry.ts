/** The maps' plane geometry, in the frame's units (km, y south): points, boxes, and lines cut to a box. */

export type Pt = { readonly x: number; readonly y: number };
export type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
/** A placed box, x0/y0 the top left, x1/y1 the bottom right. */
export type Rect = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

/** One segment cut to a box (Liang–Barsky): the kept part and where along the segment it starts and ends, or null. */
function clipSegment(a: Pt, b: Pt, r: Rect): { readonly a: Pt; readonly b: Pt; readonly t0: number; readonly t1: number } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - r.x0, r.x1 - a.x, a.y - r.y0, r.y1 - a.y];
  for (let k = 0; k < 4; k += 1) {
    if (p[k] === 0) {
      if (q[k]! < 0) return null;
      continue;
    }
    const t = q[k]! / p[k]!;
    if (p[k]! < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return { a: { x: a.x + t0 * dx, y: a.y + t0 * dy }, b: { x: a.x + t1 * dx, y: a.y + t1 * dy }, t0, t1 };
}

/**
 * A polyline cut to a box: the runs inside it, each broken where the line leaves the box. A chain's own breaks are
 * the caller's (one call per chain), so a break of the LCL chain is never bridged (M3).
 */
export function clipPolyline(pts: readonly Pt[], r: Rect): Pt[][] {
  const out: Pt[][] = [];
  let run: Pt[] = [];
  const flush = (): void => {
    if (run.length > 1) out.push(run);
    run = [];
  };
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const s = clipSegment(pts[i]!, pts[i + 1]!, r);
    if (s === null) {
      flush();
      continue;
    }
    if (run.length === 0 || s.t0 > 0) {
      flush();
      run.push(s.a);
    }
    run.push(s.b);
    if (s.t1 < 1) flush();
  }
  flush();
  return out;
}

/** A closed ring cut to a box (Sutherland–Hodgman): the part inside, empty when none is. */
export function clipRing(ring: readonly Pt[], r: Rect): Pt[] {
  type Edge = { inside: (p: Pt) => boolean; cut: (a: Pt, b: Pt) => Pt };
  const at = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const edges: Edge[] = [
    { inside: (p) => p.x >= r.x0, cut: (a, b) => at(a, b, (r.x0 - a.x) / (b.x - a.x)) },
    { inside: (p) => p.x <= r.x1, cut: (a, b) => at(a, b, (r.x1 - a.x) / (b.x - a.x)) },
    { inside: (p) => p.y >= r.y0, cut: (a, b) => at(a, b, (r.y0 - a.y) / (b.y - a.y)) },
    { inside: (p) => p.y <= r.y1, cut: (a, b) => at(a, b, (r.y1 - a.y) / (b.y - a.y)) },
  ];
  let poly: Pt[] = [...ring];
  for (const e of edges) {
    if (poly.length === 0) break;
    const next: Pt[] = [];
    for (let i = 0; i < poly.length; i += 1) {
      const cur = poly[i]!;
      const prev = poly[(i + poly.length - 1) % poly.length]!;
      if (e.inside(cur)) {
        if (!e.inside(prev)) next.push(e.cut(prev, cur));
        next.push(cur);
      } else if (e.inside(prev)) next.push(e.cut(prev, cur));
    }
    poly = next;
  }
  return poly.length >= 3 ? poly : [];
}

/** Douglas–Peucker over frame points (iterative); the first and last are kept. */
export function simplifyPts(pts: readonly Pt[], tol: number): Pt[] {
  if (pts.length <= 2 || tol <= 0) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    const p = pts[a]!;
    const q = pts[b]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy);
    let best = -1;
    let at = -1;
    for (let k = a + 1; k < b; k += 1) {
      const s = pts[k]!;
      const d = len === 0 ? Math.hypot(s.x - p.x, s.y - p.y) : Math.abs(dy * s.x - dx * s.y + q.x * p.y - q.y * p.x) / len;
      if (d > best) {
        best = d;
        at = k;
      }
    }
    if (best > tol && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i] === 1);
}

export const lengthOf = (r: readonly Pt[]): number => r.reduce((s, p, i) => (i === 0 ? 0 : s + Math.hypot(p.x - r[i - 1]!.x, p.y - r[i - 1]!.y)), 0);
export const rectOf = (b: Box, inset = 0): Rect => ({ x0: b.x + inset, y0: b.y + inset, x1: b.x + b.w - inset, y1: b.y + b.h - inset });
export const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
export const within = (a: Rect, f: Rect): boolean => a.x0 >= f.x0 && a.x1 <= f.x1 && a.y0 >= f.y0 && a.y1 <= f.y1;

/** A small box around a point, an obstacle the labels keep clear of (an event mark, a point of the route line). */
export const pointBox = (p: Pt, half: number): Rect => ({ x0: p.x - half, y0: p.y - half, x1: p.x + half, y1: p.y + half });

/** Whether a frame point lies inside the box (with a margin). */
export const inside = (p: Pt, r: Rect): boolean => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;
