/** The modes a station is served by ("Hier fahren") and the lines of its interchange ("Linien hier"). */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { arr, isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { hrefWith } from "./first.js";
import { lineBadge } from "./line-badge.js";

/** The modes a station is served by, in today's order. */
const SERVED_MODES = ["rail", "sbahn", "subway", "tram", "bus"] as const;
type ServedMode = (typeof SERVED_MODES)[number];
const SERVED_BADGE = { rail: "long", sbahn: "sbahn", subway: "subway", tram: "tram", bus: "bus" } as const;
const isUName = (l: string): boolean => /^U\s?\d/u.test(l.trim());
export type LineGroup = { readonly modes: readonly string[]; readonly lines: readonly string[] };
const strings = (v: unknown): readonly string[] => arr(v).flatMap((x) => (typeof x === "string" ? [x] : []));

/** The interchange's groups (`getTrainBoard` `interchange.lines`); null when the answer holds none. */
export function lineGroupsOf(data: unknown): readonly LineGroup[] | null {
  const ic = isObj(data) ? data["interchange"] : null;
  if (!isObj(ic)) return null;
  return arr(ic["lines"])
    .filter(isObj)
    .map((g) => ({ modes: strings(g["modes"]), lines: strings(g["lines"]) }))
    .filter((g) => g.lines.length > 0);
}

/** The modes of the interchange's groups: a tram line named U… an U-Bahn (today's `stationServedOf`). */
function groupModes(groups: readonly LineGroup[]): readonly string[] {
  const has: string[] = [];
  for (const g of groups) {
    const tram = g.modes.includes("tram");
    if (g.modes.includes("subway") || (tram && g.lines.some(isUName))) has.push("subway");
    if (tram && g.lines.some((l) => !isUName(l))) has.push("tram");
    if (g.modes.includes("bus")) has.push("bus");
  }
  return has;
}

/**
 * The modes served (today's `stationServedOf` and `servedShownOf`): the modes the station's own records name
 * (`listStations`), and the U-Bahn, tram and bus of its interchange; a DB station (an EVA number) always runs trains.
 * Null when neither was read.
 */
export function servedOf(recordModes: readonly string[] | null, groups: readonly LineGroup[] | null, register: boolean): readonly ServedMode[] | null {
  if (recordModes === null && groups === null) return null;
  const has = new Set<string>([...(recordModes ?? []), ...groupModes(groups ?? [])]);
  const served = SERVED_MODES.filter((m) => has.has(m));
  if (!register || served.includes("rail") || served.includes("sbahn")) return served;
  return ["rail", ...served];
}

/** "Hier fahren" with a badge per mode, in the page's words; "" when none is known. */
export function servedHtml(lang: Lang, served: readonly ServedMode[] | null): string {
  if (served === null || served.length === 0) return "";
  const words = BLOCKS_COPY[lang].place.stations.mode as Readonly<Record<ServedMode, string>>;
  const badges = served.map((m) => lineBadge(words[m], SERVED_BADGE[m])).join(" ");
  return `<p class="stlive__served"><strong>${esc(BLOCKS_COPY[lang].station.live.servedBy)}</strong> ${badges}</p>`;
}

/**
 * "Linien hier" (today's `linesHtml`): the interchange's U-Bahn, tram and bus lines under their mode words, each line
 * linking the board filtered to it. The read failed: the place card's error sentence; nothing to name: nothing.
 */
export function linesHereHtml(lang: Lang, slug: string | null, groups: readonly LineGroup[] | null | "error"): string {
  const k = BLOCKS_COPY[lang].station.live;
  const head = `<strong>${esc(k.linesHere)}</strong>`;
  if (groups === "error") return `<p class="stlive__lines stlive__lines--error">${head} ${esc(BLOCKS_COPY[lang].place.error)}</p>`;
  if (groups === null || groups.length === 0) return "";
  const words = BLOCKS_COPY[lang].place.stations.mode as Readonly<Record<string, string>>;
  const line = (l: string): string => {
    if (slug === null) return `<span translate="no">${esc(l)}</span>`;
    return `<a href="${esc(hrefWith(lang, slug, { line: l }))}" rel="nofollow" translate="no">${esc(l)}</a>`;
  };
  const group = (g: LineGroup): string => {
    const modes = esc(g.modes.map((m) => words[m] ?? m).join(" / "));
    return `<span class="stlive__mode">${modes}:</span> ${g.lines.map(line).join(", ")}`;
  };
  return `<p class="stlive__lines">${head} ${groups.map(group).join(" · ")}</p>`;
}
