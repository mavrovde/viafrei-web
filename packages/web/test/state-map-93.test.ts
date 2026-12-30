/**
 * viafrei-web#93: the Land page's map from the API — the VG2500 base map framed to the facts answer's extent, a dot
 * per motorway item with a position, the BKG's Quellenvermerk under it — and the Land's strip of today's jams.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { VG2500, VG2500_CREDIT_DE } from "../src/generated/vg2500.js";
import { timelineHtml } from "../src/features/motorway/timeline.js";
import { frameOf, utm32 } from "../src/features/map/projection.js";
import { baseMapHtml, extentOf, mapCard, stateFrame } from "../src/features/state/map.js";
import type { StateReads } from "../src/features/state/read.js";
import { STATE_MAP_DOTS_MAX } from "../src/features/state/rules.js";

const NRW = { lat0: 50.33, lon0: 5.97, lat1: 52.47, lon1: 9.39 };
const viewBox = (html: string): number[] => (/viewBox="([^"]+)"/u.exec(html)?.[1] ?? "").split(" ").map(Number);

describe("the Land page's map (viafrei-web#93)", () => {
  it("projects as the asset does: the 9° meridian is E 500 km, the frame's origin its own", () => {
    expect(utm32(51, 9).e).toBeCloseTo(500_000, 3);
    const p = frameOf(51, 9);
    expect(p.x).toBeCloseTo(500 - VG2500.originEKm, 6);
    expect(frameOf(52, 9).y).toBeLessThan(p.y);
  });

  it("reads the extent only when all four corners are numbers", () => {
    expect(extentOf({ extent: NRW })).toEqual(NRW);
    for (const bad of [null, {}, { extent: null }, { extent: { ...NRW, lat1: "52" } }, { extent: { ...NRW, lon0: Number.NaN } }, { extent: [1, 2, 3, 4] }]) expect(extentOf(bad)).toBeNull();
  });

  it("says so where the extent did not come, and draws no card where the answer has none", () => {
    expect(mapCard("de", "04", { facts: null } as unknown as StateReads)).toContain("statepage__failed");
    expect(mapCard("de", "04", { facts: { data: {} } } as unknown as StateReads)).toBe("");
  });

  it("frames a city-state at least 30 km a side, with the margin, centred on its box", () => {
    const f = stateFrame({ lat0: 53.55, lon0: 8.75, lat1: 53.56, lon1: 8.76 });
    expect(f.w).toBeCloseTo(30 + 2 * 30 * 0.08, 6);
    expect(f.h).toBeCloseTo(f.w, 6);
    const c = frameOf(53.555, 8.755);
    expect(f.x + f.w / 2).toBeCloseTo(c.x, 0);
    expect(f.y + f.h / 2).toBeCloseTo(c.y, 0);
    const big = stateFrame(NRW);
    expect(big.w).toBeGreaterThan(200);
  });

  it("draws the outline and borders framed to the Land, a dot of its kind per item, the BKG credit, and the dots' sources", () => {
    const html = baseMapHtml("en", "North Rhine-Westphalia", NRW, [
      { kind: "closure", lat: 51.2, lon: 7 },
      { kind: "jam", lat: 51.4, lon: 7.2 },
      { kind: "roadworks", lat: 51.5, lon: 7.4 },
      { kind: "warning", lat: 51.6, lon: 7.6 },
      { kind: "other", lat: 51.7, lon: 7.8 },
    ], `<footer class="statepage__src">Autobahn</footer>`, "");
    expect(html).toContain(`d="${VG2500.outline}"`);
    expect(html).toContain(`d="${VG2500.borders}"`);
    const f = stateFrame(NRW);
    expect(viewBox(html)).toEqual([f.x, f.y, f.w, f.h].map((n) => Math.round(n * 10) / 10));
    expect(all(html, "circle").map((c) => c.attrs["class"])).toEqual(["closure", "jam", "roadworks", "warning", "warning"].map((k) => `stmap-dot stmap-dot--${k}`));
    expect(text(first(html, "#stmap-t") ?? { text: "" })).toBe("Map of North Rhine-Westphalia with the motorway items that have a position: 5.");
    expect(html).toContain(VG2500_CREDIT_DE);
    expect(all(html, "footer.statepage__src").map((e) => text(e))).toContain("Autobahn");
  });

  it("caps the dots, escapes the Land's name, and prints the dots' sources only when a dot is drawn", () => {
    const many = Array.from({ length: STATE_MAP_DOTS_MAX + 5 }, () => ({ kind: "jam", lat: 51, lon: 7 }));
    expect(all(baseMapHtml("de", "X", NRW, many, "", ""), "circle")).toHaveLength(STATE_MAP_DOTS_MAX);
    const none = baseMapHtml("de", "<b>&", NRW, [], `<footer>dots</footer>`, "");
    expect(all(none, "footer").map((e) => text(e))).not.toContain("dots");
    expect(none).toContain("&lt;b&gt;&amp;");
    expect(none).toContain(VG2500_CREDIT_DE);
  });
});

describe("the Land's strip of today (viafrei-web#93)", () => {
  const day = { hours: [{ hour: 0, observed: true, reached: true, jams: 1, items: [{ headline: "A1 | X - Y", subtitle: null }] }, { hour: 1, observed: false, reached: false, jams: 0, items: [] }] };
  it("names its section, heading and panels by the id it is given; the motorway page keeps mw-tl", () => {
    const st = timelineHtml("de", day, { gap: false }, "st-tl");
    const sec = first(st, "#st-tl");
    expect([sec?.tag, sec?.attrs["class"], sec?.attrs["aria-labelledby"]]).toEqual(["section", "timeline", "st-tl-h"]);
    const h = sec && first(sec, "h3");
    expect([h?.attrs["id"], h?.attrs["class"]]).toEqual(["st-tl-h", "timeline__head"]);
    expect(st).toContain(`href="#st-tl-00"`);
    expect(st).toContain(`id="st-tl-00"`);
    expect(st).not.toContain("mw-tl");
    expect(timelineHtml("de", day, { gap: false })).toContain(`id="mw-tl"`);
  });
});
