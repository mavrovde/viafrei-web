/** The credits of the rows a card shows out of an answer, and the ODbL offer under rows of OpenStreetMap. */
import { esc } from "@viafrei/design";
import { type BlockRead, contextOf, sourcesFoot, staleSourcesHtml } from "../blocks/common.js";
import { BLOCKS_COPY, fill } from "../blocks/copy.js";
import { type Lang, pathFor } from "../site/pages.js";
import { creditLines, oncePerFamily } from "./credit-lines.js";

/** The answer's credit lines for the families of the rows shown, each line once (two feeds of one publisher may share one), as plain lines (no disclosure). */
export function creditLinesFor(lang: Lang, r: BlockRead, families: ReadonlySet<string>): string {
  return creditLines(contextOf(lang, r), oncePerFamily(r.meta.attribution).filter((a) => families.has(a.family))).join("");
}

/** The answer's credit lines for the families of the rows shown, each family once, under the sources disclosure. */
export function creditsFor(lang: Lang, r: BlockRead, families: ReadonlySet<string>): string {
  const lines = creditLinesFor(lang, r, families);
  return lines === "" ? "" : sourcesFoot(lang, staleSourcesHtml(lang, r, r.meta.attribution.filter((a) => families.has(a.family))) + lines);
}

/** The ODbL offer under a block of OpenStreetMap rows (today's `odbl.offer`, the Impressum linked). */
export function offerHtml(lang: Lang): string {
  const c = BLOCKS_COPY[lang].mw.parking;
  const link = `<a href="${esc(pathFor("impressum", lang))}">${esc(c.offerLink)}</a>`;
  return `<p class="tile__licence">${esc(fill(c.offer, { link: "\u0000" })).replace("\u0000", () => link)}</p>`;
}

/** The families the API credits OpenStreetMap's nearby objects under. */
export const OSM_FAMILIES: ReadonlySet<string> = new Set(["osm"]);
