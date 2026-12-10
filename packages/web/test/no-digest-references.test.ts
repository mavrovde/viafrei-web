/**
 * The site reads viafrei-api alone (owner 2026-12-10): no source file names a digest route (`/internal/…`) or a digest
 * setting (`DIGEST_…`). The files below still do — the rows of the move not yet rebuilt on the API (the cards' pagers
 * and refresh, the SID gate, the station page's panels and stop page, the motorway page's remaining digest reads, the
 * digest client itself). The list only shrinks: a new file naming the digest is red, and so is an entry that no longer
 * names it (strike it). The goal is an empty list.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const NAMES_DIGEST = /\/internal\/|DIGEST_/u;

/** Still naming the digest, each to be struck when its row reads the API. */
const STILL: readonly string[] = [
  "blocks/news-traffic.ts",
  "blocks/place-pick.ts",
  "blocks/site-search.ts",
  "layouts/EnergyPage.astro",
  "layouts/FuelPage.astro",
  "layouts/MotorwayPage.astro",
  "layouts/MotorwaysPage.astro",
  "layouts/NewsPage.astro",
  "layouts/RoadPage.astro",
  "layouts/StatePage.astro",
  "layouts/StatesPage.astro",
  "layouts/StationPage.astro",
  "layouts/StationsPage.astro",
  "lib/card-more.ts",
  "lib/card-refresh.ts",
  "lib/energy-page.ts",
  "lib/env.ts",
  "lib/fragment-cache.ts",
  "lib/fuel-station.ts",
  "lib/header-suggest.ts",
  "lib/legacy-redirects.ts",
  "lib/live-map.ts",
  "lib/log-mask.ts",
  "lib/log.ts",
  "lib/motorway-around.ts",
  "lib/motorway-fuel.ts",
  "lib/motorway-near.ts",
  "lib/motorway.ts",
  "lib/object-area.ts",
  "lib/place.ts",
  "lib/road-page.ts",
  "lib/sid.ts",
  "lib/site-search.ts",
  "lib/state-page.ts",
  "lib/station-names.ts",
  "lib/station-near.ts",
  "lib/station-top.ts",
  "lib/station.ts",
  "lib/suggest.ts",
  "lib/tiles.ts",
  "overload/pressure.ts",
  "pages/[lang]/station.astro",
  "pages/[lang]/station/[slug]/stop/[stop].astro",
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("no source names the digest (the move to viafrei-api)", () => {
  const naming = walk(SRC)
    .filter((p) => /\.(?:ts|astro|mjs|js)$/u.test(p) && NAMES_DIGEST.test(readFileSync(p, "utf8")))
    .map((p) => relative(SRC, p).split("\\").join("/"))
    .sort();
  it("no file outside the shrinking list names a digest route or setting", () => {
    expect(naming.filter((f) => !STILL.includes(f))).toEqual([]);
  });
  it("every listed file still names it (a file moved to the API is struck from the list)", () => {
    expect(STILL.filter((f) => !naming.includes(f))).toEqual([]);
  });
  it("the list is what is left of the move: 43 files, never more", () => {
    expect(STILL.length).toBeLessThanOrEqual(43);
  });
});
