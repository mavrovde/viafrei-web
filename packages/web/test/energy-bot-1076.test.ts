/**
 * #1076 AC "Crawler user agents never trigger a provider refresh; a test asserts zero Tankerkönig calls for a bot
 * request" — through the WHOLE chain a fuel station's page view can reach, with only the provider faked:
 *
 *   the shell's page (`resolveEnergyPage`) and its prices fragment (`fuelStationRoute`)
 *     → the REAL digest app (`createApp`, its `/internal/fuel/<slug>` and `/…/prices` routes, over a stub page
 *       service that holds a price two days old, so a person's view is answered with `Fuel-Ask`)
 *     → the refresh door, viafrei-api's `POST /v1/refreshes` (the main app's 2.6.60; the old MCP process's `/internal/fuel/refresh`
 *       until 2.6.60), a loopback stand-in that records each refresh it is asked as the provider call it can cause:
 *       the live-ingestor behind viafrei-api refreshes under its own guards, tested in its own repository.
 *
 * A crawler (an nginx agent class, a crawler user agent, a prefetch, a navigation replayed at the fragment, a HEAD)
 * reads the page and the refused sentence and causes ZERO provider calls and zero door requests. A person's view of
 * the same page, with the same stale price, causes exactly one door request and a provider call — the control that
 * proves the chain is wired and can fire. Loopback only; no network, no live provider.
 */
import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../../.pinned/app/packages/digest/dist/src/server/app.js";
import { createDigestService } from "../../../.pinned/app/packages/digest/dist/src/server/service.js";
import type { EnergyPageService, FuelPage } from "../../../.pinned/app/packages/digest/dist/src/server/energy-page-service.js";
import { resolveEnergyPage } from "../src/lib/energy-page.js";
import { FUEL_STATION_PATH, FUEL_STATION_ROOT, fuelStationRoute } from "../src/lib/fuel-station.js";
import { AGENT_CLASS_HEADER } from "../src/lib/agent-class.js";

const SLUG = "beispiel-beispielstadt-beispielweg-abcdefghij";
const AT = { lat: 49.45, lon: 11.06 };
const TWO_DAYS_MS = 2 * 86_400_000;

const row = { id: "f-1", brand: "Beispiel", name: "Beispiel-Tankstelle 125", street: "Beispielweg", house_no: "125", postcode: "50000", city: "Beispielstadt", land: "BY", town_places: null, whole_day: true, lat: AT.lat, lon: AT.lon, day: "2026-11-02" };
const page: FuelPage = { kind: "fuel", slug: SLUG, row, town: { ags: "09564000", name: "Nürnberg" }, exit: null, near: [] };

/** The digest's page service: the page, and a held price two days old (outside the cache window, inside the held one). */
function energy(): EnergyPageService & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    fuel: (s) => (asked.push(`fuel:${s}`), Promise.resolve({ ok: true, value: { kind: "page", page } })),
    charging: () => Promise.resolve({ ok: true, value: { kind: "missing" } }),
    fuelPrices: (s) => (
      asked.push(`prices:${s}`),
      Promise.resolve({ ok: true, value: { kind: "page", page: { row, prices: [{ product: "e5", label: "Super E5", unit: "EUR/l", price: "1.699", observed_at: new Date(Date.now() - TWO_DAYS_MS), is_open: true }] } } })
    ),
    list: () => Promise.resolve({ ok: true, value: { total: 0, parts: 0, entries: [] } }),
    counters: () => ({ reads: 0, listHits: 0, failures: 0, collisions: 0 }),
  };
}

const listen = (app: { listen: (port: number, host: string, cb: () => void) => Server }): Promise<{ url: string; server: Server }> =>
  new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, server }));
  });

let digestUrl = "";
let doorUrl = "";
const servers: Server[] = [];
let es: ReturnType<typeof energy>;
/** The two Tankerkönig calls of the shared port, and every request the door received. */
const provider = { prices: vi.fn(), list: vi.fn() };
const door: string[] = [];

beforeAll(async () => {
  es = energy();
  const service = createDigestService({ db: null, now: () => new Date(), cacheSeconds: 30, autobahnFreshSeconds: 1800 });
  const d = await listen(createApp({ service, energy: es }));
  digestUrl = d.url;
  servers.push(d.server);
  // the refresh door: viafrei-api's answer for a settled refresh, each request counted as the provider call it causes
  const s = await listen(
    createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { source?: string; subject?: { at?: string } };
        provider.prices(body.subject?.at);
        res.writeHead(201, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: { id: "1", source: body.source, state: "refreshed", createdAt: new Date().toISOString(), settledAt: new Date().toISOString(), reason: null, reused: false, queue: null } }));
      });
    }),
  );
  doorUrl = s.url;
  servers.push(s.server);
});
afterAll(async () => {
  for (const s of servers) await new Promise((r) => s.close(r));
});

beforeEach(() => {
  provider.prices.mockClear();
  provider.list.mockClear();
  door.length = 0;
  es.asked.length = 0;
});

/** Every request the shell sends the door, recorded on its way (the shell's own `refreshFetch` seam). */
const doorFetch = (u: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => {
  door.push(`${init.method} ${new URL(u).pathname}`);
  return fetch(u, init);
};

const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const NAV = { "user-agent": PERSON["user-agent"], "sec-fetch-site": "none", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
const fragmentReq = (h: Record<string, string>, method = "GET") => new Request(`https://viafrei.de${FUEL_STATION_PATH}?station=${SLUG}&lang=de`, { method, headers: h });

/** One page view: the page, then the prices fragment its script asks (a crawler that runs scripts asks it too). */
async function view(h: Record<string, string>, method = "GET"): Promise<{ page: string; prices: string }> {
  const o = { baseUrl: digestUrl, timeoutMs: 1_500 };
  const p = await resolveEnergyPage("fuel", "de", SLUG, o);
  expect(p.kind).toBe("page");
  const res = await fuelStationRoute(fragmentReq(h, method), { ...o, refreshUrl: { url: doorUrl, key: "test-site-key-0123456789" }, refreshFetch: doorFetch });
  return { page: p.kind === "page" ? p.head.html : "", prices: await res.text() };
}

const CRAWLERS: [string, Record<string, string>, string?][] = [
  ["nginx agent class 'search'", { ...PERSON, [AGENT_CLASS_HEADER]: "search" }],
  ["nginx agent class 'ai'", { ...PERSON, [AGENT_CLASS_HEADER]: "ai" }],
  ["nginx agent class 'seo'", { ...PERSON, [AGENT_CLASS_HEADER]: "seo" }],
  ["Googlebot rendering the page's script (a browser's fetch headers, the crawler's UA)", { ...PERSON, "user-agent": "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }],
  ["bingbot", { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)" }],
  ["GPTBot", { ...PERSON, "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)" }],
  ["ClaudeBot", { ...PERSON, "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)" }],
  ["no user agent", { "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" }],
  ["a navigation replayed at the fragment", NAV],
  ["a prefetch", { ...PERSON, "sec-purpose": "prefetch" }],
  ["a HEAD", PERSON, "HEAD"],
];

describe("#1076 a crawler's view of a fuel station's page causes zero Tankerkönig calls (the whole chain)", () => {
  it("the control: a person's view of the same stale price asks the door once and the provider is called", { timeout: 2_000 }, async () => {
    const v = await view(PERSON);
    expect(v.page).toContain(`data-station="${SLUG}"`);
    expect(v.prices).toMatch(new RegExp(`^<div class="${FUEL_STATION_ROOT}"`));
    expect(door).toEqual(["POST /v1/refreshes"]);
    expect(provider.prices.mock.calls.length + provider.list.mock.calls.length).toBeGreaterThanOrEqual(1);
    // the digest read the held prices for the person (twice: the first read, then the read with the refresh's note)
    expect(es.asked.filter((a) => a.startsWith("prices:")).length).toBe(2);
  });
  for (const [what, h, method] of CRAWLERS)
    it(`${what}: the page and the sentence, no price read, no door request, zero provider calls`, { timeout: 2_000 }, async () => {
      const v = await view(h, method);
      expect(v.page).toContain(`data-station="${SLUG}"`);
      // the page itself carries no figure, and the refused fragment carries none either
      for (const html of [v.page, v.prices]) expect(html).not.toMatch(/1[.,]69/);
      expect(door).toEqual([]);
      expect(provider.prices).not.toHaveBeenCalled();
      expect(provider.list).not.toHaveBeenCalled();
      // the digest was asked for the page; it never read a price for the crawler (`refused=1` asks the service nothing)
      expect(es.asked).toEqual([`fuel:${SLUG}`]);
    });
  it("a burst of crawler views over every class: still zero provider calls", { timeout: 2_000 }, async () => {
    for (let i = 0; i < 5; i += 1) for (const [, h, method] of CRAWLERS) await view(h, method);
    expect(door).toEqual([]);
    expect(provider.prices).not.toHaveBeenCalled();
    expect(provider.list).not.toHaveBeenCalled();
  });
});
