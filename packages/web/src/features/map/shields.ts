/** The number shields of the other motorways: which a zoomed map carries, and where each stands. */
import { inside, lengthOf, overlaps, type Pt, type Rect, within } from "./geometry.js";
import { CTX_CHAR_EM } from "./labels.js";

/** At most this many number shields of other motorways on one map (and never more than the label cap). */
const SHIELDS_MAX = 6;
/** A shield's height, its number's margin and what a lamp adds to its width, in font sizes. */
const HEIGHT_EM = 1.35;
const MARGIN_EM = 0.8;
const LAMP_EM = 0.9;

type Lamp = "red" | "yellow" | "green" | "grey";
type RoadPage = { readonly href: string; readonly label: string };
/** one linked shield — the other road's number at `at`, to `href`, named `label`, with its lamp's colour. */
export type ShieldLink = { readonly road: string; readonly at: Pt; readonly href: string; readonly label: string; readonly lamp: Lamp };
/** A placed shield, `at` its middle; `to`: the page it links, null for a plain one. */
export type Shield = { readonly road: string; readonly at: Pt; readonly w: number; readonly h: number; readonly lamp: Lamp | null; readonly to: RoadPage | null };
/** Another motorway as far as it lies in the frame. */
export type RoadRuns = { readonly road: string; readonly runs: readonly (readonly Pt[])[] };

type ShieldAsk = {
  readonly frame: Rect;
  readonly u: number;
  /** The number's font size. */
  readonly size: number;
  /** The most labels the map may carry. */
  readonly cap: number;
  readonly roads: readonly RoadRuns[];
  /**
   * the shields that are LINKS at a point of this road — each Kreuz or Dreieck (and each related motorway's
   * contact) in the frame, to the other motorway's page there, with that page's lamp. Placed before every other shield.
   */
  readonly linked: readonly ShieldLink[];
  /**
   * a plain shield's road page (href and accessible name). Given, EVERY shield of the map is a link — a road
   * without a page gets no shield; absent, the shields stay decorative.
   */
  readonly roadLink: ((road: string) => RoadPage | null) | undefined;
};

export const shieldBox = (p: Pt, w: number, h: number): Rect => ({ x0: p.x - w / 2, y0: p.y - h / 2, x1: p.x + w / 2, y1: p.y + h / 2 });
const widthOf = (road: string, size: number, lampEm = 0): number => ([...road].length * CTX_CHAR_EM + MARGIN_EM + lampEm) * size;

/** The first of `spots` whose box lies inside the frame and overlaps nothing taken, which it then takes; null when none does. */
function firstFree(spots: readonly Pt[], w: number, h: number, frame: Rect, taken: Rect[]): Pt | null {
  for (const p of spots) {
    const box = shieldBox(p, w, h);
    if (!within(box, frame) || taken.some((t) => overlaps(t, box))) continue;
    taken.push(box);
    return p;
  }
  return null;
}

/** The sides of a point a shield may stand at: the eight spots around it, then two wider rings (a junction where several roads meet is crowded). */
const SIDES = [1, 2, 3].flatMap((k) => ([[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const).map(([dx, dy]) => [dx * k, dy * k] as const));

/** The shields at this road's own interchanges (and related contacts), each a link beside its point. */
function linkShields(ask: ShieldAsk, max: number, taken: Rect[]): readonly Shield[] {
  const out: Shield[] = [];
  const h = ask.size * HEIGHT_EM;
  for (const { road, at, lamp, href, label } of ask.linked) {
    if (out.length >= max) break;
    if (!inside(at, ask.frame)) continue;
    const w = widthOf(road, ask.size, LAMP_EM);
    const spot = firstFree(SIDES.map(([dx, dy]) => ({ x: at.x + dx * (w / 2 + ask.u * 0.8), y: at.y + dy * (h / 2 + ask.u * 0.8) })), w, h, ask.frame, taken);
    if (spot !== null) out.push({ road, at: spot, w, h, lamp, to: { href, label } });
  }
  return out;
}

/** The point a `share` of its length along a line. */
function pointAlong(line: readonly Pt[], share: number): Pt {
  let left = lengthOf(line) * share;
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg >= left) {
      const t = seg === 0 ? 0 : left / seg;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= seg;
  }
  return line[0]!;
}
const longestOf = (runs: RoadRuns["runs"]): readonly Pt[] => runs.reduce((m, r) => (lengthOf(r) > lengthOf(m) ? r : m), []);

/** The shields on the roads' own lines, the road with the longest run in the frame first: the LCL road number at the middle of that run, or a little off it. */
function roadShields(ask: ShieldAsk, linked: ReadonlySet<string>, max: number, taken: Rect[]): readonly Shield[] {
  const out: Shield[] = [];
  const h = ask.size * HEIGHT_EM;
  const byLength = ask.roads.map((x) => ({ road: x.road, line: longestOf(x.runs) })).sort((a, b) => lengthOf(b.line) - lengthOf(a.line));
  for (const { road, line } of byLength) {
    if (out.length >= max) break;
    // a road already linked at its interchange gets no second shield; with links, a road without a page gets none
    if (linked.has(road)) continue;
    const to = ask.roadLink === undefined ? null : ask.roadLink(road);
    if (ask.roadLink !== undefined && to === null) continue;
    const w = widthOf(road, ask.size);
    const spot = firstFree([0.5, 0.3, 0.7].map((share) => pointAlong(line, share)), w, h, ask.frame, taken);
    if (spot !== null) out.push({ road, at: spot, w, h, lamp: null, to });
  }
  return out;
}

/** The map's shields in the order they were placed: the interchanges' links, then the roads' own. `taken` grows by each. */
export function shieldsOf(ask: ShieldAsk, taken: Rect[]): readonly Shield[] {
  const max = Math.min(SHIELDS_MAX, ask.cap);
  const first = linkShields(ask, max, taken);
  return [...first, ...roadShields(ask, new Set(first.map((s) => s.road)), max - first.length, taken)];
}
