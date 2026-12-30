/** The roads on the map with their states (`/v1/map/motorway-states`), and the hours of today it offers. */
import { BLOCKS_COPY, plural } from "../../blocks/copy.js";
import { isQuiet } from "../../blocks/quiet.js";
import { int, isNum, isObj, objs } from "../../shared/json.js";
import { compareMotorways } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { MAP_STATES, type MapState } from "./layers.js";

/** One road: its state now (or at the overlay's hour; null: not read, so coloured by nothing, never free), whether it has roadworks, the words it is named by. */
export type MapRoad = { readonly road: string; readonly state: MapState | null; readonly works: boolean; readonly label: string };

type Counts = Readonly<Record<"closures" | "jams" | "warnings" | "roadworks", number>>;

function countsOf(v: unknown): Counts | null {
  if (!isObj(v)) return null;
  const { closures, jams, warnings, roadworks } = v;
  return isNum(closures) && isNum(jams) && isNum(warnings) && isNum(roadworks) ? { closures, jams, warnings, roadworks } : null;
}

/** "A2 · 6 Sperrungen · 3 Staus · 0 Baustellen", warnings only when there are some; the road alone without counts. */
function roadLabel(lang: Lang, road: string, c: Counts | null, free: boolean): string {
  if (c === null) return road;
  if (c.closures + c.jams + c.warnings + c.roadworks === 0) return isQuiet(lang, { gap: !free }) ? `${road} · ${BLOCKS_COPY[lang].lmap.nothing}` : road;
  const words = BLOCKS_COPY[lang].counts;
  const said = (["closures", "jams", "warnings", "roadworks"] as const).filter((k) => k !== "warnings" || c.warnings > 0);
  return [road, ...said.map((k) => plural(lang, words[k], c[k]))].join(" · ");
}

/** The roads drawn, by number, each with its state from the states answer's `data`. */
export function roadsOnMap(lang: Lang, drawn: Iterable<string>, states: unknown): readonly MapRoad[] {
  const rows = new Map(objs(isObj(states) ? states["roads"] : null).map((r) => [r["road"], r]));
  return [...drawn].sort(compareMotorways).map((road) => {
    const r = rows.get(road);
    const state = MAP_STATES.find((s) => s === r?.["state"]) ?? null;
    return { road, state, works: state !== null && r?.["works"] === true, label: roadLabel(lang, road, state === null ? null : countsOf(r?.["counts"]), state === "free") };
  });
}

const hourText = (h: number): string => `${String(h).padStart(2, "0")}:00`;

/** The past full hours of today the states answer offers: `[hour, "HH:00"]`. */
export function hoursOf(states: unknown): (readonly [number, string])[] {
  return objs(isObj(states) ? states["hours"] : null).flatMap((x) => {
    const h = int(x["hour"]);
    return h === null || h < 0 || h > 23 ? [] : [[h, hourText(h)] as const];
  });
}

/** The hour an overlay shows, in the words it is offered by; null: now. */
export const hourShown = (hour: number | null): string | null => (hour === null ? null : hourText(hour));
