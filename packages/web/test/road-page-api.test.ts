/**
 * A road page from viafrei-api's proposed `listRoadSituations` (`WEB_API_SOURCES=road`): the main app's model (groups,
 * one item per publication credited to every feed that read it, the counts, the main place), its fragment contract
 * read by `roadHeadOf`, the 301 for another spelling, and today's API (the operation not served) a 503, never a 404.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { metaOf } from "../src/home/germany-now.js";
import type { BlockRead } from "../src/blocks/common.js";
import { groupOf, readRoadPage, resolveRoadPageFromApi, roadPageModel, roadQueryOf, ROAD_SITUATIONS_READ } from "../src/blocks/road-page.js";
import { API_BASE, createApiMock, exampleOf, type ApiMock, type MockReply } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const NOW = new Date("2026-12-01T18:45:25Z");
const api = (o: { offered?: boolean; respond?: (url: URL) => MockReply } = {}) => {
  const m = createApiMock({ offered: o.offered === false ? [] : ["listRoadSituations"], ...(o.respond === undefined ? {} : { respond: { listRoadSituations: o.respond } }) });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
type Ex = { data: { road: string; state: string | null; more: boolean; items: Record<string, unknown>[] }; meta: Record<string, unknown> };
const readOf = (ex: Ex): BlockRead => ({ data: ex.data, meta: metaOf(ex.meta)!, heldMs: 0, stale: false });

describe("the road page from listRoadSituations", () => {
  it("asks the road by its API name, the Land for a Land's road, the page's bound", async () => {
    expect(roadQueryOf("b51")).toEqual({ road: "B51", state: null });
    expect(roadQueryOf("b96n")).toEqual({ road: "B96n", state: null });
    expect(roadQueryOf("nw/l249")).toEqual({ road: "L249", state: "05" });
    expect(roadQueryOf("sn/s84")).toEqual({ road: "S84", state: "14" });
    const { m, cache } = api();
    await readRoadPage(cache, "de", "nw/l249", { now: () => NOW });
    expect(Object.fromEntries(m.calls[0]!.url.searchParams)).toEqual({ state: "05", limit: String(ROAD_SITUATIONS_READ), lang: "de" });
    expect(m.calls[0]!.url.pathname).toBe("/v1/roads/L249/situations");
  });

  it("groups as the main app: in force on a fresh feed now, ended within 7 days, open on a fresh feed announced, else not shown", () => {
    const d = (iso: string): Date => new Date(iso);
    expect(groupOf({ inForce: true, fresh: true, endedAt: null, closedAt: null }, NOW)).toBe("now");
    expect(groupOf({ inForce: true, fresh: false, endedAt: null, closedAt: null }, NOW)).toBeNull();
    expect(groupOf({ inForce: false, fresh: true, endedAt: d("2026-11-28T09:00:00Z"), closedAt: null }, NOW)).toBe("ended");
    expect(groupOf({ inForce: false, fresh: true, endedAt: d("2026-11-20T09:00:00Z"), closedAt: null }, NOW)).toBeNull();
    expect(groupOf({ inForce: false, fresh: true, endedAt: null, closedAt: null }, NOW)).toBe("soon");
  });

  it("one publication from two feeds is one item credited to both; a row of a feed the answer does not credit is not shown", () => {
    const ex = exampleOf<Ex>("listRoadSituations");
    const twin = { ...ex.data.items[0]!, feedKey: "twin", sourceFamily: "twin" };
    const lines = ex.meta["attribution"] as Record<string, unknown>[];
    ex.meta["attribution"] = [...lines, { ...lines[0], family: "twin", text: "Twin-Feed, dl-de/by-2-0" }];
    ex.data.items.push(twin, { ...ex.data.items[1]!, publicationId: "pub-3", sourceFamily: "unknown" });
    const m = roadPageModel(readOf(ex), NOW)!;
    expect(m.items.map((i) => [i.group, i.families])).toEqual([
      ["now", ["nrw_strassen", "twin"]],
      ["ended", ["nrw_strassen"]],
    ]);
    expect(m.counts).toEqual({ closures: 1, works: 0, other: 0 });
    expect(m.mainPlace).toEqual({ ags: "05515000", name: "Münster", slug: "muenster" });
    expect(m.indexable).toBe(true);
    expect(m.road).toBe("B 51");
  });

  it("writes the fragment contract: the head on the root, the first block, the groups, the places, every owed line", async () => {
    const { cache } = api();
    const a = await resolveRoadPageFromApi("de", "b51", cache, { now: () => NOW });
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.path).toBe("/de/road/b51");
    expect(a.head.road).toBe("B 51");
    expect(a.head.title).toBe("B 51 Münster: Sperrung, Baustelle aktuell – ViaFrei");
    expect(a.head.robots).toBe("index, follow");
    expect(a.head.place).toEqual({ name: "Münster", path: "/de/place/muenster" });
    expect(a.head.lastmod).toBe("2026-11-28");
    const h = a.head.html;
    expect(h).toContain('id="page-first"');
    expect(h).toContain('id="road-now"');
    expect(h).toContain('id="road-ended"');
    expect(h).toContain("Fahrbahnerneuerung");
    expect(h).toContain("Straßen.NRW");
    expect(h).not.toMatch(/undefined|null|\{[a-z]+\}/u);
    // a translated page never prints the publisher's German words
    const en = await resolveRoadPageFromApi("en", "b51", cache, { now: () => NOW });
    expect(en.kind === "page" && en.head.html.includes("Fahrbahnerneuerung")).toBe(false);
  });

  it("another spelling is a 301, no road the 404 page, today's API (no such operation) and a failure 503", async () => {
    const { cache } = api();
    expect(await resolveRoadPageFromApi("de", "B51", cache)).toEqual({ kind: "redirect", to: "/de/road/b51" });
    expect(await resolveRoadPageFromApi("de", "k12", cache)).toEqual({ kind: "missing" });
    const off = api({ offered: false });
    expect(await resolveRoadPageFromApi("de", "b51", off.cache)).toEqual({ kind: "unavailable" });
    const down = api({ respond: () => ({ status: 503, body: { status: 503, code: "unavailable" } }) });
    expect((await resolveRoadPageFromApi("de", "b51", down.cache)).kind).toBe("unavailable");
  });
});
