/**
 * Finds a source's credit line that does not lead to the source's legal entry (owner 2026-12-23: every shown source with
 * its full legal information). It reads the finished HTML, so a line written by code nobody thought of is found too.
 */
import { textOf } from "@viafrei/design";
import { creditsPrintedIn } from "../src/site/attribution-year.js";
import { entryAnchor } from "../src/site/source-anchor.js";
import { listedIdOf, sourceCredits } from "../src/site/source-list.js";
import { RECORDED_SINCE } from "./recorded-since.js";

/** An innermost paragraph or list item: its own opening tag, and its HTML up to its end or the next block's start. */
const BLOCK = /<(p|li)\b([^>]*)>((?:(?!<\/?(?:p|li|ul|ol|div|footer|details)\b)[\s\S])*)/gu;

/**
 * The credits of a page that print a listed source's line without the link to that source's entry, each on its own (a block
 * may hold several), and how many carry it. A line inside a longer one is the longer one's. The names in view beside a closed
 * line of sources (`sources__view`) are no line: the whole one, with its link, stands in the closed line they belong to.
 */
export function creditEntries(html: string, now: Date): { readonly without: readonly string[]; readonly linked: number } {
  const anchors = new Map<string, Set<string>>();
  // a line with its year of retrieval stands in the year its answer was read in, not always in today's
  const printed = creditsPrintedIn(html, now, RECORDED_SINCE);
  for (const c of sourceCredits()) {
    const id = listedIdOf({ family: c.id, text: c.text });
    if (id === null) continue;
    for (const x of [c.text, c.altered].filter((t) => t !== null).flatMap(printed)) {
      const line = textOf(x);
      anchors.set(line, (anchors.get(line) ?? new Set()).add(`#${entryAnchor(id)}"`));
    }
  }
  const lines = [...anchors].sort(([a], [b]) => b.length - a.length);
  const without: string[] = [];
  let linked = 0;
  for (const [, , attrs = "", body = ""] of html.matchAll(BLOCK)) {
    if (attrs.includes('class="sources__view"')) continue;
    let text = textOf(body);
    for (const [line, ids] of lines) {
      if (!text.includes(line)) continue;
      text = text.replaceAll(line, "\n");
      if ([...ids].some((a) => body.includes(a))) linked++;
      else without.push(`${attrs.trim()} | ${line.slice(0, 160)}`);
    }
  }
  return { without: [...new Set(without)], linked };
}
