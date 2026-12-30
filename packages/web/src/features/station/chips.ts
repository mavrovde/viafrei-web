/** The chips over the live cards. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isQuiet } from "../../blocks/quiet.js";
import type { Lang } from "../../site/pages.js";
import { clock } from "./departures-table.js";
import { anchor } from "./first.js";

const sym = (s: string): string => `<span class="stpage__sym" aria-hidden="true">${s}</span>`;
/** `alertsGap`, `liftsGap`: the answer lacks a source, so none counted is not said to be none. */
export type StationChips = { readonly alertsGap: boolean; readonly liftsGap: boolean; readonly alerts: number | null; readonly cancelled: number | null; readonly liftsOut: number | null; readonly stepFree: { readonly now: number; readonly of: number } | null; readonly liveAt: Date | null };

/** The chips over the live cards (today's `chipsHtml`): the alerts, the cancelled, the lifts, step-free now; the board's Stand. */
export function chipsHtml(lang: Lang, x: StationChips): string {
  const k = BLOCKS_COPY[lang].station.live;
  const chip = (id: string, warn: boolean, symbol: string, text: string): string => {
    const cls = warn ? "stlive__chip stlive__chip--warn" : "stlive__chip";
    return `<li class="${cls}"><a href="#${anchor(id)}">${sym(symbol)}${esc(text)}</a></li>`;
  };
  const items: string[] = [];
  if (x.alerts !== null) items.push(x.alerts > 0 ? chip("alerts", true, "⚠️", fill(k.chipAlerts, { n: x.alerts })) : isQuiet(lang, { gap: x.alertsGap }) ? chip("alerts", false, "✓", k.chipNoAlerts) : "");
  if (x.cancelled !== null && x.cancelled > 0) items.push(chip("board", true, "✕", fill(k.chipCancelled, { n: x.cancelled })));
  if (x.liftsOut !== null) items.push(x.liftsOut > 0 ? chip("lifts", true, "⛔", fill(k.chipLiftsOut, { n: x.liftsOut })) : isQuiet(lang, { gap: x.liftsGap }) ? chip("lifts", false, "✓", k.chipLiftsOk) : "");
  if (x.stepFree !== null) items.push(chip("platforms", x.stepFree.now < x.stepFree.of, "♿", fill(k.chipStepFree, { n: x.stepFree.now, total: x.stepFree.of })));
  if (items.every((x) => x === "")) return "";
  const at = x.liveAt === null ? "" : `<p class="stpage__stand">${esc(fill(k.chipLive, { t: clock(lang, x.liveAt) }))}</p>`;
  return `<nav class="stlive__chips" aria-label="${esc(k.now)}"><ul>${items.join("")}</ul>${at}</nav>`;
}
