/** How old a price is, and the tile's pill that says so. */
import { agePill, esc, raw, type Html, type RenderedState } from "@viafrei/design";
import { tt, type TileKey } from "../../home/copy.js";
import { duration } from "../../shared/moments.js";
import type { Lang } from "../../site/pages.js";
import { FUEL_STALE_AFTER_S, JUST_NOW_S } from "./rules.js";

export type Seen = { readonly at: Date; readonly ageS: number; readonly stale: boolean };
export function seenOf(at: string, now: Date): Seen {
  const d = new Date(Date.parse(at));
  const ageS = Math.max(0, Math.round((now.getTime() - d.getTime()) / 1000));
  return { at: d, ageS, stale: ageS > FUEL_STALE_AFTER_S };
}
export const newestSeen = (list: readonly Seen[]): Seen | null => list.reduce<Seen | null>((best, x) => (best === null || x.at > best.at ? x : best), null);

/** What a part of the tile has to show: its state, and the newest price in it. */
export type Shown = { readonly state: RenderedState; readonly seen: Seen | null };
/** A state with nothing to show. */
export const isQuiet = (state: RenderedState): boolean => state === "error" || state === "empty";

const ageWords = (lang: Lang, seen: Seen): string => (seen.ageS < JUST_NOW_S ? tt(lang, "tile.justNow") : tt(lang, "tile.ago", { d: duration(lang, seen.ageS) }));

export function pill(lang: Lang, { state, seen }: Shown): Html {
  const word = raw(esc(tt(lang, `tile.${state}` as TileKey)));
  return raw(agePill(!isQuiet(state) && seen !== null ? { word, time: raw(esc(ageWords(lang, seen))) } : { word }));
}
