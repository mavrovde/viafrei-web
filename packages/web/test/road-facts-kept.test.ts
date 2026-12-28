/**
 * What the site keeps of a road's facts (`api/road-facts-kept.ts`): no filling station, no fuel source, no note of one is
 * ever held, whatever rules a cache has; the rest is held, and an old copy answers while a new one is asked for. A
 * view's own read (`visitor`) has the answer whole and leaves nothing behind.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache, type CacheRule } from "../src/api/cache.js";
import { SITE_CACHE_RULES } from "../src/api/cache/site-rules.js";
import type { ApiEnvelope } from "../src/api/client.js";
import { withoutFuel } from "../src/api/road-facts-kept.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { apiProblemsOf, inApiProblems, newApiProblems } from "../src/lib/api-problems.js";
import { setLogSink } from "../src/lib/log.js";
import { API_BASE, createApiMock, exampleOf, problem, type ApiMock, type MockReply } from "./api-mock.js";

type Json = Record<string, unknown>;
type Ex = { data: Json; meta: Json };
const example = (): Ex => exampleOf<Ex>("getRoadFacts");
const FUEL = /tankerkoenig|Tankstelle|Rastbrand|Verbraucher|gamma|"fuel"/u;
const HOUR = 3_600_000;
const FACTS = "/v1/roads/{road}/facts";
const cut = (e: Json): Ex => withoutFuel(e as unknown as ApiEnvelope<unknown>) as unknown as Ex;

describe("the answer without its filling stations", () => {
  it("the contract's example: every other field as it was, nothing of the fuel source", () => {
    const { data, meta } = example();
    expect(JSON.stringify({ data, meta })).toMatch(FUEL);
    const kept = cut({ data, meta });
    expect(JSON.stringify(kept)).not.toMatch(FUEL);
    const { fuel, ...lasting } = data;
    expect(fuel).toBeDefined();
    expect(kept.data).toEqual(lasting);
    expect(kept.meta).toEqual({
      requestId: meta["requestId"], generatedAt: meta["generatedAt"], language: meta["language"], asOf: null, warnings: [],
      attribution: (meta["attribution"] as Json[]).slice(0, 3), freshness: (meta["freshness"] as Json[]).slice(0, 3), notes: { condition: [], purpose: [] }, notesByFamily: {},
    });
  });
  it("a source of energy stays for the charging sites and car parks shown of it; a note stays while a kept source states it, or none is named for it", () => {
    const source = (family: string, domain = "energy"): Json => ({ family, domain });
    const note = (...purpose: string[]): Json => ({ condition: [], purpose });
    const { meta } = cut({
      data: { charging: { nearest: [{ sourceFamily: "charge" }] }, parking: { nearest: [{ sourceFamily: "park" }] }, fuel: { nearest: [{ sourceFamily: "fuel" }] } },
      meta: { attribution: [source("list", "roads"), source("charge"), source("park"), source("fuel"), "x"], notes: { condition: ["loose"], purpose: ["both", "of fuel", "of charge"] }, notesByFamily: { charge: note("both", "of charge"), fuel: note("both", "of fuel") } },
    });
    expect((meta["attribution"] as Json[]).map((a) => a["family"])).toEqual(["list", "charge", "park"]);
    expect(meta["notes"]).toEqual({ condition: ["loose"], purpose: ["both", "of charge"] });
    expect(Object.keys(meta["notesByFamily"] as Json)).toEqual(["charge"]);
  });
  it("with a source left out, a count over more than the rows listed goes too: that source may be in it", () => {
    const row = (sourceFamily: string): Json => ({ sourceFamily });
    const totals = (fuel: readonly Json[]): unknown[] => {
      const data = { charging: { total: 9, nearest: [row("charge")] }, parking: { total: 1, nearest: [row("park")] } };
      const kept = cut({ data, meta: { attribution: [{ family: "charge", domain: "energy" }, { family: "park", domain: "parking" }, ...fuel] } });
      expect((kept.data["charging"] as Json)["nearest"]).toEqual([row("charge")]);
      expect(JSON.stringify(kept)).not.toContain("fuel");
      return [(kept.data["charging"] as Json)["total"], (kept.data["parking"] as Json)["total"]];
    };
    expect(totals([])).toEqual([9, 1]);
    expect(totals([{ family: "fuel", domain: "energy" }])).toEqual([null, 1]);
  });
  it("a field nobody has read yet is not kept; no such answer has no data, and a missing meta nothing in it", () => {
    expect(cut({ data: { road: "B51", hydrogen: 1 }, meta: { related: [] } }).data).toEqual({ road: "B51" });
    expect(cut({ data: "x", meta: { language: "de", asOf: "y" } })).toStrictEqual({ data: null, meta: { language: "de" } });
    expect(cut({ data: [] })).toStrictEqual({ data: null, meta: {} });
  });
});

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const setup = (rules: Readonly<Record<string, CacheRule>> = SITE_CACHE_RULES as Readonly<Record<string, CacheRule>>) => {
  const start = 1000 * HOUR; // a clock far from its zero, as the real one
  let t = start;
  let reply = (): MockReply => ({ status: 200, body: exampleOf("getRoadFacts") });
  const m = createApiMock({ respond: { getRoadFacts: () => reply() } });
  mocks.push(m);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, name: "site", rules, now: () => t });
  const get = (visitor = false, road = "B51") => cache.get<Json>(FACTS, { road }, { apiLang: "de", ...(visitor ? { visitor } : {}) });
  return { m, cache, get, at: (ms: number) => (t = start + ms), answer: (r: () => MockReply) => (reply = r) };
};
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

describe("in the site's cache", () => {
  it.each([["the site's rules", undefined], ["no rule at all", {}]] as const)("%s: no answer, held or shared, carries a station", async (_, rules) => {
    const s = setup(rules);
    for (const a of [...(await Promise.all([s.get(), s.get()])), await s.get()]) {
      expect(a.state).toBe("fresh");
      expect(JSON.stringify(a)).not.toMatch(FUEL);
      expect(JSON.stringify(a)).toContain("Nordkreuzung");
    }
    expect(s.m.calls).toHaveLength(1);
  });
  it("a view's own read has the stations and leaves nothing behind, nor changes what is held", async () => {
    const s = setup();
    expect(JSON.stringify(await s.get(true))).toMatch(FUEL);
    expect(s.cache.stats().entries).toBe(0);
    await s.get();
    expect(JSON.stringify(await s.get(true))).toMatch(FUEL);
    expect(JSON.stringify(await s.get())).not.toMatch(FUEL);
    expect(s.m.calls).toHaveLength(3);
  });
  it("one copy per road", async () => {
    const s = setup();
    await s.get();
    await s.get(false, "B52");
    expect(s.cache.stats().entries).toBe(2);
  });
});

describe("an old copy answers while a new one is asked for", () => {
  it("within its hour nothing is asked; past it the old copy answers at once, one ask renews it, and the next view has the new one", async () => {
    const s = setup();
    await s.get();
    s.at(HOUR);
    expect((await s.get()).state).toBe("fresh");
    expect(s.m.calls).toHaveLength(1);
    s.at(HOUR + 1);
    const both = await Promise.all([s.get(), s.get()]);
    expect(both.map((a) => [a.state, "ageMs" in a ? a.ageMs : null])).toEqual([["stale", HOUR + 1], ["stale", HOUR + 1]]);
    await settled();
    expect(s.m.calls).toHaveLength(2);
    expect(await s.get()).toMatchObject({ state: "fresh", ageMs: 0 });
  });
  it("counts as a stale answer on the cache's line", async () => {
    const s = setup();
    await s.get();
    s.at(HOUR + 1);
    const lines: { kind?: string; routes?: Json }[] = [];
    const restore = setLogSink((l) => lines.push(JSON.parse(l) as Json));
    await s.get();
    restore();
    await settled();
    expect(lines.filter((l) => l.kind === "api_cache_routes").map((l) => l.routes?.[FACTS])).toEqual([expect.objectContaining({ read: 1, stale: 1 })]);
  });
  it("a renewal that fails leaves the copy to answer up to a day, counts on no page's line, and is tried again by the next view", async () => {
    const s = setup();
    await s.get();
    s.answer(() => problem(503, "unavailable"));
    s.at(24 * HOUR);
    const count = newApiProblems();
    expect((await inApiProblems(count, () => withAgentClass("search", () => s.get()))).state).toBe("stale");
    await settled();
    expect(apiProblemsOf(count)).toBeUndefined();
    expect((await s.get()).state).toBe("stale");
    await settled();
    expect(s.m.calls).toHaveLength(3);
    // past a day there is no copy to show: the view asks and waits itself
    s.at(24 * HOUR + 1);
    expect((await s.get()).state).toBe("error");
    expect(s.m.calls).toHaveLength(4);
  });
  it("only where the rule says so: any other path's view waits for the renewal", async () => {
    const s = setup({ [FACTS]: { freshMs: HOUR, maxStaleMs: 2 * HOUR } });
    await s.get();
    s.at(HOUR + 1);
    expect(await s.get()).toMatchObject({ state: "fresh", ageMs: 0 });
    expect(s.m.calls).toHaveLength(2);
  });
});
