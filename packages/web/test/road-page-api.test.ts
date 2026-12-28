/**
 * A road page from viafrei-api's `listRoadSituations`: the main app's model (groups,
 * one item per publication credited to every feed that read it, the counts, the main place), its fragment contract
 * read by `roadHeadOf`, the 301 for another spelling, and today's API (the operation not served) a 503, never a 404.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache, type ApiLane, type ApiLimiter } from "../src/api/cache.js";
import { metaOf } from "../src/shared/answer-meta.js";
import type { BlockRead } from "../src/blocks/common.js";
import { groupOf, readRoadPage, resolveRoadPageFromApi, roadKeyOf, roadPageModel, ROAD_SITUATIONS_READ } from "../src/blocks/road-page.js";
import { roadQueryOf } from "../src/blocks/road-query.js";
import { API_BASE, createApiMock, exampleOf, type ApiMock, type MockReply } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const NOW = new Date("2026-12-01T18:45:25Z");
const api = (o: { respond?: (url: URL) => MockReply } = {}) => {
  const m = createApiMock(o.respond === undefined ? {} : { respond: { listRoadSituations: o.respond } });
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
    // the API's most rows in one read (2026-12-15): the page lists every reading, never 40 and "more reports"
    expect(ROAD_SITUATIONS_READ).toBe(200);
    expect(m.calls[0]!.url.pathname).toBe("/v1/roads/L249/situations");
  });

  it("groups as the API states (the main app's rule): now and soon as given, ended within 7 days, anything else not shown", () => {
    const d = (iso: string): Date => new Date(iso);
    expect(groupOf({ group: "now", endedAt: null }, NOW)).toBe("now");
    expect(groupOf({ group: "soon", endedAt: null }, NOW)).toBe("soon");
    expect(groupOf({ group: "ended", endedAt: d("2026-11-28T09:00:00Z") }, NOW)).toBe("ended");
    expect(groupOf({ group: "ended", endedAt: d("2026-11-20T09:00:00Z") }, NOW)).toBeNull();
    expect(groupOf({ group: "ended", endedAt: null }, NOW)).toBeNull();
    expect(groupOf({ group: "later", endedAt: null }, NOW)).toBeNull();
    expect(groupOf({ group: undefined, endedAt: null }, NOW)).toBeNull();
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
    expect(m.road).toBe("B 51");
  });

  it("writes the fragment contract: the head on the root, the first block, the groups, the places, every owed line", async () => {
    const { cache } = api();
    const a = await resolveRoadPageFromApi("de", "b51", cache, { now: () => NOW });
    expect(a.state).toBe("current");
    if (a.state !== "current") return;
    expect(a.path).toBe("/de/road/b51");
    expect(a.head.road).toBe("B 51");
    // the evergreen head (seo-heads-spec 2026-12-22, owner 09:58): no Land for a Bundesstraße, no place from the items
    expect(a.head.title).toBe("B 51: Sperrung, Baustelle aktuell – ViaFrei");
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
    expect(en.state === "current" && en.head.html.includes("Fahrbahnerneuerung")).toBe(false);
  });

  it("the head is stable (owner 2026-12-22 09:58): nothing reported, roadworks only, an accident only or a closure give the identical title and description", async () => {
    const ex = exampleOf("listRoadSituations") as Ex;
    const items = (pick: (i: Record<string, unknown>) => Record<string, unknown> | null) => (): MockReply => ({ status: 200, body: { ...ex, data: { ...ex.data, items: ex.data.items.flatMap((i) => pick(i) ?? []) } } });
    const variants: readonly (((url: URL) => MockReply) | undefined)[] = [
      undefined,
      items(() => null),
      items((i) => (i["kind"] === "roadworks" ? i : null)),
      items((i) => (i["kind"] === "accident" ? i : null)),
      items((i) => ({ ...i, closes: true, group: "now" })),
    ];
    for (const lang of ["de", "en"] as const) {
      const heads: { title: string | null; description: string | null }[] = [];
      for (const respond of variants) {
        const a = await resolveRoadPageFromApi(lang, "b51", api(respond === undefined ? {} : { respond }).cache, { now: () => NOW });
        if (a.state !== "current") throw new Error(`no page: ${a.state}`);
        heads.push({ title: a.head.title, description: a.head.description });
      }
      for (const h of heads) expect(h, lang).toEqual(heads[0]);
    }
  });

  it("another spelling is the page under its own path (the 301), no road the 404 page, a failure 503", async () => {
    const { cache } = api();
    expect(await resolveRoadPageFromApi("de", "B51", cache)).toMatchObject({ state: "current", path: "/de/road/b51" });
    expect(await resolveRoadPageFromApi("de", "k12", cache)).toEqual({ state: "unknown" });
    // the API's own 404 says that there is no such road; any other 404 says nothing about it
    const own = api({ respond: () => ({ status: 404, body: { type: "https://api.viafrei.de/problems/not-found", status: 404 } }) });
    expect(await resolveRoadPageFromApi("de", "b51", own.cache)).toEqual({ state: "unknown" });
    const anybodys = api({ respond: () => ({ status: 404, body: { status: 404 } }) });
    expect(await resolveRoadPageFromApi("de", "b51", anybodys.cache)).toEqual({ state: "untold" });
    const down = api({ respond: () => ({ status: 503, body: { status: 503, code: "unavailable" } }) });
    expect((await resolveRoadPageFromApi("de", "b51", down.cache)).state).toBe("untold");
  });

  // prod 2026-12-15: the API answers a road's key upper-cased (`B33A`, its RoadPageOf), and the page that read only a
  // lower-case suffix answered every suffixed road (b33a, b96n, bw/l201b, …) unavailable: a crawler's 503, a person's
  // loading page that never resolved
  it("reads the API's key case-insensitively and writes a suffix lower case (the main app's B 96n)", async () => {
    expect(roadKeyOf("B33A")).toBe("B33a");
    expect(roadKeyOf("b33a")).toBe("B33a");
    expect(roadKeyOf("L201B")).toBe("L201b");
    expect(roadKeyOf("B51")).toBe("B51");
    for (const bad of ["A3", "K12", "B051", "B33aa", "B", 33, null]) expect(roadKeyOf(bad)).toBeNull();
    const ex = exampleOf<Ex>("listRoadSituations");
    const answer = (road: string, state: string | null) => () => ({ status: 200, body: { ...ex, data: { ...ex.data, road, state } }, headers: { "content-type": "application/json" } });
    for (const [road, id, label] of [
      ["B33A", "b33a", "B 33a"],
      ["b33a", "b33a", "B 33a"],
    ] as const) {
      const { cache } = api({ respond: answer(road, null) });
      const a = await resolveRoadPageFromApi("lv", id, cache, { now: () => NOW });
      expect(a.state).toBe("current");
      if (a.state === "current") expect(a.head.road).toBe(label);
    }
    const { cache } = api({ respond: answer("L201B", "08") });
    expect(await resolveRoadPageFromApi("fr", "BW/L201B", cache)).toMatchObject({ state: "current", path: "/fr/road/bw/l201b" });
    const a = await resolveRoadPageFromApi("fr", "bw/l201b", cache, { now: () => NOW });
    expect(a.state).toBe("current");
    if (a.state === "current") {
      expect(a.head.road).toBe("L 201b");
      expect(a.head.title).toContain("L 201b");
    }
  });

  // prod 2026-12-15: the road page's own read went in the card lane, behind every other page's card reads (65–120
  // queued), and failed at its deadline: a crawler's 503 at 1.8 s with the limiter full
  it("asks its own read in the first lane, the live map's reads as cards", async () => {
    // the road's read is asked first and synchronously (the live map's after it), so the limiter's first acquire is its
    const lanes: ApiLane[] = [];
    const limiter: ApiLimiter = {
      acquire: (lane) => {
        lanes.push(lane);
        return Promise.resolve(() => undefined);
      },
      stats: () => ({ max: 16, inFlight: 0, background: 0, queued: 0 }),
    };
    const m = createApiMock();
    mocks.push(m);
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, limiter });
    await readRoadPage(cache, "de", "b51", { now: () => NOW });
    expect(m.calls[0]!.url.pathname).toBe("/v1/roads/B51/situations");
    // and its lasting facts with it: they are the page's own content, not a card's
    expect(m.calls[1]!.url.pathname).toBe("/v1/roads/B51/facts");
    expect(lanes.slice(0, 2)).toEqual(["first", "first"]);
    expect(lanes.length).toBeGreaterThan(2);
    expect(lanes.slice(2).every((l) => l === "card")).toBe(true);
  });
});
