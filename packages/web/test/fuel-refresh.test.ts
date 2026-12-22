/**
 * The fuel card's on-demand refresh from the shell's side (#564, owner
 * 2026-10-12): WHO triggers it — a person on any known position, never a
 * crawler, a prefetch or a HEAD — and what the page does when it does not
 * come back in time. viafrei-api is a stub here (`refresh-api.ts`; the
 * live refresher behind it holds the provider key and the guards): no provider
 * is reachable from this package at all, and no test here makes a live call.
 */
import { describe, expect, it } from "vitest";
import { placeRoute } from "../src/lib/fragment-route.js";
import { setLogSink } from "../src/lib/log.js";
import { askRefresh, AUTO_RELOAD_URL, FUEL_FILL_HEAD_MAX_MS, FUEL_FILL_MARGIN_MS, FUEL_FILL_MAX_MS, FUEL_FILL_MIN_MS, FUEL_FILL_POLLS_SEEN, FUEL_FILL_RETRY_MS, fillOf, fragmentAsks, fuelQuery, HELD, HOWS, isAutoReload, personAsks, type PostLike } from "../src/lib/fuel-refresh.js";
import { HOME_REFRESH_CONTENT, HOME_REFRESH_S } from "../src/site/pages.js";
import { placeFirstRender } from "../src/lib/place-first.js";
import { resolvePlacePage } from "../src/lib/place-page.js";
import { homePlace } from "../src/location/server.js";
import { createApiCache, type ApiCache } from "../src/api/cache.js";
import { API_BASE, RELEASE_A, createApiMock, type ApiMock } from "./api-mock.js";
import { catalogueOf, locationWith } from "./place-api-fake.js";
import type { GeoIp } from "../src/location/geoip.js";
import { API, apiAnswer, BEARER } from "./refresh-api.js";

const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const headers = (h: Record<string, string>): { get(n: string): string | null } => ({ get: (n: string) => h[n.toLowerCase()] ?? null });
/** A person's top-level navigation, as a browser announces it (Fetch Metadata). */
const NAV = { "user-agent": BROWSER, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "sec-fetch-site": "none", "sec-fetch-user": "?1" };
/** The island's or the filler's fetch from this origin's page. */
const FETCH = { "user-agent": BROWSER, "sec-fetch-mode": "cors", "sec-fetch-dest": "empty", "sec-fetch-site": "same-origin" };
const CURL = { "user-agent": "curl/8.7.1", accept: "*/*" };
const req = (method: string, h: Record<string, string> = NAV, url?: string) => ({ method, headers: headers(h), ...(url === undefined ? {} : { url }) });

/** The MCP stub: records every area it is asked about and answers `state` (after `delayMs`). */
function mcp(state: string, o: { delayMs?: number; settledAt?: number; queue?: unknown } = {}) {
  const asked: string[] = [];
  const f: PostLike = (url, init) => {
    asked.push(`${url} ${init.body}`);
    return new Promise((resolve, reject) => {
      const answer = { state, settledAt: o.settledAt ?? null, reused: false, ...(o.queue === undefined ? {} : { queue: o.queue }) };
      const t = setTimeout(() => resolve(apiAnswer(init, answer)), o.delayMs ?? 0);
      init.signal.addEventListener("abort", () => {
        clearTimeout(t);
        const e = new Error("aborted");
        e.name = "AbortError";
        reject(e);
      });
    });
  };
  return { asked, f };
}

/**
 * The place reads over the API mock: Alsdorf (05334002) and Dortmund (05913000) in the catalogue, a point's Gemeinde
 * Alsdorf; `delayMs`: the place's overview answers that late (and honours the abort, as fetch does).
 */
function places(o: { delayMs?: number } = {}): { readonly mock: ApiMock; readonly cache: ApiCache; readonly api: { readonly cache: ApiCache; readonly timeoutMs: number } } {
  const mock = createApiMock({
    offered: RELEASE_A,
    fields: "all",
    respond: { describeLocation: () => ({ status: 200, body: locationWith({ name: "Alsdorf", slug: "alsdorf", code: "05334002", inside: true }) }), listCatalogue: catalogueOf([["alsdorf", "Alsdorf", "05334002"], ["dortmund", "Dortmund", "05913000"]]) },
  });
  const fetchImpl: typeof mock.fetch = (url, init) => {
    if ((o.delayMs ?? 0) === 0 || !String(url).includes("/overview")) return mock.fetch(url, init);
    const signal = (init as { signal?: AbortSignal } | undefined)?.signal;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve(mock.fetch(url, init)), o.delayMs);
      signal?.addEventListener("abort", () => {
        clearTimeout(t);
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      });
    });
  };
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} });
  return { mock, cache, api: { cache, timeoutMs: 2_000 } };
}
/** The island's route options: the refresh (`m`) and the place reads. */
const route = (m: ReturnType<typeof mcp>) => ({ timeoutMs: 500, refreshUrl: API, refreshFetch: m.f });

describe("the trigger: a person on a known position, and nothing else", () => {
  it("every way the island obtained a place is a person's action; a missing or unknown `how` is not", () => {
    for (const how of ["manual", "browser", "saved", "auto", "page", "ip", "fill"]) expect(fragmentAsks(req("POST", FETCH), how), how).toBe(true);
    // #712: the one-shot `retry` is gone — the queue replaced it
    expect([...HOWS].sort()).toEqual(["auto", "browser", "fill", "ip", "manual", "page", "saved"]);
    for (const how of [undefined, null, "", "crawl", 1, "MANUAL", HELD, "retry"]) expect(fragmentAsks(req("POST", FETCH), how), String(how)).toBe(false);
  });

  it("the IP guess of a first render is a person's action (owner 2026-10-12) — when the browser says it is a top-level navigation", () => {
    expect(personAsks(req("GET"), "document")).toBe(true);
    expect(personAsks(req("GET", NAV, "http://shell/de"), "document")).toBe(true);
  });

  it("never a crawler, a request without a user agent, a prefetch or prerender, or a HEAD", () => {
    for (const ua of ["Googlebot/2.1 (+http://www.google.com/bot.html)", "Mozilla/5.0 (compatible; bingbot/2.0)", "facebookexternalhit/1.1", "Mozilla/5.0 HeadlessChrome/120", "Chrome-Lighthouse", "Applebot/0.1", ""]) {
      expect(personAsks(req("GET", { ...NAV, "user-agent": ua }), "document"), ua).toBe(false);
    }
    expect(personAsks(req("GET", { ...NAV, "sec-purpose": "prefetch" }), "document")).toBe(false);
    expect(personAsks(req("GET", { ...NAV, "sec-purpose": "prefetch;prerender" }), "document")).toBe(false);
    expect(personAsks(req("GET", { ...NAV, purpose: "prefetch" }), "document")).toBe(false);
    expect(personAsks(req("GET", { ...NAV, "x-moz": "prefetch" }), "document")).toBe(false);
    expect(personAsks(req("HEAD"), "document")).toBe(false);
    expect(personAsks(req("OPTIONS"), "document")).toBe(false);
  });

  // Review of #564 (blocker 1): "Regelmäßige, nicht explizit vom User initiierte Requests sind zu vermeiden".
  it("curl/8 asks nothing — our smoke test, prod round and any uptime check render the home without a Tankerkönig request", () => {
    expect(personAsks(req("GET", CURL), "document")).toBe(false);
    expect(personAsks(req("GET", { "user-agent": "python-requests/2.32" }), "document")).toBe(false);
    expect(personAsks(req("GET", { "user-agent": "Uptime-Kuma/1.23" }), "document")).toBe(false);
    // a browser UA alone is not enough: the Fetch Metadata a navigation carries is
    expect(personAsks(req("GET", { "user-agent": BROWSER }), "document")).toBe(false);
    // and a fragment POST from a script, not from this origin's page
    expect(fragmentAsks(req("POST", CURL), "manual")).toBe(false);
    expect(fragmentAsks(req("POST", { "user-agent": BROWSER }), "manual")).toBe(false);
  });

  it("only a top-level DOCUMENT navigation renders a refresh: an iframe, a fetch or a no-cors load does not", () => {
    expect(personAsks(req("GET", { ...NAV, "sec-fetch-dest": "iframe" }), "document")).toBe(false);
    expect(personAsks(req("GET", { ...NAV, "sec-fetch-mode": "cors" }), "document")).toBe(false);
    expect(personAsks(req("GET", { ...NAV, "sec-fetch-mode": "no-cors", "sec-fetch-dest": "image" }), "document")).toBe(false);
  });

  it("a fragment request asks only from THIS origin's page: same-site, cross-site and none are refused", () => {
    for (const site of ["same-site", "cross-site", "none"]) expect(fragmentAsks(req("POST", { ...FETCH, "sec-fetch-site": site }), "manual"), site).toBe(false);
  });

  it("the meta refresh's reload asks nothing: it goes to a MARKED address, and a marked render is not a person's action", () => {
    expect(HOME_REFRESH_CONTENT).toBe(`${String(HOME_REFRESH_S)};url=${AUTO_RELOAD_URL}`);
    expect(isAutoReload(new URL(AUTO_RELOAD_URL, "http://shell/de").href)).toBe(true);
    expect(personAsks(req("GET", NAV, "http://shell/de?r=auto"), "document")).toBe(false);
    expect(personAsks(req("GET", NAV, "http://shell/de?x=1&r=auto"), "document")).toBe(false);
    // only that mark
    expect(personAsks(req("GET", NAV, "http://shell/de?r=autox"), "document")).toBe(true);
    expect(personAsks(req("GET", NAV, "http://shell/de?q=r%3Dauto"), "document")).toBe(true);
  });
});

describe("askRefresh — the answer of our own MCP process, never a provider", () => {
  it("sends the area key and nothing else, to the refresh route", async () => {
    const m = mcp("refreshed", { settledAt: 1_760_270_000_000 });
    expect(await askRefresh("pt:50.875,6.1725", { url: API, timeoutMs: 500, fetchImpl: m.f })).toEqual({ state: "refreshed", at: 1_760_270_000_000 });
    expect(m.asked).toEqual(['http://api:8080/v1/refreshes {"source":"fuel-prices-de","subject":{"at":"pt:50.875,6.1725"}}']);
  });

  it("carries the site's key as a Bearer token (the API's bearerKey scheme), and the stub refuses a request without it", async () => {
    const seen: Record<string, string>[] = [];
    const f: PostLike = (_u, init) => { seen.push(init.headers); return Promise.resolve(apiAnswer(init, { state: "refreshed", settledAt: 1_760_270_000_000 })); };
    expect(await askRefresh("pt:50.875,6.1725", { url: API, timeoutMs: 500, fetchImpl: f })).toEqual({ state: "refreshed", at: 1_760_270_000_000 });
    expect(seen).toHaveLength(1);
    expect(seen[0]!["authorization"]).toBe(`Bearer ${API.key}`);
    expect(seen[0]!["authorization"]).toBe(BEARER);
    expect(apiAnswer({ headers: {} }, { state: "refreshed" }).status).toBe(401);
    expect(apiAnswer({ headers: { authorization: "Bearer another-key" } }, { state: "refreshed" }).status).toBe(401);
  });

  it("maps every state honestly: refused and failed are 'unavailable', fresh enough says nothing, a slow one is 'pending'", async () => {
    const ask = (s: string, delayMs = 0) => askRefresh("ags:05334002", { url: API, timeoutMs: 50, fetchImpl: mcp(s, { delayMs }).f });
    expect(await ask("refused")).toEqual({ state: "unavailable", at: null });
    expect(await ask("failed")).toEqual({ state: "unavailable", at: null });
    expect(await ask("none_due")).toBeNull();
    expect(await ask("pending")).toEqual({ state: "pending", at: null });
    expect(await ask("refreshed", 500)).toEqual({ state: "pending", at: null });
    expect(await ask("something-else")).toBeNull();
    // #712, no lost requests: our own process erroring or unreachable (a restart) is not the provider's verdict — still pending
    const down = (status: number | "throw") => askRefresh("ags:05334002", { url: API, timeoutMs: 50, fetchImpl: () => (status === "throw" ? Promise.reject(new Error("ECONNREFUSED")) : Promise.resolve({ status, json: () => Promise.resolve({}) })) });
    expect(await down(503)).toEqual({ state: "pending", at: null, retry: true });
    expect(await down(500)).toEqual({ state: "pending", at: null, retry: true });
    expect(await down("throw")).toEqual({ state: "pending", at: null, retry: true });
    expect(await down(400)).toBeNull();
  });

  it("no refresh configured (a laptop) asks nothing at all", async () => {
    const m = mcp("refreshed");
    expect(await askRefresh("ags:05334002", { url: undefined, timeoutMs: 50, fetchImpl: m.f })).toBeNull();
    expect(m.asked).toEqual([]);
  });

  it("puts the note in the fuel card's query: words, and the instant only after a stored refresh", () => {
    expect(fuelQuery(null)).toBe("");
    expect(fuelQuery({ state: "refreshed", at: 1_760_270_000_000 })).toBe("&fuel=refreshed&fuelAt=1760270000000");
    expect(fuelQuery({ state: "pending", at: null })).toBe("&fuel=pending");
    // #712: a queued request's place and ETA (seconds, rounded up) ride beside it
    expect(fuelQuery({ state: "pending", at: null, queue: { position: 3, etaMs: 119_001 } })).toBe("&fuel=pending&fuelPos=3&fuelEta=120");
    expect(fuelQuery({ state: "unavailable", at: null })).toBe("&fuel=unavailable");
  });
});

describe("POST /fragment/place with `how`", () => {
  const post = (body: unknown, ua = BROWSER): Request =>
    new Request("http://shell/fragment/place", { method: "POST", headers: { ...FETCH, "content-type": "application/json", "user-agent": ua }, body: JSON.stringify(body) });

  it("a Gemeinde's cards (its key, its page's slug) ask no refresh themselves: their fuel slot asks it (`/fragment/place-fuel`), so a view asks once", async () => {
    for (const at of ["ags:05334002", "slug:alsdorf"]) {
      const m = mcp("refreshed", { settledAt: 1_760_270_000_000 });
      const p = places();
      const res = await placeRoute(post({ at, lang: "de", how: "manual" }), route(m), p.api);
      expect(res.status, at).toBe(200);
      expect(m.asked, at).toEqual([]);
      expect(p.mock.calls.map((c) => c.operationId), at).toContain("getPlaceOverview");
    }
  });

  it("a point's cards ask for its prices once, about the point, beside the cards' read", async () => {
    const m = mcp("refreshed", { settledAt: 1_760_270_000_000 });
    expect((await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "manual" }), route(m), places().api)).status).toBe(200);
    expect(m.asked).toEqual(['http://api:8080/v1/refreshes {"source":"fuel-prices-de","subject":{"at":"pt:50.875,6.1725"}}']);
  });

  it("without `how`: the cards from held prices; from an unverified crawler: refused; the refresh is asked by neither", async () => {
    for (const [body, ua] of [[{ at: "ags:05334002", lang: "de" }, BROWSER], [{ at: "ags:05334002", lang: "de", how: "manual" }, "Googlebot/2.1"]] as const) {
      const m = mcp("refreshed");
      const r = await placeRoute(post(body, ua), route(m), places().api);
      expect(r.status).toBe(ua === BROWSER ? 200 : 403);
      expect(await r.text()).not.toContain("data-vf-fill");
      expect(m.asked).toEqual([]);
    }
  });

  it("`held` (the island on an automatically reloaded page) and a request with no Fetch Metadata ask nothing", async () => {
    const m = mcp("refreshed");
    expect((await placeRoute(post({ at: "ags:05334002", lang: "de", how: HELD }), route(m), places().api)).status).toBe(200);
    const curl = new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json", "user-agent": "curl/8.7.1" }, body: JSON.stringify({ at: "ags:05334002", lang: "de", how: "manual" }) });
    expect((await placeRoute(curl, route(m), places().api)).status).toBe(403);
    expect(m.asked).toEqual([]);
  });

  it("a point answered as its Gemeinde (`snap`) is refreshed around that point: the refresh is told", async () => {
    const m = mcp("refreshed", { settledAt: 1_760_270_000_000 });
    await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "fill", snap: true }), route(m), places().api);
    expect(m.asked).toEqual(['http://api:8080/v1/refreshes {"source":"fuel-prices-de","subject":{"at":"pt:50.875,6.1725","snap":true}}']);
  });

  it("prices still on their way: the cards arrive wrapped for the page's filler — and a fill still pending is wrapped AGAIN (#712), however many came before: never final by count", async () => {
    const m = mcp("pending");
    const first = await (await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "browser" }), route(m), places().api)).text();
    expect(first).toMatch(/^<div class="place-fill" data-vf-fill="\/fragment\/place" data-vf-body="[^"]*&quot;how&quot;:&quot;fill&quot;[^"]*&quot;polls&quot;:1[^"]*" data-vf-shape="place"/);
    const fill = await (await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "fill", polls: 1 }), route(m), places().api)).text();
    expect(fill).toMatch(/^<div class="place-fill"[^>]*&quot;polls&quot;:2/);
    for (const polls of [30, 31, 500, FUEL_FILL_POLLS_SEEN]) {
      const later = await (await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "fill", polls }), route(m), places().api)).text();
      expect(later, String(polls)).toMatch(/^<div class="place-fill"/);
    }
    // only the refresh's own verdict ends it: a provider failure after the head retry, or a refusal — the cards unwrapped
    for (const state of ["failed", "refused"]) {
      const end = await (await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "fill", polls: 3 }), route(mcp(state)), places().api)).text();
      expect(end, state).not.toMatch(/^<div class="place-fill"/);
      expect(end, state).not.toContain("data-vf-fill");
    }
  });
});

/**
 * #712, the queue (owner 2026-10-15: "organize the queue, there must be no
 * lost requests"): the refresh answers a pending ask with where the
 * person's request stands in its queue. The page's background fill re-reads the
 * cards about when it is sent — again while it is still pending. Every fill asks
 * the refresh again, so a request a restart lost is submitted again. Nothing is
 * refused for the key's spacing any more, and there is no one-shot retry.
 */
describe("a queued refresh: the page keeps re-reading until it settles (#712)", () => {
  const post = (body: unknown): Request =>
    new Request("http://shell/fragment/place", { method: "POST", headers: { ...FETCH, "content-type": "application/json" }, body: JSON.stringify(body) });
  const ask = (m: ReturnType<typeof mcp>) => askRefresh("ags:05913000", { url: API, timeoutMs: 50, fetchImpl: m.f });
  it("the note: a pending answer carries its queue place; a malformed one is dropped, never trusted; a refusal is final", async () => {
    expect(await ask(mcp("pending", { queue: { position: 2, etaMs: 118_000 } }))).toEqual({ state: "pending", at: null, queue: { position: 2, etaMs: 118_000 } });
    expect(await ask(mcp("pending"))).toEqual({ state: "pending", at: null });
    // the old app's 2.6.60: viafrei-api says the place alone (no ETA); 0 is "running", no place to show
    expect(await ask(mcp("pending", { queue: { position: 2 } }))).toEqual({ state: "pending", at: null, queue: { position: 2 } });
    for (const bad of [{ position: 0 }, { position: 0, etaMs: 1 }, { position: 1.5, etaMs: 1 }, { position: "2", etaMs: 1 }, { position: 2, etaMs: -1 }, null, "x"]) {
      expect(await ask(mcp("pending", { queue: bad }))).toEqual({ state: "pending", at: null });
    }
    // no key / an off switch / a failed read: final, said as such — the spacing never refuses any more
    expect(await ask(mcp("refused"))).toEqual({ state: "unavailable", at: null });
    expect(await ask(mcp("failed"))).toEqual({ state: "unavailable", at: null });
  });

  it("2.6.60 review B3: 401 and 403 (viafrei-api refuses the site's key) are final 'unavailable', never a re-read, and each is logged with its status, never the key", async () => {
    for (const status of [401, 403]) {
      const lines: string[] = [];
      const restore = setLogSink((l) => lines.push(l));
      try {
        const f: PostLike = () => Promise.resolve(new Response(JSON.stringify({ error: "no" }), { status, headers: { "content-type": "application/json" } }));
        const note = await askRefresh("ags:05913000", { url: API, timeoutMs: 50, fetchImpl: f });
        expect(note, String(status)).toEqual({ state: "unavailable", at: null });
        expect(fillOf(note, "fill", 3), String(status)).toBeNull();
      } finally {
        restore();
      }
      expect(lines, String(status)).toHaveLength(1);
      const line = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(line).toMatchObject({ level: 50, kind: "fuel_refresh", key: "/v1/refreshes", status });
      expect(lines[0], String(status)).not.toContain(API.key);
      expect(lines[0], String(status)).not.toContain("Bearer");
    }
  });

  it("the rule (info ASAP): re-read at the queue's ETA plus the request's own 1.5 s, 2 s to 5 min apart; the head backs off 2 → 4 → 8 s; our own outage retries after 30 s; no cap", () => {
    const queued = { state: "pending" as const, at: null, queue: { position: 2, etaMs: 118_000 } };
    const running = { state: "pending" as const, at: null };
    expect([FUEL_FILL_MIN_MS, FUEL_FILL_MAX_MS, FUEL_FILL_MARGIN_MS, FUEL_FILL_HEAD_MAX_MS, FUEL_FILL_RETRY_MS]).toEqual([2_000, 300_000, 1_500, 60_000, 30_000]);
    expect(fillOf(queued, "browser")).toEqual({ how: "fill", delayMs: 119_500, polls: 1, head: 0 });
    expect(fillOf(queued, "fill", 4)).toEqual({ how: "fill", delayMs: 119_500, polls: 5, head: 0 });
    // spacing follows the ETA inside the bounds: an ETA of 3 s → 4.5 s, of 0.2 s at position 2 → the 2 s floor, an hour → five minutes
    expect(fillOf({ ...queued, queue: { position: 2, etaMs: 3_000 } }, "fill", 1)).toMatchObject({ delayMs: 4_500 });
    expect(fillOf({ ...queued, queue: { position: 2, etaMs: 200 } }, "fill", 1)).toMatchObject({ delayMs: FUEL_FILL_MIN_MS });
    expect(fillOf({ ...queued, queue: { position: 60, etaMs: 3_600_000 } }, "fill", 1)).toMatchObject({ delayMs: FUEL_FILL_MAX_MS, head: 0 });
    // the head (position 1 or an ETA of 0): about 2 s, then 4, 8, 16 … while still pending, at most a key spacing
    const top = { ...queued, queue: { position: 1, etaMs: 0 } };
    const steps: number[] = [];
    let h = 0;
    for (let i = 0; i < 8; i++) {
      const n = fillOf(top, "fill", i + 1, h)!;
      steps.push(n.delayMs!);
      h = n.head;
    }
    expect(steps).toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000, 60_000]);
    // …but never before its ETA: position 1 with 20 s to go waits 21.5 s
    expect(fillOf({ ...queued, queue: { position: 1, etaMs: 20_000 } }, "fill", 1)).toMatchObject({ delayMs: 21_500, head: 1 });
    // a place in the queue again resets the back-off
    expect(fillOf(queued, "fill", 9, 5)).toMatchObject({ head: 0 });
    // running (no queue place): the first render's fill goes at once and waits on the request; a fill backs off from 2 s
    expect(fillOf(running, "ip")).toEqual({ how: "fill", polls: 1, head: 1 });
    expect(fillOf(running, "fill", 1, 1)).toEqual({ how: "fill", delayMs: 4_000, polls: 2, head: 2 });
    // our own process down (a restart, a 5xx): 30 s, the next fill submits again
    expect(fillOf({ state: "pending", at: null, retry: true }, "fill", 3, 4)).toEqual({ how: "fill", delayMs: FUEL_FILL_RETRY_MS, polls: 4, head: 0 });
    // no cap: the 30th, the 500th and the thousandth re-read are wrapped again; the counter only saturates
    for (const polls of [29, 30, 31, 500, FUEL_FILL_POLLS_SEEN, 50_000]) expect(fillOf(queued, "fill", polls), String(polls)).toMatchObject({ how: "fill", delayMs: 119_500 });
    expect(fillOf(queued, "fill", FUEL_FILL_POLLS_SEEN)).toMatchObject({ polls: FUEL_FILL_POLLS_SEEN });
    expect(fillOf({ state: "unavailable", at: null }, "manual")).toBeNull();
    expect(fillOf({ state: "refreshed", at: 1 }, "fill", 3)).toBeNull();
    expect(fillOf(null, "manual")).toBeNull();
  });

  it("the place route: queued → the cards come back wrapped to be re-read about the queue's ETA", async () => {
    const m = mcp("pending", { queue: { position: 3, etaMs: 41_500 } });
    const first = await (await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "browser" }), route(m), places().api)).text();
    expect(first).toMatch(/^<div class="place-fill" data-vf-fill="\/fragment\/place" data-vf-body="[^"]*&quot;how&quot;:&quot;fill&quot;[^"]*" data-vf-shape="place"[^>]*data-vf-delay="43000">/);
    expect(m.asked).toHaveLength(1);
  });

  it("the shell keeps polling while the entry waits, and a fill re-submits the ask — so a request a restart lost is asked again", async () => {
    // Poll 1: still queued (position 1 now) — the fill asked the refresh again and is wrapped again.
    const queued = mcp("pending", { queue: { position: 1, etaMs: 20_000 } });
    const again = await (await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "fill", polls: 1 }), route(queued), places().api)).text();
    expect(queued.asked).toHaveLength(1);
    expect(again).toMatch(/&quot;polls&quot;:2[^>]*data-vf-delay="21500"/);
    // The refresh restarted: its queue is empty, so the fill's ask is a NEW entry (pending, position 2) — the page keeps polling.
    const restarted = mcp("pending", { queue: { position: 2, etaMs: 80_000 } });
    const after = await (await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "fill", polls: 2 }), route(restarted), places().api)).text();
    expect(restarted.asked).toEqual(['http://api:8080/v1/refreshes {"source":"fuel-prices-de","subject":{"at":"pt:50.875,6.1725"}}']);
    expect(after).toMatch(/&quot;polls&quot;:3[^>]*data-vf-delay="81500"/);
    // The entry settled: the cards, and nothing more to fill.
    const fresh = await (await placeRoute(post({ at: "pt:50.875,6.1725", lang: "de", how: "fill", polls: 3 }), route(mcp("refreshed", { settledAt: 1_760_270_000_000 })), places().api)).text();
    expect(fresh).not.toContain("data-vf-fill");
  });

  it("the first render asks nothing (#981 C1): the held cards, unwrapped since #1065 — the fuel card's own fragment is the one that asks and is queued", async () => {
    const m = mcp("pending", { queue: { position: 1, etaMs: 47_000 } });
    const r = await placeFirstRender("slug:dortmund", "de", { api: places().cache, timeoutMs: 2_000, ...({ refreshUrl: API, refreshFetch: m.f } as object), deadlineMs: 300, how: "page", request: req("GET") });
    expect(m.asked).toEqual([]);
    expect(r.kind).toBe("place");
    expect(r.kind === "place" && r.place.html).not.toContain("data-vf-fill");
  });
});

describe("the first render (home IP rung, place page): bounded, then filled — and asking nothing itself (#981 C1)", () => {
  /** The refresh is handed to the document path ANYWAY (past its type): a render that used it would be caught. */
  const o = (m: ReturnType<typeof mcp>, p = places()) => ({ api: p.cache, index: p.cache, timeoutMs: 2_000, deadlineMs: 300, ...({ refreshUrl: API, refreshFetch: m.f } as object) });

  it("a person's first render: no ask, and no fill marker", async () => {
    const m = mcp("refreshed", { settledAt: 1_760_270_000_000 });
    const r = await placeFirstRender("pt:50.875,6.1725", "de", { ...o(m), how: "ip", snap: true, request: req("GET") });
    expect(r).toMatchObject({ kind: "place", fuel: null });
    expect(m.asked).toEqual([]);
    expect(r.kind === "place" && r.place.html).not.toContain("data-vf-fill");
  });

  it("the API misses the panel deadline: a placeholder the filler fetches whole, never a long wait", async () => {
    const t0 = Date.now();
    const r = await placeFirstRender("pt:50.875,6.1725", "de", { ...o(mcp("none_due"), places({ delayMs: 1_500 })), how: "ip", snap: true, request: req("GET") });
    expect(Date.now() - t0).toBeLessThan(1_000);
    expect(r.kind).toBe("deferred");
    expect(r.kind === "deferred" && r.html).toMatch(/^<div class="place-fill place-fill--loading is-loading" aria-busy="true" data-vf-fill="\/fragment\/place"/);
  });

  it("a crawler's first render asks nothing", async () => {
    const m = mcp("refreshed");
    await placeFirstRender("slug:alsdorf", "de", { ...o(m), how: "page", request: req("GET", { "user-agent": "Googlebot/2.1" }) });
    expect(m.asked).toEqual([]);
  });

  it("the home's IP rung shows the GUESSED place's cards and asks nothing itself (#981 C1) — its filler will; a crawler is not even located", async () => {
    const geo: GeoIp = { lookup: () => ({ country: "DE", lat: 50.8752, lon: 6.1694 }) } as unknown as GeoIp;
    const m = mcp("refreshed", { settledAt: 1_760_270_000_000 });
    const here = await homePlace(headers({ ...NAV, "x-forwarded-for": "192.0.2.77" }), "de", { ...o(m), geoipFile: undefined, geo, method: "GET", url: "http://shell/de" });
    expect(here.source).toBe("ip");
    expect(m.asked).toEqual([]);
    // #1065: no fill marker — the fuel card's own fragment asks, from the card's view
    expect(here.place?.html).not.toContain("data-vf-fill");
    const bot = mcp("refreshed");
    const p = places();
    await homePlace(headers({ ...NAV, "user-agent": "Googlebot/2.1", "x-forwarded-for": "192.0.2.77" }), "de", { ...o(bot, p), geoipFile: undefined, geo, method: "GET" });
    expect(bot.asked).toEqual([]);
    expect(p.mock.calls).toEqual([]);
  });

  it("curl/8 and the meta refresh's reload render the home and ask NOTHING — and their placeholder asks nothing either (#564 review)", async () => {
    const geo: GeoIp = { lookup: () => ({ country: "DE", lat: 50.8752, lon: 6.1694 }) } as unknown as GeoIp;
    const curl = mcp("refreshed");
    const c = await homePlace(headers({ ...CURL, "x-forwarded-for": "192.0.2.77" }), "de", { ...o(curl), geoipFile: undefined, geo, method: "GET", url: "http://shell/de" });
    expect(c.source).toBe("ip");
    expect(curl.asked).toEqual([]);
    const reload = mcp("refreshed");
    const r = await homePlace(headers({ ...NAV, "sec-fetch-user": "", "x-forwarded-for": "192.0.2.77" }), "de", { ...o(reload, places({ delayMs: 1_500 })), geoipFile: undefined, geo, method: "GET", url: "http://shell/de?r=auto" });
    expect(reload.asked).toEqual([]);
    expect(r.deferred?.html).toContain("&quot;how&quot;:&quot;held&quot;");
    expect(r.deferred?.html).not.toContain("&quot;how&quot;:&quot;fill&quot;");
  });

  it("a place page's cards that arrive inside its deadline are the page, ask nothing, and carry no marker (#1065, #1166)", async () => {
    const m = mcp("refreshed", { settledAt: 1_760_270_000_000 });
    const a = await resolvePlacePage("de", "alsdorf", { ...o(m, places({ delayMs: 100 })), request: req("GET") });
    expect(a.kind).toBe("page");
    expect(m.asked).toEqual([]);
    expect(a.kind === "page" && a.place.html).not.toContain("data-vf-fill");
    const head = mcp("refreshed");
    const h = await resolvePlacePage("de", "alsdorf", { ...o(head), request: req("HEAD") });
    expect(head.asked).toEqual([]);
    expect(h.kind === "page" && h.place.html).not.toContain("data-vf-fill");
  });

  // L2 (data-steward ruling 2026-10-15, #781): with the per-door ceilings gone a gate failure is no
  // longer capped at a dozen an hour, so the person-only gates carry the weight. Every ask that reached
  // the refresh would be an entry in its one queue — the stub records each one.
  it("L2: a crawler's page load (even one forging a browser's navigation headers) and a cross-site fragment request put NOTHING in the queue", async () => {
    const queue = mcp("pending", { queue: { position: 1, etaMs: 60_000 } });
    for (const ua of ["Googlebot/2.1 (+http://www.google.com/bot.html)", "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)"]) {
      await placeFirstRender("slug:alsdorf", "de", { ...o(queue), how: "page", request: req("GET", { ...NAV, "user-agent": ua }) });
    }
    const cross = new Request("http://shell/fragment/place", { method: "POST", headers: { ...FETCH, "sec-fetch-site": "cross-site", "content-type": "application/json" }, body: JSON.stringify({ at: "pt:50.875,6.1725", lang: "de", how: "manual" }) });
    expect((await placeRoute(cross, route(queue), places().api)).status).toBe(403);
    expect(queue.asked).toEqual([]);
    // since #981 C1 a person's page load asks nothing either; the control, so the assertion above is not vacuous:
    // the same person's fragment request (what that page's filler sends) does reach it
    await placeFirstRender("slug:alsdorf", "de", { ...o(queue), how: "page", request: req("GET", NAV) });
    expect(queue.asked).toEqual([]);
    const same = new Request("http://shell/fragment/place", { method: "POST", headers: { ...FETCH, "content-type": "application/json" }, body: JSON.stringify({ at: "pt:50.875,6.1725", lang: "de", how: "manual" }) });
    await placeRoute(same, route(queue), places().api);
    expect(queue.asked).toHaveLength(1);
  });
});
