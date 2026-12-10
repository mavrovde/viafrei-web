/**
 * #1114 (2.5.8, AC 6): no map weighs more than `MAP_GZIP_MAX` on the wire — each `<figure>` that draws a map, gzipped.
 * The measure is held here and can say no: a planted map over the limit is red, a figure without a map is not measured.
 *
 * Retired with the digest (the site reads viafrei-api alone): the measure over the digest's largest answers at
 * production's size (the A7, its busiest exit, München's cards, Köln Hbf's area). The site's maps are drawn by its
 * own blocks from the API, byte for byte the platform's (`motorway-around-parity.test.ts`: "the map alone, sources
 * included: the same SVG"), and a page's whole weight, maps included, is the page budget's (`scripts/budget.ts`,
 * `budget.test.ts`: 200 KB gzip, 700 KB raw) on the running site.
 */
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { MAP_GZIP_MAX } from "../src/blocks/map-context.js";

/** Every `<figure>` of a fragment that draws a map (holds an `<svg`), cut at its own closing tag. */
function mapFigures(html: string): readonly string[] {
  const out: string[] = [];
  const tag = /<figure[\s>]|<\/figure>/gu;
  let start = -1;
  let depth = 0;
  for (let m = tag.exec(html); m !== null; m = tag.exec(html)) {
    if (m[0] === "</figure>") {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        const fig = html.slice(start, m.index + m[0].length);
        if (fig.includes("<svg")) out.push(fig);
        start = -1;
      }
    } else {
      if (depth === 0) start = m.index;
      depth += 1;
    }
  }
  return out;
}
/** The heaviest map of a fragment, in gzip bytes (0: none drawn). */
const heaviest = (html: string): number => Math.max(0, ...mapFigures(html).map((f) => gzipSync(f).length));

describe("#1114 AC 6: every map within its wire budget", () => {
  // mutant M-B1: the limit raised tenfold; mutant M-B2: a figure without a map measured as one
  it("a planted map over the limit is red: the measure can say no", () => {
    // incompressible path data: 61 KB that gzip cannot fold
    let seed = 1;
    const noise = Array.from({ length: 12_000 }, () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return `L${String(seed % 99_991)} ${String((seed >> 7) % 99_989)}`;
    }).join("");
    const planted = `<figure class="pam"><svg viewBox="0 0 1 1"><path d="M0 0${noise}"/></svg></figure>`;
    expect(heaviest(`<p>x</p>${planted}<figure class="credit"><p>no map</p></figure>`)).toBeGreaterThan(MAP_GZIP_MAX);
    // a figure without a map is not measured
    expect(heaviest(`<figure class="credit"><p>no map</p></figure>`)).toBe(0);
  });
});
