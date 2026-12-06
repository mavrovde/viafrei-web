/**
 * The home's outline as a reader sees it, from the rendered page: every heading (h1 to h4) in page order, its id
 * and its text with figures replaced by `#`, and the panels of "Deutschland jetzt" (`#now`) in page order. Shared by
 * the recorder of today's outline (`scripts/record-todays-home-outline.sh`) and the API path's parity test
 * (`home-parity.test.ts`), so both read a page the same way. Not a test file.
 */
import { all, elements, parse, text } from "@viafrei/design/testing";

export type Heading = { readonly tag: string; readonly id: string; readonly text: string };
export type HomeOutline = { readonly headings: readonly Heading[]; readonly panels: readonly string[] };

const shape = (s: string): string => s.replaceAll(/\d+(?:[.,]\d+)*/gu, "#").replaceAll(/\s+/gu, " ").trim();

/** One section of the page by its id, nested sections included; null when the page has none. */
export function sectionById(html: string, id: string): string | null {
  const at = html.indexOf(` id="${id}"`);
  if (at < 0) return null;
  const start = html.lastIndexOf("<section", at);
  const re = /<(\/?)section\b/gu;
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m !== null; m = re.exec(html)) {
    depth += m[1] === "/" ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + "</section>".length);
  }
  return null;
}

const HEADINGS: ReadonlySet<string> = new Set(["h1", "h2", "h3", "h4"]);
const PANEL = /^(?:tile-[a-z]+|fact-[a-z]+|motorway-top|station-top)$/u;

export function homeOutline(html: string): HomeOutline {
  const headings = elements(parse(html).root)
    .filter((e) => HEADINGS.has(e.tag))
    .map((e) => ({ tag: e.tag, id: e.attrs.id ?? "", text: shape(text(e)) }));
  const panels = all(sectionById(html, "now") ?? "", "section")
    .map((e) => e.attrs.id ?? "")
    .filter((id) => PANEL.test(id));
  return { headings, panels };
}

/** How many list items and links a section holds. */
export function counts(html: string): { readonly li: number; readonly a: number } {
  return { li: all(html, "li").length, a: all(html, "a").length };
}
