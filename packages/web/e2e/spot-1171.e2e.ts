/**
 * #1171: "use my location" at one of our objects with a page opens that page. Against the REAL built shell and a
 * API stand-in whose `POST /v1/spot` knows three planted objects (a station, a fuel station, a charging site), in
 * a real browser with an emulated position: on each object the click lands on its page in the visitor's language; in
 * an open field it shows the cell's cards as before. Whatever happens, the precise position leaves the browser in ONE
 * POST body only — in no request URL, never in a request line the API is sent — and the device keeps the rounded cell, never
 * the position.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startShell } from "./server.js";
import { startApiStandIn, type StandInSpot } from "./api-stand-in.js";
import { CELL_DEG } from "../src/location/ladder.js";
import { LORRY_CELL_DEG } from "../src/features/place/lorry-read.js";
import { SPEED_CELL_DEG } from "../src/features/place/speed-read.js";

const PORT = 8911;
const BASE = `http://127.0.0.1:${String(PORT)}`;
// ~35 m from the station's own point (50.94303, 6.958729), which its page reads openly: the person's digits are not the station's
const STATION: StandInSpot = { lat: 50.943321, lon: 6.959012, path: "station/koeln-hbf", label: "Köln Hbf" };
const FUEL: StandInSpot = { lat: 51.012347, lon: 7.004561, path: "fuel/aral-test-strasse-abcdefghij", label: "Aral, Teststraße" };
const CHARGING: StandInSpot = { lat: 51.123457, lon: 7.104563, path: "charging/teststrom-markt-abcdefghij", label: "Teststrom, Markt" };
// inside its cell, away from every edge: a point read at the cell is told apart from the person's
const FIELD = { lat: 52.003123, lon: 9.004456 };
/** A person's browser: the lookup asks only for a person (C3), and headless Chromium names itself in its user agent. */
const PERSON_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
let browser: Browser;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  api = await startApiStandIn({ spots: [STATION, FUEL, CHARGING] });
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

/** The digits of a position that must not appear anywhere but the one POST body. */
const digits = (p: { lat: number; lon: number }): string[] => [String(p.lat), String(p.lon), p.lat.toFixed(4), p.lon.toFixed(4)];

type Seen = { urls: string[]; spotPosts: string[] };
async function at(p: { lat: number; lon: number }, lang: string, userAgent: string = PERSON_UA): Promise<{ page: Page; seen: Seen; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ userAgent, viewport: { width: 1000, height: 900 }, geolocation: { latitude: p.lat, longitude: p.lon, accuracy: 15 }, permissions: ["geolocation"] });
  const page = await ctx.newPage();
  const seen: Seen = { urls: [], spotPosts: [] };
  page.on("request", (r) => {
    seen.urls.push(r.url());
    if (new URL(r.url()).pathname === "/fragment/spot") {
      expect(r.method()).toBe("POST");
      seen.spotPosts.push(r.postData() ?? "");
    }
  });
  await page.goto(`${BASE}/${lang}`, { waitUntil: "networkidle" });
  return { page, seen, close: () => ctx.close() };
}

async function stored(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      out.push(`${k}=${localStorage.getItem(k) ?? ""}`);
    }
    return out.join("\n");
  });
}

/** Headless Chromium's own user agent, as it sends it. */
async function headlessUa(): Promise<string> {
  const ctx = await browser.newContext();
  const ua = await (await ctx.newPage()).evaluate(() => navigator.userAgent);
  await ctx.close();
  expect(ua).toMatch(/HeadlessChrome/u);
  return ua;
}

/**
 * Every point a request line carries (`at=lat,lon`, in the browser's URLs and the API's) is no finer than the ~500 m
 * cell the island rounds to (CELL_DEG, unchanged since 0.11.7): on the cell's grid, or on a card's coarser grid (the
 * speed and lorry cells, read at their centres: half steps). A finer point would be the person's, logged at the edge
 * and the API.
 */
function noFinerThanTheCell(lines: readonly string[]): void {
  const on = (v: number, step: number): boolean => Math.abs(v / step - Math.round(v / step)) < 1e-6;
  for (const line of lines) {
    const at = new URL(line, "http://x").searchParams.get("at");
    const m = at === null ? null : /^(-?[\d.]+),(-?[\d.]+)$/u.exec(at);
    if (m === null) continue;
    const [lat, lon] = [Number(m[1]), Number(m[2])];
    const grid = (on(lat, CELL_DEG.lat) && on(lon, CELL_DEG.lon)) || [SPEED_CELL_DEG, LORRY_CELL_DEG].some((g) => on(lat, g / 2) && on(lon, g / 2));
    expect(grid, `a point finer than the cell: ${line}`).toBe(true);
  }
}

function onlyInTheBody(seen: Seen, p: { lat: number; lon: number }, apiFrom: number): void {
  expect(seen.spotPosts.length).toBe(1);
  expect((JSON.parse(seen.spotPosts[0] ?? "{}") as { lat: number }).lat).toBe(p.lat);
  for (const d of digits(p)) {
    for (const u of seen.urls) expect(u, `a request URL carries ${d}`).not.toContain(d);
    for (const h of api.hits.slice(apiFrom)) expect(h, `the API's request line carries ${d}`).not.toContain(d);
  }
}

describe("#1171 'use my location' at an object opens its page", () => {
  for (const [name, obj, lang] of [
    ["a station", STATION, "de"],
    ["a fuel station", FUEL, "en"],
    ["a charging site", CHARGING, "de"],
  ] as const) {
    it(`on ${name}: the click lands on its page in the visitor's language; the device keeps the cell, never the position`, async () => {
      const from = api.hits.length;
      const { page, seen, close } = await at(obj, lang);
      await Promise.all([page.waitForURL(`${BASE}/${lang}/${obj.path}`, { timeout: 2000 }), page.click("#place-geo")]);
      onlyInTheBody(seen, obj, from);
      const s = await stored(page);
      for (const d of digits(obj)) expect(s, `the device stored ${d}`).not.toContain(d);
      expect(s).toContain("pt:");
      await close();
    });
  }

  it("in an open field: the cell's cards, the URL stays the home, and still one POST alone carries the position", async () => {
    const from = api.hits.length;
    const { page, seen, close } = await at(FIELD, "de");
    const [res] = await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === "/fragment/spot", { timeout: 2000 }), page.click("#place-geo")]);
    expect(res.status()).toBe(204);
    await page.waitForLoadState("networkidle");
    await page.waitForFunction(() => (document.getElementById("place-pill-label")?.textContent ?? "").includes("Teststadt"), undefined, { timeout: 2000 });
    expect(new URL(page.url()).pathname).toBe("/de");
    expect(await page.locator("#place-slot .pcard").count()).toBeGreaterThan(0);
    onlyInTheBody(seen, FIELD, from);
    noFinerThanTheCell([...seen.urls, ...api.hits.slice(from)]);
    await close();
  });

  it("C3: a browser naming itself a robot (headless Chromium's own user agent) on a station: the lookup is never asked of the API, and the cards of its cell are refused", async () => {
    const from = api.spotBodies.length;
    const { page, close } = await at(STATION, "de", await headlessUa());
    // the lookup is asked and answered (204 from the gate) — and only then is the outcome judged, not before it lands
    const placed = page.waitForResponse((r) => new URL(r.url()).pathname === "/fragment/place", { timeout: 10_000 });
    const [res] = await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === "/fragment/spot", { timeout: 2000 }), page.click("#place-geo")]);
    expect(res.status()).toBe(204);
    await page.waitForLoadState("networkidle");
    // a declared automation is no person's page: the cards of its cell are not read (`lib/fragment-ask.ts`), the pill names no place
    expect((await placed).status()).toBe(403);
    expect(await page.locator("#place-pill-label").textContent()).not.toContain("Köln");
    expect(new URL(page.url()).pathname).toBe("/de");
    expect(api.spotBodies.length).toBe(from);
    await close();
  });

  it("without the click (the permission already granted) nothing is asked: the cards, no POST", async () => {
    const { page, seen, close } = await at(STATION, "de");
    await page.waitForFunction(() => (document.getElementById("place-pill-label")?.textContent ?? "").length > 0, undefined, { timeout: 2000 });
    expect(seen.spotPosts).toEqual([]);
    expect(new URL(page.url()).pathname).toBe("/de");
    await close();
  });
});
