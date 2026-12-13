/**
 * The parts both motorway Ampel cards share (the page's `#motorway-ampel` and the position's `#motorway-ampel-around`):
 * the drawn signal with its lit lamp, and "Wie die Ampel entsteht", the rule in words.
 */
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { distanceText } from "./place-fuel.js";

/** The Ampel's lamp words, as the copy names them. */
export type AmpelWord = "red" | "yellow" | "green";

/**
 * The figures of the platform's motorway Ampel the rule's words cite. The API states the rule in its contract
 * (`lamp`: a weather warning of level 3 or 4 is red, of level 1 or 2 yellow, a jam of 30 minutes or more red), never
 * as numbers in an answer, so the card says them from here.
 */
export const AMPEL_RULE = {
  /** The DWD warning levels that are red, and those that are yellow. */
  dwdRed: "3–4",
  dwdYellow: "1–2",
  /** A jam this long or longer is red, in minutes. */
  jamRedMin: 30,
  /** Farther than this off the motorway, the position is counted from the junction to join (metres). */
  onRoadM: 2_000,
} as const;

/** The drawn signal: three lamps, the lit one with its word; described by `describedBy` (the reasons or the line). */
export function ampelSvgHtml(lang: Lang, lit: AmpelWord, prefix: string, describedBy: string): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const lamps = (["red", "yellow", "green"] as const)
    .map((l, i) => {
      const cy = 24 + i * 40;
      const on = l === lit ? " is-on" : "";
      return `<circle class="ampel__lamp ampel__lamp--${l}${on}" cx="26" cy="${String(cy)}" r="15"/><text class="ampel__label${on}" x="52" y="${String(cy + 5)}">${esc(c.lamp[l])}</text>`;
    })
    .join("");
  return `<svg class="ampel__svg" viewBox="0 0 150 128" role="img" aria-labelledby="${prefix}-t" aria-describedby="${describedBy}" focusable="false"><title id="${prefix}-t">${esc(fill(c.svgTitle, { lamp: c.lamp[lit] }))}</title><rect class="ampel__housing" x="4" y="2" width="44" height="124" rx="10"/>${lamps}</svg>`;
}

/** "Wie die Ampel entsteht": the rule in words, folded. */
export function ampelHowHtml(lang: Lang): string {
  const h = BLOCKS_COPY[lang].mw.ampel.how;
  const items = [
    fill(h.red, { red: AMPEL_RULE.dwdRed, m: AMPEL_RULE.jamRedMin }),
    fill(h.yellow, { yellow: AMPEL_RULE.dwdYellow }),
    h.green,
    fill(h.position, { km: distanceText(lang, AMPEL_RULE.onRoadM) }),
    h.read,
    h.notRead,
  ];
  return `<details class="ampel__how"><summary>${esc(h.head)}</summary><ul>${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>`;
}
