/**
 * The measured traffic state under a motorway's live counts (0.11.7's `measuredHtml`), from the conditions the page
 * already read (`data.motorway.measured`): "Verkehrslage an 127 Messstellen (NRW, Stand 19:37): 4 Stillstand,
 * 2 zähfließend, 7 dicht, 114 frei; Stillstand oder zähfließend bei …". Nothing when the answer holds no reading: a
 * motorway nobody measured is never "free". The places are the location register's names, German on every page and
 * marked as names (#449). It counts sites, not reports: no count, lamp or lead of the page reads it.
 */
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { berlinWhen, instant } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";

/** The state at the road's counting sites, as viafrei-api states it (`MotorwayData.motorway.measured`). */
export type Measured = { readonly sites: number; readonly standstill: number; readonly slow: number; readonly heavy: number; readonly free: number; readonly laneSites: number; readonly at: Date; readonly near: readonly string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

/** The reading of a conditions answer's data; null for none, one without its time, or one missing a count. */
export function measuredOf(data: unknown): Measured | null {
  const m = isObj(data) && isObj(data["motorway"]) ? data["motorway"]["measured"] : null;
  if (!isObj(m)) return null;
  const at = instant(m["measuredAt"]);
  const [sites, standstill, slow, heavy, free] = [count(m["sites"]), count(m["standstill"]), count(m["slow"]), count(m["heavy"]), count(m["free"])];
  if (at === null || sites === null || sites === 0 || standstill === null || slow === null || heavy === null || free === null) return null;
  const near = Array.isArray(m["slowNear"]) ? m["slowNear"].filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];
  return { sites, standstill, slow, heavy, free, laneSites: count(m["laneSites"]) ?? 0, at, near };
}

/**
 * The families the reading is credited to, each only for what it answered (0.11.7, #941): the cross-section's when a
 * site was read by its cross-section, the lanes' when one was read by lane. The register that names the places is the
 * page's own credit (`usedAttributions`' `ends`).
 */
export function measuredFamilies(m: Measured | null): readonly string[] {
  if (m === null) return [];
  return [...(m.sites > m.laneSites ? ["los_nrw", "los_nrw_sites"] : []), ...(m.laneSites > 0 ? ["los_nrw_lanes", "los_nrw_lane_sites"] : [])];
}

/** The line, or "" for no reading: the levels with a site, severest first; the free-flowing count always. */
export function measuredHtml(lang: Lang, m: Measured | null, now: Date): string {
  if (m === null) return "";
  const c = BLOCKS_COPY[lang].mw.measured;
  const t = berlinWhen(lang, m.at, now);
  const lead = m.sites === 1 ? fill(c.leadOne, { t }) : fill(c.lead, { n: m.sites, t });
  const levels = [
    ...([[m.standstill, c.standstill], [m.slow, c.slow], [m.heavy, c.heavy]] as const).filter(([n]) => n > 0),
    [m.free, c.free] as const,
  ].map(([n, w]) => `${String(n)} ${w}`).join(", ");
  const names = m.near.map((n) => `<span translate="no">${esc(n)}</span>`).join(", ");
  const near = m.near.length === 0 ? "" : `; ${esc(fill(c.near, { list: "\u0000" })).replace("\u0000", () => names)}`;
  const lanes = m.laneSites === 0 ? "" : `; ${esc(fill(c.lanes, { n: m.laneSites }))}`;
  return `<p class="motorway__note" id="mw-measured">${esc(lead)}: ${esc(levels)}${near}${lanes}.</p>`;
}
