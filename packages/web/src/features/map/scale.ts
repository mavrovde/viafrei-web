/** The scale bar (bottom left) and the north arrow (top left): our own drawing, no source. */
import type { Box, Rect } from "./geometry.js";
import { CTX_CHAR_EM } from "./labels.js";

/** The scale bar's length: the 1–2–5 step nearest below a fifth of the frame's width, in km. */
export function scaleKm(widthKm: number): number {
  const target = widthKm / 5;
  const p = 10 ** Math.floor(Math.log10(target));
  const m = target / p;
  return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
}

/** A km figure as the scale bar prints it (a tenth below 1 km). */
const kmText = (km: number): string => (km >= 1 ? String(km) : String(Math.round(km * 10) / 10));

/** A drawing's markup and the room it takes. */
type Ours = { readonly svg: string; readonly box: Rect };

export function scaleBar(vb: Box, u: number, n: (v: number) => string): Ours {
  const km = scaleKm(vb.w);
  const x = vb.x + u * 2.5;
  const y = vb.y + vb.h - u * 2.5;
  const tick = u * 0.9;
  const size = u * 1.6;
  return {
    svg: `<path d="M${n(x)} ${n(y - tick)}v${n(tick)}h${n(km)}v${n(-tick)}"/><text x="${n(x)}" y="${n(y - tick - u * 0.5)}" font-size="${n(size)}">${kmText(km)} km</text>`,
    box: { x0: x - u, y0: y - tick - u * 0.5 - size * 1.3, x1: x + Math.max(km, 6 * size * CTX_CHAR_EM) + u, y1: y + u },
  };
}

export function northArrow(vb: Box, u: number, n: (v: number) => string): Ours {
  const x = vb.x + u * 3;
  const y = vb.y + u * 3.5;
  return {
    svg: `<path d="M${n(x)} ${n(y - u * 2)}L${n(x + u)} ${n(y + u)}L${n(x)} ${n(y + u * 0.3)}L${n(x - u)} ${n(y + u)}Z"/>`,
    box: { x0: x - u * 1.5, y0: y - u * 2.5, x1: x + u * 1.5, y1: y + u * 1.5 },
  };
}
