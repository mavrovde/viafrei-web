/**
 * #1177 (FS-2026-11-06): "Deutschland jetzt" folds every panel of a group after the first on a phone, whatever the
 * panel's state, and never the fuel tile. A read that failed is a tile in its error state, and it folds whole like any
 * other: its section keeps `is-error` and holds the closed fold (the case `e2e/mobile-390.e2e.ts` draws at 390 px).
 */
import { describe, expect, it } from "vitest";
import { asGermanyNow, type NowTiles } from "../src/home/germany-now.js";
import type { RenderContext } from "../src/shared/render-context.js";
import { renderTile } from "../src/home/tiles/render.js";
import { nowFolded, nowPanelFolds } from "../src/lib/now-fold.js";
import { exampleOf } from "./api-mock.js";

const NOW = asGermanyNow(exampleOf("getGermanyNow", "example"));
if (NOW === null) throw new Error("the tile example does not read");
const ctx: RenderContext = { lang: "de", meta: NOW.meta, heldS: 0 };
/** The jams topic as the API answers a read it could not make: unavailable, no figures, no sources. */
const failed = { jams: { outcome: "unavailable", cadenceSeconds: 60, seen: { at: null, ageS: null, staleAfterS: 1800, stale: true }, sources: [], missingSources: [] } } as unknown as NowTiles;

describe("#1177: a failed read on the national band folds as a line", () => {
  it("the jams tile of a failed read is its error state", () => {
    const r = renderTile("jams", failed, ctx);
    expect(r?.state).toBe("error");
    expect(r?.html).toMatch(/^<section class="tile is-error" id="tile-jams"/u);
  });
  it("it folds (not the group's first panel), whole inside its own section, which keeps is-error", () => {
    const r = renderTile("jams", failed, ctx);
    if (r === null) throw new Error("no jams tile");
    expect(nowPanelFolds({ id: "jams", html: r.html }, 2)).toBe(true);
    const out = nowFolded("de", r.html, "Staus anzeigen", "now__fold");
    expect(out).toMatch(/^<section class="tile is-error" id="tile-jams"[^>]*><details class="fold now__fold"><summary class="fold__summary">/u);
    expect(out.endsWith("</details></section>")).toBe(true);
  });
  it("the group's first panel and the fuel tile never fold, whatever their state", () => {
    expect(nowPanelFolds({ id: "jams", html: "<section></section>" }, 0)).toBe(false);
    expect(nowPanelFolds({ id: "fuel", html: '<section class="tile is-error"></section>' }, 2)).toBe(false);
    expect(nowPanelFolds({ id: "x", html: '<p class="credit credit--fuel"></p>' }, 1)).toBe(false);
  });
});
