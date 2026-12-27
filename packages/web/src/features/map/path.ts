/** SVG path data: read into points and written back, at the precision a frame of its size needs. */
import type { Pt } from "./geometry.js";

/** An SVG path of the shape the asset writes (`M`, `m`, `L`, `l`, `z`; numbers only) as absolute polylines. */
export function parsePath(d: string): { readonly pts: Pt[]; readonly closed: boolean }[] {
  const out: { pts: Pt[]; closed: boolean }[] = [];
  const tok = d.match(/[MmLlZz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  let cmd = "M";
  let x = 0;
  let y = 0;
  let cur: { pts: Pt[]; closed: boolean } | null = null;
  for (let i = 0; i < tok.length; ) {
    const t = tok[i]!;
    if (/^[MmLlZz]$/.test(t)) {
      cmd = t;
      i += 1;
      if (t === "z" || t === "Z") {
        if (cur !== null) cur.closed = true;
        cur = null;
      }
      continue;
    }
    const a = Number(t);
    const b = Number(tok[i + 1]);
    i += 2;
    const rel = cmd === "m" || cmd === "l";
    x = rel ? x + a : a;
    y = rel ? y + b : b;
    if (cmd === "M" || cmd === "m") {
      cur = { pts: [], closed: false };
      out.push(cur);
      cmd = cmd === "M" ? "L" : "l";
    }
    cur?.pts.push({ x, y });
  }
  return out;
}

/**
 * Polylines as RELATIVE path data at `step` (1: whole km, 0.1: a tenth), the asset's own form: an absolute move, then
 * each point's offset from the last ROUNDED one, so the rounding never accumulates. `close`: each run a ring.
 */
export function relPath(runs: readonly (readonly Pt[])[], step: number, close = false): string {
  const q = (v: number): number => Math.round(v / step) * step;
  const n = (v: number): string => {
    // a hundredth of a km for the VG250 borders of a small frame; a tenth or a whole km as before.
    const s = step >= 1 ? String(Math.round(v)) : step >= 0.1 ? (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "") : String(Math.round(v * 100) / 100);
    return s === "-0" ? "0" : s;
  };
  let d = "";
  for (const r of runs) {
    if (r.length < 2) continue;
    let x = q(r[0]!.x);
    let y = q(r[0]!.y);
    let s = `M${n(x)} ${n(y)}`;
    let moved = false;
    for (let i = 1; i < r.length; i += 1) {
      const nx = q(r[i]!.x);
      const ny = q(r[i]!.y);
      const dx = nx - x;
      const dy = ny - y;
      if (Math.abs(dx) < step / 2 && Math.abs(dy) < step / 2) continue;
      s += `l${n(dx)}${dy < 0 ? "" : " "}${n(dy)}`;
      x = nx;
      y = ny;
      moved = true;
    }
    if (moved) d += close ? `${s}z` : s;
  }
  return d;
}

/** A number of a drawing in whole kilometres' units, one decimal. */
export const oneDecimal = (n: number): string => String(Math.round(n * 10) / 10);

/**
 * 2.4.6 (the owner's A4 near Aachen): THE one rule of a number's precision in every server-drawn map — a fifth
 * of the map's mark unit `u` (`max(w, h) / 110`) or finer, and never coarser than a tenth. A fixed tenth of a km wrote
 * the place map's road width (0.45 u of an 11.5 km frame, u ≈ 0.1) as "0" and drew no motorway, and the 5 km zoom's
 * marks as wide as the line under them; a size of half a step or more can no longer round to nothing. A frame of
 * u ≥ 0.5 (every overview, the 25 km zoom) keeps the tenth it always had, so its markup is unchanged.
 */
function frameDecimals(u: number): number {
  return Math.max(1, Math.min(6, Math.ceil(Math.log10(5 / u) - 1e-9)));
}
/** A number's text at `frameDecimals(u)`: trailing zeros dropped, never "-0". */
export function frameNum(u: number): (v: number) => string {
  const d = frameDecimals(u);
  const f = 10 ** d;
  return (v: number): string => {
    const s = (Math.round(v * f) / f).toFixed(d).replace(/\.?0+$/, "");
    return s === "-0" ? "0" : s;
  };
}
/**
 * The step of a path's coordinates for a frame (`relPath`): whole km above 200 km across, a tenth above 20 km, a
 * hundredth below — so a 5 km place map's lines are not drawn on a grid a hundredth of its width wide.
 */
export const pathStep = (vb: { readonly w: number; readonly h: number }): number => (Math.max(vb.w, vb.h) > 200 ? 1 : Math.max(vb.w, vb.h) > 20 ? 0.1 : 0.01);

/** A stroke width at the frame's precision, never "0": at least one step of `frameDecimals(u)` (the 2.4.6 `r1` defect). */
export function strokeWidth(u: number, k: number): string {
  const step = 10 ** -frameDecimals(u);
  return frameNum(u)(Math.max(u * k, step));
}

/**
 * Polylines as RELATIVE path data at the frame's own precision (`frameDecimals(u)`): an absolute move, then each point's
 * offset from the last ROUNDED one, so the rounding never accumulates; a point that rounds onto the last is skipped.
 */
export function framePath(runs: readonly (readonly Pt[])[], u: number): string {
  const d = frameDecimals(u);
  const f = 10 ** d;
  const q = (v: number): number => Math.round(v * f);
  const n = (i: number): string => {
    const s = (i / f).toFixed(d).replace(/\.?0+$/, "");
    return s === "-0" ? "0" : s;
  };
  let out = "";
  for (const r of runs) {
    if (r.length < 2) continue;
    let x = q(r[0]!.x);
    let y = q(r[0]!.y);
    let s = `M${n(x)} ${n(y)}`;
    let moved = false;
    for (let i = 1; i < r.length; i += 1) {
      const nx = q(r[i]!.x);
      const ny = q(r[i]!.y);
      if (nx === x && ny === y) continue;
      s += `l${n(nx - x)}${ny - y < 0 ? "" : " "}${n(ny - y)}`;
      x = nx;
      y = ny;
      moved = true;
    }
    if (moved) out += s;
  }
  return out;
}
