/**
 * The place fill under a slow API (`scripts/latency.ts`: a 1.9 s API, the fill within 2.5 s): a point's cards were
 * asked only after its description (`/v1/location`) had answered, two API round trips one after the other (3.9 s on
 * the 0.12.1 release run). The point is known before it is described, so its own cards are asked beside the
 * description, the description on the page's own lane; only the Gemeinde's cards (its neighbours, its zone) wait for
 * its name, within what is left of the one deadline. A description that fails gives the early reads up: queued, they
 * never start; in flight, they are aborted — unless another page waits on the same read.
 */
import { describe, expect, it } from "vitest";
import { createApiCache, type ApiCache } from "../src/api/cache.js";
import type { ApiFetch } from "../src/api/client.js";
import { apiProblemsNow, withApiProblems } from "../src/lib/api-problems.js";
import { placeRoute } from "../src/lib/fragment-route.js";
import { API_BASE, RELEASE_A, createApiMock, type MockReply } from "./api-mock.js";
import { locationWith } from "./place-api-fake.js";

const SCRIPT = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const KOELN = { name: "Köln", slug: "koeln", code: "05315000", inside: true };

type Behaviour = { readonly delayMs: (path: string) => number | "hang"; readonly location?: () => MockReply; readonly maxInFlight?: number; readonly timeoutMs?: number };
type Api = { readonly cache: ApiCache; readonly timeoutMs: number };

/**
 * The mock API answering each read after `delayMs(path)` (or never: `hang`, until its call is aborted), with each
 * read's start, end and abort in the order they happened (`start /v1/location?at=…`), and beside each its `at` ("" for
 * none).
 */
function slowApi(b: Behaviour): { readonly events: string[]; readonly ats: string[]; readonly api: Api } {
  const mock = createApiMock({ offered: RELEASE_A, fields: "all", respond: { describeLocation: b.location ?? (() => ({ status: 200, body: locationWith(KOELN) })) } });
  const events: string[] = [];
  const ats: string[] = [];
  const fetchImpl: ApiFetch = async (url, init) => {
    const u = new URL(url);
    const name = u.pathname === "/v1/location" ? `${u.pathname}?at=${u.searchParams.get("at") ?? ""}` : u.pathname;
    const at = u.searchParams.get("at") ?? "";
    events.push(`start ${name}`);
    ats.push(at);
    const ms = b.delayMs(u.pathname);
    await new Promise<void>((resolve, reject) => {
      const timer = ms === "hang" ? undefined : setTimeout(resolve, ms);
      init.signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          events.push(`abort ${name}`);
          ats.push(at);
          reject(new Error("aborted"));
        },
        { once: true },
      );
    });
    const res = await mock.fetch(url, init);
    events.push(`end ${name}`);
    ats.push(at);
    return res;
  };
  return { events, ats, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, ...(b.maxInFlight === undefined ? {} : { maxInFlight: b.maxInFlight }) }), timeoutMs: b.timeoutMs ?? 2_000 } };
}

const fill = (api: Api, at = "pt:50.94,6.9575"): Promise<Response> =>
  placeRoute(new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json", ...SCRIPT }, body: JSON.stringify({ at, lang: "de", how: "fill" }) }), { timeoutMs: api.timeoutMs, refreshFetch: () => Promise.reject(new Error("no refresh here")) }, api);

const GEMEINDE_CARDS = ["/v1/places/koeln/neighbours", "/v1/driving-rules"];
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe("the place fill reads a point's cards beside its description", () => {
  it("the description is asked first; the point's own cards start before it answers, the Gemeinde's only after", async () => {
    const { events, api } = slowApi({ delayMs: () => 150 });
    const r = await fill(api);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('id="place-cards"');
    const at = (e: string): number => events.indexOf(e);
    expect(at("start /v1/location?at=50.94000,6.95750")).toBe(0);
    const described = at("end /v1/location?at=50.94000,6.95750");
    expect(described).toBeGreaterThan(0);
    for (const card of ["/v1/road-conditions", "/v1/weather-risk"]) {
      expect(at(`start ${card}`), card).toBeGreaterThan(0);
      expect(at(`start ${card}`), card).toBeLessThan(described);
    }
    for (const card of GEMEINDE_CARDS) expect(at(`start ${card}`), card).toBeGreaterThan(described);
  });

  it("the Gemeinde's cards get what is left of the one deadline, not a fresh one: a late description and hanging cards still answer in time", async () => {
    // the description at 450 ms of a 600 ms budget; the neighbours and the zone never answer
    const { events, api } = slowApi({ timeoutMs: 600, delayMs: (p) => (p === "/v1/location" ? 450 : GEMEINDE_CARDS.includes(p) ? "hang" : 10) });
    const t0 = performance.now();
    const r = await fill(api);
    const ms = performance.now() - t0;
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('id="place-cards"');
    // a fresh 600 ms for them would be about 1 050 ms
    expect(ms).toBeLessThan(600 + 150);
    // what was left (about 150 ms) may be too little to start them at all; started, they were never answered
    expect(events.filter((e) => GEMEINDE_CARDS.some((g) => e === `end ${g}`))).toEqual([]);
  });

  it("the description starts on the page's own lane, before another fill's queued card reads", async () => {
    const { events, ats, api } = slowApi({ maxInFlight: 2, delayMs: () => 100 });
    const a = fill(api, "pt:50.94,6.9575");
    const b = fill(api, "pt:48.137,11.575");
    expect((await a).status).toBe(200);
    expect((await b).status).toBe(200);
    const bDescribed = events.indexOf("start /v1/location?at=48.13700,11.57500");
    expect(bDescribed).toBeGreaterThan(0);
    // the first fill's last point card (`readPlaceCards` asks the disabled bays last), queued before the second fill's
    // description was asked, starts after it
    const aLastCard = events.findIndex((e, i) => e === "start /v1/parking-bays" && ats[i] === "50.94000,6.95750");
    expect(aLastCard).toBeGreaterThan(bDescribed);
  });
});

describe("a failed description gives the early card reads up", () => {
  it("answers at once, and the card reads are aborted or never started", async () => {
    // three permits: the description and two cards start, the other cards queue; the description fails at 20 ms
    const { events, api } = slowApi({ maxInFlight: 3, delayMs: (p) => (p === "/v1/location" ? 20 : 300), location: () => ({ status: 500, body: { type: "about:blank", title: "x", status: 500 } }) });
    const t0 = performance.now();
    const r = await fill(api);
    const ms = performance.now() - t0;
    expect(r.status).toBe(503);
    expect(ms).toBeLessThan(300);
    const returned = events.length;
    await sleep(400);
    const cards = events.filter((e) => !e.includes("/v1/location"));
    const started = cards.filter((e) => e.startsWith("start ")).map((e) => e.slice("start ".length));
    expect(started.length).toBeGreaterThan(0);
    // every card read that started was aborted, none answered, and none started after the fill answered
    expect(cards.filter((e) => e.startsWith("end "))).toEqual([]);
    expect(started.filter((p) => !events.includes(`abort ${p}`))).toEqual([]);
    expect(events.slice(returned).filter((e) => e.startsWith("start "))).toEqual([]);
  });
});

describe("a read given up by one caller runs on for another (single-flight)", () => {
  const PATH = "/v1/weather-risk" as const;
  const at = { at: "50.94000,6.95750" };

  it("the caller that gave up is answered at once; the one that joined gets the answer, and the call is not aborted", async () => {
    const { events, api } = slowApi({ delayMs: () => 100 });
    const gaveUp = new AbortController();
    const t0 = performance.now();
    const first = api.cache.get(PATH, at, { apiLang: "de", timeoutMs: 2_000, signal: gaveUp.signal });
    const joined = api.cache.get(PATH, at, { apiLang: "de", timeoutMs: 2_000 });
    gaveUp.abort();
    expect((await first).state).toBe("error");
    expect(performance.now() - t0).toBeLessThan(100);
    expect((await joined).state).toBe("fresh");
    expect(events).toEqual([`start ${PATH}`, `end ${PATH}`]);
    // it landed, so it is held: the next read is answered without the API
    expect((await api.cache.get(PATH, at, { apiLang: "de", timeoutMs: 2_000 })).state).toBe("fresh");
    expect(events).toHaveLength(2);
  });

  it("when every caller gave it up, the call is aborted", async () => {
    const { events, api } = slowApi({ delayMs: () => 100 });
    const one = new AbortController();
    const two = new AbortController();
    const a = api.cache.get(PATH, at, { apiLang: "de", timeoutMs: 2_000, signal: one.signal });
    const b = api.cache.get(PATH, at, { apiLang: "de", timeoutMs: 2_000, signal: two.signal });
    await sleep(10);
    one.abort();
    await sleep(10);
    expect(events).toEqual([`start ${PATH}`]);
    two.abort();
    expect([(await a).state, (await b).state]).toEqual(["error", "error"]);
    await sleep(150);
    expect(events).toEqual([`start ${PATH}`, `abort ${PATH}`]);
  });

  it("a caller that comes right after a read was dropped starts its own and gets its answer; a later one joins that read", async () => {
    const { events, api } = slowApi({ delayMs: () => 100 });
    const gaveUp = new AbortController();
    const dropped = api.cache.get(PATH, at, { apiLang: "de", timeoutMs: 2_000, signal: gaveUp.signal });
    await sleep(10);
    gaveUp.abort();
    const next = api.cache.get(PATH, at, { apiLang: "de", timeoutMs: 2_000 });
    expect((await dropped).state).toBe("error");
    // the dropped read has settled by now: it must not have taken the new read out of the map
    await sleep(10);
    const joined = api.cache.get(PATH, at, { apiLang: "de", timeoutMs: 2_000 });
    expect([(await next).state, (await joined).state]).toEqual(["fresh", "fresh"]);
    expect(events).toEqual([`start ${PATH}`, `abort ${PATH}`, `start ${PATH}`, `end ${PATH}`]);
  });
});

describe("a read given up is not counted as the limiter's refusal", () => {
  const PATH = "/v1/weather-risk" as const;

  it("queued behind a hanging read, it leaves the queue with no limiter problem on the request", async () => {
    // one permit, held by a description that hangs; the card read queues behind it
    const { events, api } = slowApi({ maxInFlight: 1, delayMs: (p) => (p === "/v1/location" ? "hang" : 10) });
    const hold = new AbortController();
    await withApiProblems(async () => {
      const described = api.cache.get("/v1/location", { at: "50.94000,6.95750" }, { apiLang: "de", timeoutMs: 2_000, signal: hold.signal });
      const gaveUp = new AbortController();
      const card = api.cache.get(PATH, { at: "50.94000,6.95750" }, { apiLang: "de", timeoutMs: 2_000, signal: gaveUp.signal });
      await sleep(20);
      gaveUp.abort();
      expect((await card).state).toBe("error");
      await sleep(20);
      expect(apiProblemsNow() ?? {}).toEqual({});
      hold.abort();
      expect((await described).state).toBe("error");
    });
    expect(events.filter((e) => e.includes(PATH))).toEqual([]);
  });

  it("in flight, its aborted call records nothing", async () => {
    const { events, api } = slowApi({ maxInFlight: 1, delayMs: () => "hang" });
    await withApiProblems(async () => {
      const gaveUp = new AbortController();
      const card = api.cache.get(PATH, { at: "50.94000,6.95750" }, { apiLang: "de", timeoutMs: 2_000, signal: gaveUp.signal });
      await sleep(20);
      gaveUp.abort();
      expect((await card).state).toBe("error");
      await sleep(20);
      expect(apiProblemsNow() ?? {}).toEqual({});
    });
    expect(events).toEqual([`start ${PATH}`, `abort ${PATH}`]);
  });
});
