/**
 * Owner 2026-12-22: an API answer within 500 ms, a full page within 1 s. Prod on 0.19.1 held all 22 of the site's API
 * permits with 47 reads queued while the API worked on 6.8 permits' worth, and the page line could not say whether a
 * page's wait was its queue, its calls or this process. This file holds, each red on a revert:
 *  - the page line's aggregates: the permit wait, the call up to the answer's head, the body's read, the permit held
 *    past the head, the calls, the joined reads and the stages of dependent reads (`lib/page-timing.ts`);
 *  - a permit goes back at the answer's head, before the body is read (`api/cache.ts` `read`);
 *  - a person's place page reads no card for its document (`lib/place-page.ts` `placeCardsInBrowser`), a verified
 *    crawler's reads them as before;
 *  - the stages of each page group, counted by the page line itself, for a person and for a verified crawler.
 */
import { all, first, text } from "@viafrei/design/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiBodiesOpen, createApiCache, createApiLimiter, type ApiCache } from "../src/api/cache.js";
import type { ApiFetch, ApiResponse } from "../src/api/client.js";
import { withAgentClass, type AgentClass } from "../src/lib/agent-class.js";
import { inApiProblems, newApiProblems } from "../src/lib/api-problems.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { resolveFuelPageFromApi } from "../src/blocks/fuel-page.js";
import { resolveChargingPageFromApi } from "../src/lib/energy-page.js";
import { DEFAULT_PLACE_TIMEOUT_MS } from "../src/lib/env.js";
import { pageTimingOf, readBegins, type PageTiming } from "../src/lib/page-timing.js";
import { placeCardsInBrowser, resolvePlacePageStreamed } from "../src/lib/place-page.js";
import { SETTING_SPECS } from "../src/lib/settings.js";
import { resolveStationPageStreamed } from "../src/lib/station-page.js";
import { readStationIndex } from "../src/blocks/station-index.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

const BASE = "http://api.test";
const JSON_HEAD = { get: (n: string): string | null => (n === "content-type" ? "application/json" : null) };
/** Runs `fn` as one request of class `cls` and gives its page line's timing beside its answer. */
async function asPage<T>(cls: AgentClass | null, fn: () => Promise<T>): Promise<{ readonly answer: T; readonly timing: PageTiming }> {
  const req = newApiProblems();
  const answer = await withAgentClass(cls, () => inApiProblems(req, fn));
  return { answer, timing: pageTimingOf(req) };
}
/** A wait inside a stand-in answer: on the held clock of the describes below, it ends when the test moves the clock. */
const tick = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Moves the held clock on, running what falls due. */
const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

describe("a read's permit covers the API's call alone", () => {
  // a held clock (timers and `performance`): each figure below is the test's own, never the machine's speed
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it("it is free once the answer's head is read, while the body is still being read", async () => {
    const limiter = createApiLimiter(1);
    let body: (text: string) => void = () => undefined;
    const slow: ApiResponse = { status: 200, headers: JSON_HEAD, json: () => Promise.reject(new Error("unused")), text: () => new Promise<string>((r) => (body = r)) };
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(slow), env: {}, limiter });
    const read = cache.get("/v1/weather-risk", { at: "1,1" }, {});
    await pass(5);
    // the head is in, the body is not: the one permit is back, and a second read starts
    expect(limiter.stats()).toMatchObject({ inFlight: 0, queued: 0 });
    expect(apiBodiesOpen()).toBe(1);
    body(JSON.stringify({ data: { ok: true } }));
    expect((await read).state).toBe("fresh");
    expect(apiBodiesOpen()).toBe(0);
  });

  it("the rollback (WEB_API_PERMIT_AT_HEAD 0): the permit is held until the body is read, and the page line says for how long", async () => {
    expect(SETTING_SPECS.apiPermitAtHead).toMatchObject({ env: "WEB_API_PERMIT_AT_HEAD", def: 1, min: 0, max: 1 });
    const limiter = createApiLimiter(1);
    let body: (text: string) => void = () => undefined;
    const slow: ApiResponse = { status: 200, headers: JSON_HEAD, json: () => Promise.reject(new Error("unused")), text: () => new Promise<string>((r) => (body = r)) };
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(slow), env: { WEB_API_PERMIT_AT_HEAD: "0" }, limiter });
    const { answer, timing } = await asPage(null, async () => {
      const read = cache.get("/v1/weather-risk", { at: "1,1" }, {});
      await pass(20);
      // the head is in, the body is not: the permit is still this read's, and no body is counted as open
      expect(limiter.stats()).toMatchObject({ inFlight: 1 });
      expect(apiBodiesOpen()).toBe(0);
      body(JSON.stringify({ data: { ok: true } }));
      return read;
    });
    expect(answer.state).toBe("fresh");
    expect(limiter.stats()).toMatchObject({ inFlight: 0 });
    // held from the head to the body's arrival, 20 ms on the held clock
    expect(timing).toMatchObject({ heldOverMs: 20, heldOverMaxMs: 20 });
  });

  it("the bodies read outside a permit are bounded (WEB_API_BODIES_OPEN_MAX): one more keeps its permit until it is read", async () => {
    expect(SETTING_SPECS.apiBodiesOpenMax).toMatchObject({ env: "WEB_API_BODIES_OPEN_MAX", def: 22, min: 2 });
    const limiter = createApiLimiter(3);
    const bodies: ((text: string) => void)[] = [];
    const fetchImpl: ApiFetch = () => Promise.resolve({ status: 200, headers: JSON_HEAD, json: () => Promise.reject(new Error("unused")), text: () => new Promise<string>((r) => bodies.push(r)) });
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: { WEB_API_BODIES_OPEN_MAX: "2" }, limiter });
    const reads = ["1,1", "2,2", "3,3"].map((at) => cache.get("/v1/weather-risk", { at }, {}));
    await pass(5);
    // three heads are in: two bodies are read with their permits returned, the third keeps its own
    expect(apiBodiesOpen()).toBe(2);
    expect(limiter.stats()).toMatchObject({ inFlight: 1 });
    for (const b of bodies) b(JSON.stringify({ data: [] }));
    expect((await Promise.all(reads)).map((r) => r.state)).toEqual(["fresh", "fresh", "fresh"]);
    expect(apiBodiesOpen()).toBe(0);
    expect(limiter.stats()).toMatchObject({ inFlight: 0 });
  });

  it("a body that fails to arrive is open no more", async () => {
    const failing: ApiResponse = { status: 200, headers: JSON_HEAD, json: () => Promise.reject(new Error("unused")), text: () => Promise.reject(new Error("the connection dropped")) };
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(failing), env: {}, limiter: createApiLimiter(1) });
    expect(await cache.get("/v1/weather-risk", { at: "1,1" }, {})).toEqual({ state: "error" });
    expect(apiBodiesOpen()).toBe(0);
  });

  it("a refusal's problem body is read with the permit already free", async () => {
    const limiter = createApiLimiter(1);
    const seen: number[] = [];
    const refused: ApiResponse = { status: 429, headers: JSON_HEAD, json: () => (seen.push(limiter.stats().inFlight), Promise.resolve({ code: "overloaded" })) };
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(refused), env: {}, limiter });
    expect(await cache.get("/v1/weather-risk", { at: "1,1" }, {})).toEqual({ state: "error" });
    expect(seen).toEqual([0]);
  });
});

describe("the page line's aggregates over its reads", () => {
  // a held clock (timers and `performance`): each figure below is the test's own, never the machine's speed
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it("a mark's waits, sums and longest; a fresh copy is no stage, reads begun together are one", () => {
    const req = newApiProblems();
    inApiProblems(req, () => {
      const a = readBegins();
      const b = readBegins();
      a.waits();
      b.waits();
      a.queued(30);
      b.queued(70);
      a.calling();
      a.called(100);
      b.calling();
      b.called(40);
      a.bodyRead(8);
      a.heldOver(0);
      a();
      b();
      // a held fresh copy between the stages: it never waits, so it is none
      readBegins()();
      const c = readBegins();
      c.waits(true);
      c();
      const d = readBegins();
      d.waits();
      d.calling();
      d.called(20);
      d();
    });
    expect(pageTimingOf(req)).toMatchObject({ reads: 5, calls: 3, joined: 1, stages: 3, queueMs: 100, queueMaxMs: 70, callMs: 160, callMaxMs: 100, bodyMs: 8, bodyMaxMs: 8, heldOverMs: 0, heldOverMaxMs: 0 });
  });

  it("through the cache: the permit wait of a queued read, the call up to the head, the body's read, and nothing held over", async () => {
    const limiter = createApiLimiter(1);
    // each answer: its head after 30 ms, its body 20 ms after the head
    const fetchImpl: ApiFetch = async () => {
      await tick(30);
      return { status: 200, headers: JSON_HEAD, json: () => Promise.reject(new Error("unused")), text: async () => (await tick(20), JSON.stringify({ data: [] })) };
    };
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, limiter });
    const page = asPage(null, () => Promise.all([cache.get("/v1/weather-risk", { at: "1,1" }, {}), cache.get("/v1/weather-risk", { at: "2,2" }, {}), cache.get("/v1/weather-risk", { at: "1,1" }, {})]));
    await pass(200);
    const { timing } = await page;
    expect(timing).toMatchObject({ reads: 3, calls: 2, joined: 1, stages: 1 });
    // the second call waited for the first one's permit: its 30 ms to the head, never the body's 20 ms as well; the
    // first read took its permit at once, so the page's summed wait is the second read's
    expect(timing).toMatchObject({ queueMs: 30, queueMaxMs: 30 });
    // two calls of 30 ms to the head, two bodies of 20 ms, and no permit held past a head
    expect(timing).toMatchObject({ callMs: 60, callMaxMs: 30, bodyMs: 40, bodyMaxMs: 20, heldOverMs: 0, heldOverMaxMs: 0 });
  });

  it("a read that needs another's answer is a stage of its own; a refused wait is counted as a wait", async () => {
    const limiter = createApiLimiter(1);
    const fetchImpl: ApiFetch = async () => (await tick(40), { status: 200, headers: JSON_HEAD, json: () => Promise.resolve({ data: [] }) });
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, limiter });
    const page = asPage(null, async () => {
      await cache.get("/v1/weather-risk", { at: "1,1" }, {});
      // two reads together after it, the second with a wait too short for the first one's call: refused, no call
      return Promise.all([cache.get("/v1/weather-risk", { at: "2,2" }, {}), cache.get("/v1/weather-risk", { at: "3,3" }, { timeoutMs: SETTING_SPECS.limiterMinStartMs.def + 10 })]);
    });
    await pass(500);
    const { timing } = await page;
    expect(timing).toMatchObject({ reads: 3, calls: 2, stages: 2 });
    // the refused read waited its 10 ms for a permit; the other one's came at once
    expect(timing).toMatchObject({ queueMs: 10, queueMaxMs: 10 });
  });
});

let mocks: ApiMock[] = [];
// the object pages' production switch (the suite's own setup turns it off: `api-env-setup.ts`), and the place page's switch on
beforeEach(() => {
  vi.stubEnv("WEB_PLACE_CARDS_LATER", "1");
  // an object page leaves its cards to the browser only while it can sign their query (`cardsLater`)
  vi.stubEnv("WEB_FRAGMENT_KEY", "0f".repeat(32));
  vi.stubEnv("WEB_PLACE_PAGE_CARDS_LATER", "1");
});
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
  vi.unstubAllEnvs();
});
/**
 * A cache over the API mock that already holds the station catalogue, as a running process does (the stations card
 * links its stops against it, `stationLinksOf`: a held copy, read from the API a few times an hour).
 */
const mockOf = async (respond: Record<string, (url: URL) => MockReply> = {}): Promise<{ readonly m: ApiMock; readonly cache: ApiCache }> => {
  const m = createApiMock({ fields: "all", respond });
  mocks.push(m);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
  await readStationIndex(cache);
  return { m, cache };
};
/** The page's own API calls, the held catalogue's left out. */
const ops = (m: ApiMock): string[] => m.calls.map((c) => c.operationId).filter((id) => id !== "listCatalogue");
const CRAWLER = new Request("https://viafrei.de/de/place/koeln", { headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" } });
const PERSON = new Request("https://viafrei.de/de/place/koeln", { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" } });

describe("a place page's cards are read in the browser for everyone but a verified crawler", () => {
  const place = (cache: ApiCache, request: Request = PERSON) => resolvePlacePageStreamed("de", "koeln", { api: cache, index: cache, timeoutMs: DEFAULT_PLACE_TIMEOUT_MS, request });

  it("a person's document asks the place's own read alone and carries the placeholder its filler fetches, with the no-script sentence of the card frames", async () => {
    const { m, cache } = await mockOf();
    const { answer, timing } = await asPage(null, async () => {
      const a = await place(cache);
      return a.kind === "streamed" ? { head: a.head, cards: await a.cards } : null;
    });
    expect(ops(m)).toEqual(["getPlaceOverview"]);
    expect(timing).toMatchObject({ reads: 1, calls: 1, stages: 1 });
    expect(answer?.head).toEqual({ label: "Köln", slug: "koeln", at: "slug:koeln" });
    const html = answer?.cards.html ?? "";
    expect(html).toContain('data-vf-fill="/fragment/place"');
    expect(html).toContain("slug:koeln");
    const note = first(html, "noscript p.place-fill__note");
    expect(note === null ? null : text(note)).toBe(BLOCKS_COPY.de.place.laterNoScript);
    expect(all(html, "article")).toEqual([]);
    expect(answer?.cards).toMatchObject({ at: "slug:koeln", label: "Köln", point: false, slug: "koeln" });
  });

  it("a crawler that only names itself gets the same placeholder: the class nginx gave it is not the verified one", async () => {
    const { m, cache } = await mockOf();
    await asPage("crawler", async () => {
      const a = await place(cache);
      if (a.kind === "streamed") await a.cards;
    });
    expect(ops(m)).toEqual(["getPlaceOverview"]);
  });

  it("a verified crawler's document carries the cards whole, read as before", async () => {
    const { m, cache } = await mockOf();
    const { answer, timing } = await asPage("search", async () => {
      const a = await place(cache, CRAWLER);
      return a.kind === "streamed" ? a.cards : null;
    });
    expect(ops(m)).toContain("listPlaceCards");
    expect(first(answer?.html ?? "", "section.place#place-cards")).not.toBeNull();
    expect(all(answer?.html ?? "", "article").length).toBeGreaterThan(0);
    expect(answer?.html).not.toContain("data-vf-fill");
    // its overview, then the cards read at the overview's point
    expect(timing.stages).toBe(2);
  });

  it("switched off (WEB_PLACE_PAGE_CARDS_LATER 0, the default), a person's document reads its cards as before", async () => {
    // off by default: the filled page is not the whole page yet (`lib/place-page.ts`)
    expect(SETTING_SPECS.placePageCardsLater).toMatchObject({ env: "WEB_PLACE_PAGE_CARDS_LATER", def: 0, min: 0, max: 1 });
    expect(withAgentClass(null, placeCardsInBrowser)).toBe(true);
    expect(withAgentClass("search", placeCardsInBrowser)).toBe(false);
    vi.stubEnv("WEB_PLACE_PAGE_CARDS_LATER", "0");
    expect(withAgentClass(null, placeCardsInBrowser)).toBe(false);
    const { m, cache } = await mockOf();
    const { answer } = await asPage(null, async () => {
      const a = await place(cache);
      return a.kind === "streamed" ? a.cards : null;
    });
    expect(ops(m)).toContain("listPlaceCards");
    expect(all(answer?.html ?? "", "article").length).toBeGreaterThan(0);
  });
});

describe("the stages of dependent reads, by page group, as the page line counts them", () => {
  type Ex = { data: Record<string, unknown>; meta: Record<string, unknown> };
  const FUEL = "belnan-namueningen-beispielweg-2";
  const fuelStation = (): MockReply => {
    const ex = exampleOf<Ex>("getFuelStation");
    ex.data["slug"] = FUEL;
    return { status: 200, body: ex };
  };
  const CHARGING = "tanke-koeln-ludwigstr-6-qwertzuiop";
  const chargingSite = (): MockReply => {
    const s = structuredClone(snapshotOf<Ex>("getChargingSite")!);
    s.data["slug"] = CHARGING;
    return { status: 200, body: s };
  };
  const stagesOf = async (cls: AgentClass | null, run: (cache: ApiCache) => Promise<unknown>, respond: Record<string, (url: URL) => MockReply> = {}): Promise<{ readonly stages: number; readonly ops: string[] }> => {
    const { m, cache } = await mockOf(respond);
    const { timing } = await asPage(cls, () => run(cache));
    return { stages: timing.stages, ops: ops(m) };
  };

  it("a fuel station's page, a person's: the sites nearby are read beside the whereabouts, two stages (three before)", async () => {
    const got = await stagesOf(null, (cache) => resolveFuelPageFromApi("de", FUEL, { cache }), { getFuelStation: fuelStation });
    expect(got.ops).toEqual(["getFuelStation", "listChargingOptions", "describeLocation"]);
    expect(got.stages).toBe(2);
  });

  it("a fuel station's page, a verified crawler's: the bundle takes the whereabouts' Gemeinde, three stages", async () => {
    const got = await stagesOf("search", (cache) => resolveFuelPageFromApi("de", FUEL, { cache }), { getFuelStation: fuelStation });
    expect(got.ops).toEqual(["getFuelStation", "describeLocation", "listPlaceCards"]);
    expect(got.stages).toBe(3);
  });

  it("a charging site's page: a person's two stages, a verified crawler's three", async () => {
    const run = (cache: ApiCache) => resolveChargingPageFromApi("de", CHARGING, { cache });
    const person = await stagesOf(null, run, { getChargingSite: chargingSite });
    expect(person.ops).toEqual(["getChargingSite", "describeLocation", "listChargingOptions"]);
    expect(person.stages).toBe(2);
    const crawler = await stagesOf("search", run, { getChargingSite: chargingSite });
    expect(crawler.ops).toEqual(["getChargingSite", "describeLocation", "listPlaceCards"]);
    expect(crawler.stages).toBe(3);
  });

  it("a station's page: a person's two stages, a verified crawler's three", async () => {
    const run = async (cache: ApiCache): Promise<void> => {
      const a = await resolveStationPageStreamed("de", "koeln-hbf", { cache, now: () => new Date("2026-12-10T10:00:00Z") });
      if (a.kind === "page") await a.cards;
    };
    expect((await stagesOf(null, run)).stages).toBe(2);
    const crawler = await stagesOf("search", run);
    expect(crawler.ops).toContain("listPlaceCards");
    expect(crawler.stages).toBe(3);
  });
});
