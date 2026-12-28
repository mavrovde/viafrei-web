/**
 * The road hub (GSC 2026-12-21: road pages reached from the sitemap alone): `/<lang>/road` links every road page the
 * road catalogue lists — Bundesstraßen first, then each Land's under its name — and `?land=<key>` one Land's part.
 * Only road page ids are linked; the head is unique and within the lengths; the trail and graph go through the hub.
 */
import { describe, expect, it } from "vitest";
import { landKeyOfRoad, roadIndexHtml, roadIndexLand, roadIndexPath } from "../src/lib/road-index.js";
import { roadCrumbs, roadIndexJsonLd, roadsCrumbs, structuredData } from "../src/site/structured-data.js";
import { fitDescription, fitTitle, pageMeta } from "../src/site/meta.js";
import { trafficCard } from "../src/features/state/traffic.js";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { all, first, text } from "@viafrei/design/testing";

const IDS = ["b96", "he/l3047", "b2", "by/s2", "he/l249", "k123", "a1", "b10"];
const hrefs = (html: string): string[] => [...html.matchAll(/href="([^"]+)"/gu)].map((m) => m[1] ?? "");

describe("the road hub", () => {
  it("lists the Bundesstraßen first by number, then each Land's roads under its name; no K or A road", () => {
    const html = roadIndexHtml("de", IDS, null);
    expect(hrefs(html)).toEqual(["/de/road/b2", "/de/road/b10", "/de/road/b96", "/de/road/he/l249", "/de/road/he/l3047", "/de/road/by/s2"]);
    for (const [id, name] of [["land-06", "Hessen"], ["land-09", "Bayern"]] as const) {
      const h = first(html, `h2#${id}`);
      expect(h === null ? null : text(h), id).toBe(name);
      expect(h?.attrs["translate"], id).toBe("no");
    }
    expect(html).not.toContain("land-01");
  });
  it("the first page of a group's roads is open, the rest folds: a group may hold hundreds", () => {
    const html = roadIndexHtml("de", Array.from({ length: 12 }, (_, i) => `b${String(i + 1)}`), null);
    expect(hrefs(html)).toHaveLength(12);
    expect(all(html, "details a")).toHaveLength(7);
  });
  it("?land= gives one Land's roads and the way back; a Land with none says so", () => {
    expect(hrefs(roadIndexHtml("en", IDS, "06"))).toEqual(["/en/road/he/l249", "/en/road/he/l3047", "/en/road"]);
    const none = roadIndexHtml("en", IDS, "01");
    expect(none).toContain("No state road in Schleswig-Holstein has a page of its own yet.");
    expect(hrefs(none)).toEqual(["/en/road"]);
  });
  it("reads only a Land key from ?land=, and a road's Land from its prefix", () => {
    expect(roadIndexLand(new URLSearchParams("land=06"))).toBe("06");
    for (const bad of ["land=6", "land=17", "land=00", "land=he", ""]) expect(roadIndexLand(new URLSearchParams(bad)), bad).toBeNull();
    expect(landKeyOfRoad("he/l3047")).toBe("06");
    expect(landKeyOfRoad("th/l1")).toBe("16");
    expect(landKeyOfRoad("b96")).toBeNull();
    expect(roadIndexPath("de", "06")).toBe("/de/road?land=06");
  });
  it("its head is unique per language and within the lengths a result shows", () => {
    const titles = new Set<string>();
    for (const l of LIVE_LANGS) {
      const title = t(l, "roadPages.title");
      const description = t(l, "roadPages.description");
      expect(title.length, `${l} ${title}`).toBeLessThanOrEqual(70);
      expect(description.length, `${l} ${description}`).toBeGreaterThanOrEqual(120);
      expect(description.length, `${l} ${description}`).toBeLessThanOrEqual(175);
      expect(description, l).not.toMatch(/\d/u);
      titles.add(title);
    }
    expect(titles.size).toBe(LIVE_LANGS.length);
    for (const l of ["de", "en"] as const) {
      expect(t(l, "roadPages.title").length, l).toBeLessThanOrEqual(60);
      expect(t(l, "roadPages.description").length, l).toBeLessThanOrEqual(160);
    }
  });
  it("the trail goes home → the roads → the road, and the hub's graph is a WebPage with that trail", () => {
    expect(roadsCrumbs("de").map((c) => c.path)).toEqual(["/de", "/de/road"]);
    expect(roadCrumbs("de", "B 96", "/de/road/b96").map((c) => c.path)).toEqual(["/de", "/de/road", "/de/road/b96"]);
    const g = (JSON.parse(roadIndexJsonLd("en", { title: "T", description: "D" })) as { "@graph": Record<string, unknown>[] })["@graph"];
    expect(g.map((n) => n["@type"])).toEqual(["Organization", "WebSite", "WebPage", "BreadcrumbList"]);
  });
  it("the page map's graph of the hub (`structuredData`) is the graph its route renders, in every live language", () => {
    for (const l of LIVE_LANGS) {
      // the head the layout builds (`RoadIndexPage.astro`), which is the page map's
      const meta = { title: fitTitle(t(l, "roadPages.title")), description: fitDescription(t(l, "roadPages.description")) };
      expect(meta, l).toEqual({ title: pageMeta("roads", l).title, description: pageMeta("roads", l).description });
      expect(JSON.parse(JSON.stringify(structuredData("roads", l, undefined))), l).toEqual(JSON.parse(roadIndexJsonLd(l, meta)));
    }
  });
  it("a Land page's traffic card links the Land's part of the hub, whatever the read answered", () => {
    const html = trafficCard("de", "06", { roads: { data: null, meta: { attribution: [] }, heldMs: 0, stale: false } } as unknown as Parameters<typeof trafficCard>[2], new Date("2026-12-21T10:00:00Z"));
    expect(hrefs(html)).toContain("/de/road?land=06");
  });
});
