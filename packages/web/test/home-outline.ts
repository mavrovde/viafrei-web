/**
 * The home's outline as a reader sees it, from the rendered page: every heading (h1 to h4) in page order, its id
 * and its text with figures replaced by `#`, and the panels of "Deutschland jetzt" (`#now`) in page order. Shared by
 * the recorder of today's outline (`scripts/record-todays-home-outline.sh`) and the API path's parity test
 * (`home-parity.test.ts`), so both read a page the same way. Not a test file.
 */
import { all, first, text } from "@viafrei/design/testing";

export type Heading = { readonly tag: string; readonly id: string; readonly text: string };
export type HomeOutline = { readonly headings: readonly Heading[]; readonly panels: readonly string[] };

const shape = (s: string): string => s.replace(/\d+(?:[.,]\d+)*/gu, "#").replace(/\s+/gu, " ").trim();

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

export function homeOutline(html: string): HomeOutline {
  const headings = [...html.matchAll(/<(h[1-4])\b([^>]*)>([\s\S]*?)<\/\1>/gu)].map((m) => {
    const el = first(`<div>${m[3] ?? ""}</div>`, "div");
    return { tag: m[1] ?? "", id: /\bid="([^"]*)"/u.exec(m[2] ?? "")?.[1] ?? "", text: el === null ? "" : shape(text(el)) };
  });
  const now = sectionById(html, "now") ?? "";
  const panels = [...now.matchAll(/<section class="[^"]*" id="((?:tile|fact)-[a-z]+|motorway-top|station-top)"/gu)].map((m) => m[1] ?? "");
  return { headings, panels };
}

/** How many list items and links a section holds. */
export function counts(html: string): { readonly li: number; readonly a: number } {
  return { li: all(html, "li").length, a: all(html, "a").length };
}
