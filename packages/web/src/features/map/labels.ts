/** Where a map's labels stand: placed in the order asked, inside the frame, over nothing already there. */
import { overlaps, pointBox, type Pt, type Rect, within } from "./geometry.js";

/**
 * M32: at most this many context LABELS on the zoomed map — every `<text>` a context layer writes as a name: the
 * motorway shields, the Land names and the towns (the scale bar's figure is a measure, not a label). Shields are placed
 * first and the names share what is left …
 */
export const ZOOM_LABELS_MAX = 12;
/** … and on the overview, where the towns are the Gemeinden of `OVERVIEW_MIN_POPULATION` or more. */
export const OVERVIEW_LABELS_MAX = 40;
export const OVERVIEW_MIN_POPULATION = 100_000;
/** 2.4.6: the zoomed maps' town labels may stand this many label gaps from their dot (1: beside it). */
export const ZOOM_LABEL_RINGS: readonly number[] = [1, 2.5, 4, 6, 8];

/** A label's box: its text's width at this share of the font size per character, padded around. */
export const CTX_CHAR_EM = 0.6;
const CTX_PAD_EM = 0.3;

/** A label to place: its anchor point, its text and its font size (frame units). */
export type LabelAsk = { readonly x: number; readonly y: number; readonly text: string; readonly size: number; readonly dot: boolean };
export type PlacedLabel = { readonly x: number; readonly y: number; readonly anchor: "start" | "middle" | "end"; readonly text: string; readonly size: number; readonly box: Rect; readonly at: Pt };

/** A label's box for a baseline at (x, y) with the given anchor. */
function labelBox(x: number, y: number, text: string, size: number, anchor: "start" | "middle" | "end"): Rect {
  const w = [...text].length * size * CTX_CHAR_EM;
  const pad = size * CTX_PAD_EM;
  const x0 = anchor === "start" ? x : anchor === "middle" ? x - w / 2 : x - w;
  return { x0: x0 - pad, y0: y - size - pad, x1: x0 + w + pad, y1: y + size * 0.25 + pad };
}

/** A point's distance from a box (0 inside it). */
const boxDist = (b: Rect, p: Pt): number => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));

/**
 * Place labels in the order asked (the caller ranks them — by population, never by the pin), each at the first of its
 * candidate positions (right of its dot, left, above, below — and, with `rings`, those four on rings further out while
 * the label stays nearer its own dot than any other; a label with no dot centred on its point) whose box lies
 * inside the frame and overlaps no box already taken. At most `cap` are placed; `taken` is extended with each one.
 */
export function placeLabels(asks: readonly LabelAsk[], frame: Rect, taken: Rect[], cap: number, rings: readonly number[] = [1]): PlacedLabel[] {
  const out: PlacedLabel[] = [];
  for (const a of asks) {
    if (out.length >= cap) break;
    const g = a.size * 0.55;
    // 2.4.6: on a zoomed map, then the same four on rings further out (`ZOOM_LABEL_RINGS`) — on a place map the
    // reasons' marks crowd the place's own dot (Hamburg's name had no room beside its four marks and the map named no
    // town at all); the dot stays where it is. The overview keeps its one ring: its 40 labels need no more reach.
    const cands: [number, number, PlacedLabel["anchor"], number][] = a.dot
      ? rings.flatMap((k): [number, number, PlacedLabel["anchor"], number][] => [
          [a.x + g * k, a.y + a.size * 0.35, "start", k],
          [a.x - g * k, a.y + a.size * 0.35, "end", k],
          [a.x, a.y - g * k, "middle", k],
          [a.x, a.y + g * k + a.size, "middle", k],
          // off the first ring the four diagonals too (a dot ringed by marks on its four sides)
          ...(k > 1
            ? ([
                [a.x + g * k * 0.7, a.y - g * k * 0.7, "start", k],
                [a.x - g * k * 0.7, a.y - g * k * 0.7, "end", k],
                [a.x + g * k * 0.7, a.y + g * k * 0.7 + a.size, "start", k],
                [a.x - g * k * 0.7, a.y + g * k * 0.7 + a.size, "end", k],
              ] as [number, number, PlacedLabel["anchor"], number][])
            : []),
        ])
      : [[a.x, a.y + a.size * 0.35, "middle", 1]];
    for (const [x, y, anchor, k] of cands) {
      const box = labelBox(x, y, a.text, a.size, anchor);
      if (!within(box, frame) || taken.some((t) => overlaps(t, box))) continue;
      // …but a label off the first ring must still be nearer its own dot than any other dot asked, or it would name the wrong one
      if (k > 1 && asks.some((o) => o !== a && o.dot && boxDist(box, o) <= boxDist(box, a))) continue;
      taken.push(box);
      // the dot itself is kept clear by every later label (a town ON the motorway keeps its dot: the line is no label)
      if (a.dot) taken.push(pointBox(a, a.size * 0.3));
      out.push({ x, y, anchor, text: a.text, size: a.size, box, at: { x: a.x, y: a.y } });
      break;
    }
  }
  return out;
}
