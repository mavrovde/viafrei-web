/** The proper names in a sentence of the page's own language. */
import { esc } from "@viafrei/design";
import { nameHtml } from "./html.js";

/** A text, escaped, with each of `names` marked as a name wherever it stands as a word of its own; the longer of two names is read first. */
export function withNames(text: string, names: readonly string[]): string {
  const known = [...new Set(names.map((n) => n.trim()))].filter((n) => n !== "").sort((a, b) => b.length - a.length);
  if (known.length === 0) return esc(text);
  const any = new RegExp(`(?<![\\p{L}\\p{N}])(${known.map((n) => n.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "gu");
  // a split at one group: the names stand at the odd places
  return text.split(any).map((part, i) => (i % 2 === 1 ? nameHtml(part) : esc(part))).join("");
}
