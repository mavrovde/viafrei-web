/**
 * A motorway page's fuel layer from viafrei-api (`listMotorwayFuelOptions`, proposed) and the choice it is asked for
 * (`lib/motorway-choice.ts`): the address's stretch and direction read against the road's junctions and sent as
 * `from_exit`, `to_exit` (the stations serve both carriageways: no direction is sent); the person gate; no price
 * without the ruling's line.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { fuelAskAnchorOf, motorwayFuelApiRoute, motorwayFuelStationOf, noCurrentPrice } from "../src/blocks/motorway-fuel.js";
import { BUDGET_REASONS, type PostLike } from "../src/lib/fuel-refresh.js";
import { API } from "./refresh-api.js";
import { choiceJunctionsOf, choiceOf, segmentsAsk } from "../src/lib/motorway-choice.js";
import { API_BASE, createApiMock, exampleOf, type ApiMock, type MockReply } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const NOW = new Date("2026-12-01T18:45:25Z");
// a synthetic road running north: its first junction in the south
const EXITS = [
  { id: "58:1:1", number: "1", name: "AS Südstadt", kind: "junction", state: "09", lat: 48.0, lon: 11.0, km: 0, order: 1 },
  { id: "58:1:2", number: "2", name: "AS Mittelort", kind: "junction", state: "09", lat: 48.5, lon: 11.1, km: 55.2, order: 2 },
  { id: "58:1:3", number: "3", name: "AK Kreuzfeld", kind: "interchange", state: "09", lat: 49.0, lon: 11.2, km: 110.4, order: 3 },
  { id: "58:1:4", number: "4", name: "AS Nordheim", kind: "junction", state: "09", lat: 49.5, lon: 11.3, km: 166.0, order: 4 },
];
const list = (): MockReply => {
  const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listMotorways");
  ex.data = [{ ...ex.data[0], road: "A3", name: "A3", exits: EXITS }];
  return { status: 200, body: ex };
};
const js = choiceJunctionsOf([{ road: "A3", exits: EXITS }], "A3")!;

describe("the motorway choice from the API's junctions", () => {
  it("reads a stretch, an exit and a direction back, and writes the canonical path and the API's query", () => {
    expect(js.map((j) => j.name)).toEqual(["Südstadt", "Mittelort", "Kreuzfeld", "Nordheim"]);
    const c = choiceOf(js, segmentsAsk(["mittelort-to-kreuzfeld", "towards-nordheim"]));
    expect(c).toEqual({ stretch: { lo: 1, hi: 2 }, dir: "pos", path: "/mittelort-to-kreuzfeld/towards-nordheim", query: { from_exit: "58:1:2", to_exit: "58:1:3", direction: "north" } });
    // read backwards: the same stretch, its canonical spelling
    expect(choiceOf(js, segmentsAsk(["kreuzfeld-to-mittelort"])).path).toBe("/mittelort-to-kreuzfeld");
    expect(choiceOf(js, segmentsAsk(["exit-2-mittelort"])).query).toEqual({ from_exit: "58:1:2", to_exit: "58:1:2" });
    expect(choiceOf(js, segmentsAsk(["towards-suedstadt"])).query).toEqual({ direction: "south" });
    // the whole road is no stretch; a segment naming nothing here is ignored
    expect(choiceOf(js, segmentsAsk(["suedstadt-to-nordheim"]))).toEqual({ stretch: null, dir: null, path: "", query: {} });
    expect(choiceOf(js, segmentsAsk(["nowhere-to-elsewhere"])).path).toBe("");
    // the form's fields answer with the same path
    expect(choiceOf(js, { from: "kreuzfeld", to: "mittelort", dir: "neg" }).path).toBe("/mittelort-to-kreuzfeld/towards-suedstadt");
  });
});

const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" };
const frag = (q: string, headers: Record<string, string> = PERSON): Request => new Request(`http://site.test/fragment/motorway-fuel?${q}`, { headers });
const api = (respond: Record<string, (url: URL) => MockReply> = {}, offered = true) => {
  const m = createApiMock({ offered: offered ? ["listMotorwayFuelOptions"] : [], respond: { listMotorways: list, ...respond } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};

describe("the motorway fuel layer from the API", () => {
  it("a person's view of a stretch: the junctions, then the stations of that stretch (no direction asked), with the ruling's line", async () => {
    const { m, cache } = api();
    const r = await motorwayFuelApiRoute(frag("road=A3&lang=de&stretch=mittelort-to-kreuzfeld&towards=towards-nordheim"), { cache, timeoutMs: 2_000, now: () => NOW });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(m.calls.map((c) => c.operationId)).toEqual(["listMotorways", "listMotorwayFuelOptions"]);
    expect(Object.fromEntries(m.calls[1]!.url.searchParams)).toMatchObject({ from_exit: "58:1:2", to_exit: "58:1:3" });
    expect(m.calls[1]!.url.searchParams.has("direction")).toBe(false);
    const html = await r.text();
    expect(html.startsWith('<div class="motorway-fuel">')).toBe(true);
    expect(html).toContain("Rasthof Pentling");
    expect(html).toContain("1,899");
    expect(html).toContain("Tankerkönig");
    expect(html).toContain("MTS-K");
    expect(html).not.toMatch(/undefined|null|\{[a-z]+\}/u);
  });

  it("the bare road asks no junctions; not a person's view: the sentence, no read; today's API (not served) or no ruling line: 502", async () => {
    const bare = api();
    expect((await motorwayFuelApiRoute(frag("road=A3&lang=en"), { cache: bare.cache, timeoutMs: 2_000, now: () => NOW })).status).toBe(200);
    expect(bare.m.calls.map((c) => c.operationId)).toEqual(["listMotorwayFuelOptions"]);
    const bot = api();
    const b = await motorwayFuelApiRoute(frag("road=A3&lang=de", { "user-agent": "Googlebot/2.1" }), { cache: bot.cache, timeoutMs: 2_000 });
    expect(b.status).toBe(200);
    expect(await b.text()).not.toMatch(/\d,\d{3}/u);
    expect(bot.m.calls).toEqual([]);
    expect((await motorwayFuelApiRoute(frag("road=A3&lang=de"), { cache: api({}, false).cache, timeoutMs: 2_000 })).status).toBe(502);
    const noLine = api({
      listMotorwayFuelOptions: () => {
        const ex = exampleOf<{ data: unknown; meta: Record<string, unknown> }>("listMotorwayFuelOptions");
        ex.meta["notes"] = { condition: [], purpose: [] };
        return { status: 200, body: ex };
      },
    });
    expect((await motorwayFuelApiRoute(frag("road=A3&lang=de"), { cache: noLine.cache, timeoutMs: 2_000 })).status).toBe(502);
    expect((await motorwayFuelApiRoute(frag("road=X3&lang=de"), { cache: noLine.cache, timeoutMs: 2_000 })).status).toBe(404);
  });

  it("#712: a stretch with no current price asks a refresh about its anchor, then re-reads and says what it did", async () => {
    const stale = () => {
      const ex = exampleOf<{ data: { stations: { prices: Record<string, unknown>[] }[] }; meta: Record<string, unknown> }>("listMotorwayFuelOptions");
      for (const st of ex.data.stations) st.prices = st.prices.map((p) => ({ ...p, current: false }));
      return { status: 200, body: ex };
    };
    const asked: string[] = [];
    const door = (state: string): PostLike => (url, init) => {
      asked.push(String(init.body));
      return Promise.resolve({ status: 201, json: () => Promise.resolve({ data: { state, settledAt: "2026-12-01T18:45:00Z" } }) });
    };
    const { m, cache } = api({ listMotorwayFuelOptions: stale });
    const r = await motorwayFuelApiRoute(frag("road=A3&lang=de&stretch=mittelort-to-kreuzfeld"), { cache, timeoutMs: 2_000, now: () => NOW, refreshUrl: API, refreshFetch: door("refreshed") });
    const html = await r.text();
    expect(asked).toEqual(['{"source":"fuel-prices-de","subject":{"at":"pt:48.5000,11.1000","anchor":true}}']);
    expect(m.calls.map((c) => c.operationId)).toEqual(["listMotorways", "listMotorwayFuelOptions", "listMotorwayFuelOptions"]);
    expect(html).toContain('<p class="pcard__fresh pcard__fresh--refreshed">');
    expect(html.endsWith("</div>")).toBe(true);
    asked.length = 0;
    const paused = api({ listMotorwayFuelOptions: stale });
    const p = await (await motorwayFuelApiRoute(frag("road=A3&lang=de"), { cache: paused.cache, timeoutMs: 2_000, now: () => NOW, refreshUrl: API, refreshFetch: () => Promise.resolve({ status: 201, json: () => Promise.resolve({ data: { state: "refused", reason: BUDGET_REASONS[1] } }) }) })).text();
    expect(p).toContain("pcard__fresh--paused");
    // a current price: nothing is asked
    const fresh = api();
    await motorwayFuelApiRoute(frag("road=A3&lang=de"), { cache: fresh.cache, timeoutMs: 2_000, now: () => NOW, refreshUrl: API, refreshFetch: door("refreshed") });
    expect(asked).toEqual([]);
    expect(fresh.m.calls.map((c) => c.operationId)).toEqual(["listMotorwayFuelOptions"]);
  });

  it("the anchor is the junction nearest the stretch's middle, rounded to four places", () => {
    expect(fuelAskAnchorOf(js, null)).toBe("pt:48.5000,11.1000");
    expect(fuelAskAnchorOf(js, choiceOf(js, segmentsAsk(["kreuzfeld-to-nordheim"])))).toBe("pt:49.0000,11.2000");
    expect(fuelAskAnchorOf([], null)).toBeNull();
    expect(noCurrentPrice({ stations: [] })).toBe(true);
    expect(noCurrentPrice(null)).toBe(false);
  });
});

describe("a station as listMotorwayFuelOptions states it", () => {
  const station = (): Record<string, unknown> => structuredClone((exampleOf<{ data: { stations: Record<string, unknown>[] } }>("listMotorwayFuelOptions", "a3").data.stations[0])!);
  it("its service area by name (null at a junction or an unnamed area); closed by its hours or as it reported itself", () => {
    expect(motorwayFuelStationOf(station())?.serviceArea).toBe("Rasthof Pentling");
    expect(motorwayFuelStationOf({ ...station(), serviceArea: null })?.serviceArea).toBeNull();
    expect(motorwayFuelStationOf(station())?.closed).toBe(false);
    expect(motorwayFuelStationOf({ ...station(), reportedClosed: true })?.closed).toBe(true);
    expect(motorwayFuelStationOf({ ...station(), openingState: "closed" })?.closed).toBe(true);
  });
});
