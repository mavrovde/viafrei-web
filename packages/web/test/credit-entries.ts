/**
 * Finds a source's credit line that does not lead to the source's legal entry (owner 2026-12-23: every shown source with
 * its full legal information). It reads the finished HTML, so a line written by code nobody thought of is found too.
 */
import { textOf } from "@viafrei/design";
import { datedCredit } from "../src/site/attribution-year.js";
import { listedIdOf, sourceCredits } from "../src/site/source-list.js";

/** An innermost paragraph or list item: its own opening tag, and its HTML up to its end or the next block's start. */
const BLOCK = /<(p|li)\b([^>]*)>((?:(?!<\/?(?:p|li|ul|ol|div|footer|details)\b)[\s\S])*)/gu;

/** The lines of a page that print the credit of a source with an entry, but no link to it; and how many lines carry one. */
export function creditEntries(html: string, now: Date): { readonly without: readonly string[]; readonly linked: number } {
  const lines = sourceCredits()
    .filter((c) => listedIdOf({ family: c.id, text: c.text }) !== null)
    .map((c) => [c.text, c.altered].flatMap((x) => (x === null ? [] : [textOf(datedCredit(x, now))])))
    .flat();
  const without: string[] = [];
  let linked = 0;
  for (const [, , attrs = "", body = ""] of html.matchAll(BLOCK)) {
    if (body.includes('class="credit__entry"')) {
      linked++;
      continue;
    }
    const text = textOf(body);
    if (lines.some((l) => text.includes(l))) without.push(`${attrs.trim()} | ${text.slice(0, 160)}`);
  }
  return { without: [...new Set(without)], linked };
}
