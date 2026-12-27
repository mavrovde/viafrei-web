/** The words of one area's or station's punctuality figures. */
import type { Lang } from "../../site/pages.js";
import { tt } from "../copy.js";
import { intl } from "../../shared/moments.js";

function delayMinutes(lang: Lang, m: number | null): string {
  if (m === null) return "—";
  return tt(lang, "tile.punctuality.minutes", { m: m < 0 ? `−${intl(lang, -m)}` : intl(lang, m) });
}

/** The share, the trips observed, the typical delay and the stops left out. */
export const rowWords = (lang: Lang, a: { readonly sharePct: number; readonly observed: number; readonly typicalDelayMin: number | null; readonly skipped: number }): string =>
  tt(lang, "tile.punctuality.cityRow", { pct: a.sharePct, n: intl(lang, a.observed), d: delayMinutes(lang, a.typicalDelayMin), s: intl(lang, a.skipped) });

/** Why a share is withheld. */
export function withheldWords(lang: Lang, a: { readonly withheld: "untimed" | "implausible" | null; readonly untimed: number; readonly observed: number; readonly typicalDelayMin: number | null }): string {
  return a.withheld === "untimed"
    ? tt(lang, "tile.punctuality.withheldUntimed", { u: intl(lang, a.untimed), n: intl(lang, a.untimed + a.observed) })
    : tt(lang, "tile.punctuality.withheldImplausible", { d: delayMinutes(lang, a.typicalDelayMin) });
}
