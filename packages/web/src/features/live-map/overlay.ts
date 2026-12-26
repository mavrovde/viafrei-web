/** The overlay the script applies to the paths already drawn: no geometry, a state and the words per road and Kreis. */
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { VG2500_KREISE } from "../../generated/vg2500-kreise.js";
import { dateTimeFormat } from "../../lib/intl-formats.js";
import { isNum, isObj, strs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { creditsOfRead, overlayCredits, summaryCredits } from "./credits.js";
import type { LiveMapReads } from "./figure.js";
import { featuresOf, stationsOf } from "./geometry.js";
import { pathsOf } from "./lines.js";
import { hourShown, hoursOf, roadsOnMap } from "./roads.js";

export type OverlayReads = LiveMapReads & { readonly states: BlockRead; readonly stations: BlockRead | null; readonly warn: BlockRead | null; readonly hour: number | null };

/** A warned Kreis: `[ags, level, words]`. */
type MapKreis = readonly [ags: string, level: number, words: string];
/** What the script reads: a road is `[road, state, works, label]`. */
type Overlay = {
  readonly at: string | null;
  readonly roads: readonly (readonly [string, string, 0 | 1, string])[];
  /** Null at a past hour: the weather layer is not replayed. */
  readonly kreise: readonly MapKreis[] | null;
  readonly credits: Readonly<Record<string, string>>;
  readonly hours: readonly (readonly [number, string])[];
  /** For a kept copy of the warnings past its life, the Berlin time it was read at. */
  readonly warnAt: string | null;
};

/** The Kreise's names by AGS (VG2500 `GEN`, the same file and credit as the drawing). */
const KREIS_NAMES: ReadonlyMap<string, string> = new Map(VG2500_KREISE.kreise.map(([ags, name]) => [ags, name]));

/** A DWD Warnstufe's name: the German name exact, beside it our word for it where the page's language has one. */
function warnLevelText(lang: Lang, level: 1 | 2 | 3 | 4): string {
  const official = BLOCKS_COPY.de.place.warnings.level[level];
  const own = BLOCKS_COPY[lang].place.warnings.level[level];
  return own === official ? official : `${official} (${fill(BLOCKS_COPY[lang].mw.weather.gloss, { g: own })})`;
}

/** The Kreise with a warning of level 1 or above, the highest first. */
export function kreiseOnMap(lang: Lang, data: unknown): readonly MapKreis[] {
  return featuresOf(data)
    .flatMap(({ id, properties }): readonly MapKreis[] => {
      const name = typeof id === "string" ? KREIS_NAMES.get(id) : undefined;
      if (typeof id !== "string" || name === undefined || !isObj(properties)) return [];
      const { level, events } = properties;
      if (!isNum(level) || level < 1) return [];
      const step = Math.min(4, Math.floor(level)) as 1 | 2 | 3 | 4;
      return [[id, step, [name, warnLevelText(lang, step), ...(strs(events).length > 0 ? [strs(events).join(", ")] : [])].join(" · ")]];
    })
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

const berlinTime = (iso: string): string => dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(Date.parse(iso)));

/** The warned Kreise an overlay lists: none known without the read, null at a past hour. */
function kreiseShown(lang: Lang, x: OverlayReads): readonly MapKreis[] | null {
  if (x.hour !== null) return null;
  return x.warn === null ? [] : kreiseOnMap(lang, x.warn.data);
}

export function overlayPayload(lang: Lang, x: OverlayReads, now: Date = new Date()): Overlay {
  const roads = roadsOnMap(lang, pathsOf(x.lines.data).keys(), x.states.data);
  const kreise = kreiseShown(lang, x);
  const lines = { lines: creditsOfRead(lang, x.lines), states: creditsOfRead(lang, x.states, x.lines), stations: creditsOfRead(lang, x.stations), warn: summaryCredits(lang, x.warn, now) };
  return {
    at: hourShown(x.hour),
    roads: roads.map((r) => [r.road, r.state ?? "", r.works ? 1 : 0, r.label]),
    kreise,
    credits: overlayCredits(lang, { roads, stations: stationsOf(x.stations?.data).length, kreise: kreise?.length ?? 0, lines }),
    hours: hoursOf(x.states.data),
    warnAt: kreise !== null && x.warn?.stale === true ? berlinTime(x.warn.meta.generatedAt) : null,
  };
}
