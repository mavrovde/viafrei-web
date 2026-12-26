/** The power of a charging site: its class (AC, DC, HPC), one rule for the card, the page and the tools, and its words. */
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import type { Lang } from "../../site/pages.js";
import type { Connector } from "./plugs.js";

/** At most this is AC (the band `ac`); a Type 2-only site up to `AC_TYPE2_MAX_KW` is AC too (a 43 kW AC charger). */
export const AC_MAX_KW = 22.2;
const AC_TYPE2_MAX_KW = 43.5;
type PowerClass = "ac" | "dc" | "hpc";
/** The class's own name, the same in every language (`translate="no"` where it is printed). */
export const POWER_CLASS_NAME: Readonly<Record<PowerClass, string>> = { ac: "AC", dc: "DC", hpc: "HPC" };
/** `ac` up to 22 kW, `hpc` from 150 kW, `dc` between; null for no power; a Type 2-only site up to 43.5 kW is `ac`. */
export function powerClassOf(kw: number | null, plugs: readonly Connector[] = []): PowerClass | null {
  if (kw === null || !Number.isFinite(kw) || kw <= 0) return null;
  if (kw <= AC_MAX_KW) return "ac";
  if (plugs.length > 0 && plugs.every((c) => c === "type2") && kw <= AC_TYPE2_MAX_KW) return "ac";
  return kw >= 150 ? "hpc" : "dc";
}

export const kwText = (lang: Lang, kw: number): string => `${numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(kw)} kW`;
