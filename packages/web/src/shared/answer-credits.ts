/** The credits of the rows a card shows out of an answer, and the ODbL offer under rows of OpenStreetMap. */
import { esc } from "@viafrei/design";
import { type BlockRead, contextOf, staleSourcesHtml } from "../blocks/common.js";
import { BLOCKS_COPY, fill } from "../blocks/copy.js";
import { ADAPTER_LICENCE } from "../site/adapter-licence.js";
import { type Lang, pathFor } from "../site/pages.js";
import { creditLines, oncePerFamily, withNotesOf } from "./credit-lines.js";
import { fillHtml, nameHtml } from "./html.js";

/** The answer's credit lines for the families of the rows shown, each line once (two feeds of one publisher may share one), as plain lines (no disclosure). */
export function creditLinesFor(lang: Lang, r: BlockRead, families: ReadonlySet<string>): string {
  return creditLines(contextOf(lang, r), oncePerFamily(r.meta.attribution).filter((a) => families.has(a.family))).join("");
}

/** The answer's credit lines for the families of the rows shown, each family once, under the sources disclosure. */
export function creditsFor(lang: Lang, r: BlockRead, families: ReadonlySet<string>): string {
  const lines = creditLinesFor(lang, r, families);
  return lines === "" ? "" : staleSourcesHtml(lang, r, r.meta.attribution.filter((a) => families.has(a.family))) + lines;
}

/** The credit lines of every source of an answer whose rows one card alone shows. */
export const creditsOfAnswer = (lang: Lang, r: BlockRead): string => creditLinesFor(lang, r, new Set(r.meta.attribution.map((a) => a.family)));

/** `r` for a card that shows rows of `other` too: both answers' sources, their notes and times, and as old as the older one. */
export const withAnswer = (r: BlockRead, other: BlockRead): BlockRead => ({
  ...r,
  stale: r.stale || other.stale,
  meta: { ...withNotesOf(r.meta, [other.meta]), attribution: oncePerFamily([...other.meta.attribution, ...r.meta.attribution]), freshness: [...(other.meta.freshness ?? []), ...(r.meta.freshness ?? [])] },
});

/** The ODbL offer under a block of OpenStreetMap rows (today's `odbl.offer`, the Impressum linked). */
export function offerHtml(lang: Lang): string {
  const c = BLOCKS_COPY[lang].mw.parking;
  const link = `<a href="${esc(pathFor("impressum", lang))}">${esc(c.offerLink)}</a>`;
  return `<p class="tile__licence">${esc(fill(c.offer, { link: "\u0000" })).replace("\u0000", () => link)}</p>`;
}

/** The sentence a CC BY-SA database owes under its rows, with the licence of what we adapt; its name and the licence's are printed as names. */
export function adapterHtml(lang: Lang, db: string, licence: string): string {
  const said = fillHtml(BLOCKS_COPY[lang].place.sa.adapter, { db: nameHtml(db), lic: nameHtml(licence) });
  return `<p class="tile__licence" lang="${lang}">${said} <a href="${esc(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${esc(ADAPTER_LICENCE.name)}</a></p>`;
}

/** The families the API credits OpenStreetMap's nearby objects under. */
export const OSM_FAMILIES: ReadonlySet<string> = new Set(["osm"]);
