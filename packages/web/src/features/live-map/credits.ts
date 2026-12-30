/** The live map's credit lines: a source's line stands exactly while something of it is drawn (M32/R3). */
import { type BlockRead, contextOf } from "../../blocks/common.js";
import { RAIL_INFRAGO } from "../../generated/rail-infrago.js";
import { VG2500_CREDIT_DE } from "../../generated/vg2500.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { creditLines, oncePerFamily } from "../../shared/credit-lines.js";
import { sourcesLineHtml, unsaidOf } from "../../lib/sources-line.js";
import { datedCredit } from "../../site/attribution-year.js";
import type { Lang } from "../../site/pages.js";
import { withEntryLink } from "../../site/source-entry.js";
import { alteredLineOf } from "../../site/summary-credit.js";
import { drawnAs, LAYER_KEYS, layersOf } from "./layers.js";
import type { MapRoad } from "./roads.js";

/** DB InfraGO's credit line for the rail lines, the year stored with the asset at download (never a clock's). */
export const RAIL_INFRAGO_CREDIT_DE =
  `<p class="credit" lang="de"><a href="https://registry.gdi-de.org/id/de.bund.dbinfragoag/DE.DBINFRAGOAG.STRECKENNETZ" rel="license noopener noreferrer">` +
  `Datenquelle: DB InfraGO AG, Bahn-Geodaten / ${String(RAIL_INFRAGO.year)}, CC BY 4.0, bearbeitet</a></p>`;

export const baseCredit = (lang: Lang): string => withEntryLink(lang, VG2500_CREDIT_DE);

/** A read's attributions, each once, without the families printed elsewhere. */
export function creditsOfRead(lang: Lang, r: BlockRead | null, elsewhere: BlockRead | null = null): string {
  if (r === null) return "";
  const said = new Set(elsewhere?.meta.attribution.map((a) => a.family));
  const list = oncePerFamily(r.meta.attribution).filter((a) => !said.has(a.family));
  return unsaidOf(list.length, creditLines(contextOf(lang, r), list).join(""));
}

/**
 * The same for a drawing that is our summary of the source's values (the weather per Kreis): a source whose register
 * entry prescribes a line for that case is credited by it, never by its "Quelle:" line; its licence link stays.
 */
export function summaryCredits(lang: Lang, r: BlockRead | null, now: Date): string {
  if (r === null) return "";
  const worded = (a: Attribution): Attribution => {
    const own = alteredLineOf(a.family);
    return own === null ? a : { ...a, text: datedCredit(own, now) };
  };
  return creditLines(contextOf(lang, r), oncePerFamily(r.meta.attribution).map(worded)).join("");
}

/** What an overlay may draw: its roads, how many stations and warned Kreise, and the lines each source owes. */
type Drawn = {
  readonly roads: readonly MapRoad[];
  readonly stations: number;
  readonly kreise: number;
  readonly lines: Readonly<Record<"lines" | "states" | "stations" | "warn", string>>;
};

/** The credit lines for each combination of the toggles. */
export function overlayCredits(lang: Lang, x: Drawn): Readonly<Record<string, string>> {
  const of = (key: string): string => {
    const l = layersOf(key);
    const drawn = x.roads.map((r) => drawnAs(r, l)).filter((d) => d !== null);
    // the script writes it into the page as it is, so it is the finished line
    return sourcesLineHtml(lang, [
      baseCredit(lang),
      drawn.length > 0 ? x.lines.lines : "",
      drawn.some((d) => d !== "line") ? x.lines.states : "",
      l.rail && RAIL_INFRAGO.d !== "" ? withEntryLink(lang, RAIL_INFRAGO_CREDIT_DE) : "",
      l.rail && x.stations > 0 ? x.lines.stations : "",
      l.warn && x.kreise > 0 ? x.lines.warn : "",
    ].join(""));
  };
  return Object.fromEntries(LAYER_KEYS.map((key) => [key, of(key)]));
}
