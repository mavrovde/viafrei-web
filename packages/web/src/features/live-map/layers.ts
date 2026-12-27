/** The map's four toggles, and how a road is drawn under them. */

/** Every combination of the toggles (16): roads, works, rail, warn, one digit each. */
export const LAYER_KEYS: readonly string[] = Array.from({ length: 16 }, (_, i) => (15 - i).toString(2).padStart(4, "0"));
export type Layers = { readonly roads: boolean; readonly works: boolean; readonly rail: boolean; readonly warn: boolean };
export const layersOf = (k: string): Layers => ({ roads: k[0] === "1", works: k[1] === "1", rail: k[2] === "1", warn: k[3] === "1" });

export const MAP_STATES = ["free", "roadworks", "jam", "closure"] as const;
export type MapState = (typeof MAP_STATES)[number];

/** How one road is drawn: null not at all, "line" as a line coloured by nothing. The script's `drawn` is the same rule (`test/live-map.test.ts`). */
export function drawnAs(r: { readonly state: MapState | null; readonly works: boolean }, l: Layers): MapState | "line" | null {
  if (!l.roads) return l.works && r.works ? "roadworks" : null;
  return r.state === null || r.state === "free" || (r.state === "roadworks" && !l.works) ? "line" : r.state;
}
