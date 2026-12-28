/**
 * #1114 (2.5.8, AC 6): no map weighs more than `MAP_GZIP_MAX` on the wire — each `<figure>` that draws a map, gzipped.
 * Measured on what the site draws now, rendered over the API mock (`api-mock.ts`: the recorded answers and the
 * contract's examples, no network): a motorway page whose course the contract's motorway layer holds (the A10: the
 * layer's example carries the A10 and the A109, so the A7 of the digest's fixture draws no map here), Köln's place
 * cards and Köln Hbf's station page with its area. The motorway page draws its map; the place cards and the station
 * area draw none today (an icon is no map), and are measured so that a map they come to draw is held too. A planted
 * map over the limit is red, so the measure can say no. The figures are printed, so a release reads its margin.
 */
import { gzipSync } from "node:zlib";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { MAP_GZIP_MAX } from "../src/features/map/streets.js";
import { fetchMotorwayPageFromApi } from "../src/features/motorway/read.js";
import { slugCardsFromApi } from "../src/lib/place-api.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { API_BASE, createApiMock, type ApiMock } from "./api-mock.js";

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

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const cache = () => {
  const m = createApiMock({ fields: "all" });
  mocks.push(m);
  return createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
};
const NOW = new Date("2026-12-10T10:00:00Z");
const pages: Record<string, string> = {};
beforeAll(async () => {
  const mw = await fetchMotorwayPageFromApi("de", "A10", cache(), {}, () => NOW);
  pages["A10"] = mw.kind === "page" ? mw.html : "";
  const place = await slugCardsFromApi("de", "koeln", { cache: cache() });
  pages["Köln"] = place.kind === "place" ? place.place.html : "";
  const st = await resolveStationPageFromApi("de", "koeln-hbf", { cache: cache(), now: () => NOW });
  pages["Köln Hbf"] = st.state === "current" ? `${st.html}${st.area.kind === "none" ? "" : st.area.html}` : "";
  console.log(`#1114 map budget (gzip bytes, max ${String(MAP_GZIP_MAX)}): ${Object.entries(pages).map(([k, v]) => `${k} ${String(heaviest(v))} (${String(mapFigures(v).length)} maps)`).join(", ")}`);
}, 60_000);

describe("#1114 AC 6: every map within its wire budget", () => {
  for (const page of ["A10", "Köln", "Köln Hbf"]) {
    it(`${page}: rendered, and its heaviest map within ${String(MAP_GZIP_MAX)} B gzip`, () => {
      expect(pages[page], page).not.toBe("");
      expect(heaviest(pages[page] ?? ""), page).toBeLessThanOrEqual(MAP_GZIP_MAX);
    });
  }
  // mutant M-B3: the measure skipping a page's first map (the motorway page's one map unmeasured)
  it("the motorway page draws its map, and the measure reads it", () => {
    expect(mapFigures(pages["A10"] ?? "")).toHaveLength(1);
    expect(heaviest(pages["A10"] ?? "")).toBeGreaterThan(0);
  });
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
