/**
 * Text the site writes into a page is built from its source values and escaped once, where it is written. It is never
 * recovered from HTML the site built itself, by stripping tags and unescaping. A junction's name in the radius map's
 * SVG and in a mark's label, and the place Ampel's reason in a place page's first block, are checked with a value that
 * looks like markup (`<script>`), one that looks escaped (`&lt;script&gt;`) and one escaped twice (`&amp;lt;`). Each
 * comes out escaped exactly once: the reader sees the value as it was given.
 */
import { describe, expect, it } from "vitest";
import { all } from "@viafrei/design/testing";
import { esc } from "@viafrei/design";
import { renderMotorwayAround } from "../src/features/motorway/around-block.js";
import { aroundMapSvg } from "../src/features/motorway/around-map.js";
import { junctionHtml, junctionText } from "../src/features/motorway/around-words.js";
import { aroundJunctionsOf, aroundOf, type Around, type AroundItem } from "../src/features/motorway/around.js";
import { placeAmpelHtml, placeAmpelReason, placeFirstHtml } from "../src/blocks/place-cards.js";
import type { BlockRead } from "../src/blocks/common.js";
import { exampleOf } from "./api-mock.js";

const TRICKY = ["<script>alert(1)</script>", "&lt;script&gt;", "&amp;lt;"] as const;
/** Each value escaped exactly once, written out by hand, so the check does not lean on the escaper under test. */
const ONCE: Readonly<Record<(typeof TRICKY)[number], string>> = {
  "<script>alert(1)</script>": "&lt;script&gt;alert(1)&lt;/script&gt;",
  "&lt;script&gt;": "&amp;lt;script&amp;gt;",
  "&amp;lt;": "&amp;amp;lt;",
};

describe("a junction's words: from its values, escaped once where written", () => {
  for (const name of TRICKY) {
    for (const lang of ["de", "en"] as const) {
      it(`${lang}: the junction named ${JSON.stringify(name)}`, () => {
        const j = { type: "AS" as const, name };
        // the words are the value itself, untouched
        expect(junctionText(lang, j)).toContain(name);
        // the HTML holds it escaped once, never raw and never twice
        const html = junctionHtml(lang, j);
        expect(html).toContain(ONCE[name]);
        expect(html).not.toContain("<script");
        expect(all(html, "script")).toEqual([]);
        expect(html).not.toContain(esc(ONCE[name]));
      });
    }
  }
  it("a name holding a replacement pattern ($&) is written as given, never expanded", () => {
    expect(junctionHtml("en", { type: "AS", name: "Nord$&Süd" })).toContain("Nord$&amp;Süd");
    expect(junctionText("en", { type: "AS", name: "Nord$&Süd" })).toContain("Nord$&Süd");
  });
  it("the jam's last exit line keeps a name holding $& as given, never expanded", () => {
    const a0 = aroundOf("A3", exampleOf("getMotorwayAround", "a3").data, aroundJunctionsOf(exampleOf("listMotorways").data, "A3"));
    expect(a0).not.toBeNull();
    const base = a0 as Around;
    const j = { id: "j-1", type: "AS" as const, no: "5", name: "Nord$&Süd", lat: base.nearest.lat, lon: base.nearest.lon };
    const item: AroundItem = {
      kind: "jam", id: null, along: 0, name: null, metres: 500, side: null, j: null, lat: base.nearest.lat, lon: base.nearest.lon, situation: null,
      jam: { where: "ahead", lastExit: 0, lastRest: null, toEndM: 1000, toEndMin: 2, weather: null, dark: false },
    };
    const a: Around = { ...base, junctions: [j], items: [item] };
    const read = { data: null, meta: { requestId: "t", generatedAt: "2026-12-13T12:00:00Z", language: "en", asOf: "2026-12-13T12:00:00Z", attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} }, heldMs: 0, stale: false } as unknown as BlockRead;
    const html = renderMotorwayAround("en", a, { how: "manual", radius: { km: 5, fallback: false } }, read, new Date("2026-12-13T12:00:00Z"));
    const jam = /<span class="mwa__jam">([\s\S]*?)<\/span>/u.exec(html)?.[1] ?? "";
    expect(jam).toContain("Nord$&amp;Süd");
    // the old plain-string replacement wrote the marker's own text where $& stood
    expect(jam).not.toContain("Nord\u0000");
  });

  for (const name of TRICKY) {
    it(`the radius map's entry text and marks: the junction named ${JSON.stringify(name)}`, () => {
      const a0 = aroundOf("A3", exampleOf("getMotorwayAround", "a3").data, aroundJunctionsOf(exampleOf("listMotorways").data, "A3"));
      expect(a0).not.toBeNull();
      const base = a0 as Around;
      // off the road, the entry junction is named beside its mark: one junction near the position, named as given
      const j = { id: "j-1", type: "AS" as const, no: "5", name, lat: base.nearest.lat, lon: base.nearest.lon };
      const a: Around = { ...base, onRoad: false, entry: { j: 0, metres: 1200 }, junctions: [j] };
      const { svg } = aroundMapSvg("en", a, { how: "manual" });
      expect(svg).not.toContain("<script");
      expect(all(svg, "script")).toEqual([]);
      expect(svg).toMatch(new RegExp(`<text class="mwa-entry-t"[^>]*>[^<]*${ONCE[name].replace(/[$()]/gu, "\\$&")}[^<]*</text>`, "u"));
      expect(svg).not.toContain(esc(ONCE[name]));
    });
  }
});

describe("the place Ampel's reason in the first block: from the reads, escaped once where written", () => {
  const roads = (data: Record<string, unknown>): BlockRead => ({ data, meta: { generatedAt: "2026-12-13T12:00:00Z", attribution: [], notesByFamily: {} } as unknown as BlockRead["meta"], heldMs: 0, stale: false });
  const now = new Date("2026-12-13T12:00:00Z");

  it("the reason's words are the Ampel list's first reason, without markup", () => {
    const r = roads({ lamp: "red", situations: [], lampReasons: [{ reason: "road_closed", lamp: "red", count: 2 }] });
    const text = placeAmpelReason("en", r, null, new Date("2026-12-01T18:45:00Z"));
    expect(text).toBeDefined();
    const ampel = placeAmpelHtml("en", "Testort", r, null, now);
    const li = /<li class="ampel__reason[^"]*">([\s\S]*?)<\/li>/u.exec(ampel)?.[1] ?? "";
    // the list item says the same words, escaped once
    expect(li).toContain(esc(text!.split(" · ")[0]!));
    expect(li).toContain(esc(text!.split(" · ")[1]!));
  });

  for (const reason of TRICKY) {
    it(`a reason reading ${JSON.stringify(reason)} is the first block's sentence, escaped exactly once`, () => {
      const r = roads({ lamp: "red", situations: [] });
      const html = placeFirstHtml("en", '<div class="ampel ampel--red"></div>', reason, r, [], now);
      expect(html).toContain(ONCE[reason]);
      expect(html).not.toContain("<script");
      expect(all(html, "script")).toEqual([]);
      expect(html).not.toContain(esc(ONCE[reason]));
    });
  }
});
