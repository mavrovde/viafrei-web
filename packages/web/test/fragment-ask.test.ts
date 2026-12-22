/**
 * What `POST /fragment/place` and `POST /fragment/motorway-around` read (`lib/fragment-ask.ts`): a key the server
 * signed, or from a page of this site a catalogue key or a point on the site's grid inside the box around Germany.
 * Every refusal is decided before any read: the mock API's call count stays 0.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { askSigned, keyAskOf, PLACE_FILL_SCOPE, PLACE_KEY_SCOPE, POINT_BOX, signedAsk } from "../src/lib/fragment-ask.js";
import { placeRoute } from "../src/lib/fragment-route.js";
import { motorwayAroundRoute } from "../src/lib/motorway-around.js";
import { asksFromPage } from "../src/lib/fuel-refresh.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { placeCardsPlaceholder } from "../src/lib/place-first.js";
import { itemHtml } from "../src/blocks/site-search.js";
import { cellKey } from "../src/location/ladder.js";
import { islandLoader } from "../src/location/island.js";
import { fillScript } from "../src/lib/fill.js";
import { setLogSink } from "../src/lib/log.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock } from "./api-mock.js";
import { placeApi } from "./place-api-fake.js";

const KEY = "7e57".repeat(16);
const KEYS = { current: Buffer.from(KEY, "hex") };
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
/** A page's script: a same-origin fetch. */
const SCRIPT = { "user-agent": BROWSER, "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
/** A browser that sends no fetch metadata. */
const OLD = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1" };
/** The shapes that are no page of this site. */
const NOT_A_PAGE: Readonly<Record<string, Record<string, string>>> = {
  "no agent and no headers": {},
  "a command-line client": { "user-agent": "curl/8.7.1" },
  "a library's default agent": { "user-agent": "python-requests/2.32" },
  "another site's script": { ...SCRIPT, "sec-fetch-site": "cross-site" },
  "a same-site script of another origin": { ...SCRIPT, "sec-fetch-site": "same-site" },
  "a navigation's headers": { "user-agent": BROWSER, "sec-fetch-site": "same-origin", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" },
  "one header only, of a wrong value": { "user-agent": BROWSER, "sec-fetch-site": "none" },
  "a prefetch without fetch metadata": { ...OLD, "sec-purpose": "prefetch" },
  "a prefetch": { ...SCRIPT, "sec-purpose": "prefetch" },
  "a prerendering page": { ...SCRIPT, "sec-purpose": "prefetch;prerender" },
  "a declared automation with a script's headers": { ...SCRIPT, "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0 Safari/537.36" },
  "an unlisted crawler's agent with a script's headers": { ...SCRIPT, "user-agent": "Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)" },
  "a crawler's agent without headers": { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
  "a declared automation without headers": { "user-agent": "Mozilla/5.0 HeadlessChrome/131.0" },
};
const GRID = cellKey(50.9381, 6.9571);
const OFF_GRID = "pt:50.93811,6.95707";
const FAR = cellKey(40.4168, -3.7038);
const CATALOGUE = ["slug:koeln", "ags:05315000", "plz:50667", "dst:2886242", "poi:17"];

const req = (path: string, headers: Record<string, string>, body: Record<string, unknown>): Request => new Request(`http://shell${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const asking = (headers: Record<string, string>): { method: string; headers: Headers; url: string } => ({ method: "POST", headers: new Headers(headers), url: "http://shell/fragment/place" });

const lines: Record<string, unknown>[] = [];
const place = async (headers: Record<string, string>, body: Record<string, unknown>): Promise<{ readonly status: number; readonly reads: number; readonly res: Response }> => {
  const f = placeApi();
  const res = await placeRoute(req("/fragment/place", headers, { lang: "de", how: "saved", ...body }), { timeoutMs: 200, refreshFetch: () => Promise.reject(new Error("no refresh here")) }, f.api);
  return { status: res.status, reads: f.mock.calls.length, res };
};
const around = async (headers: Record<string, string>, body: Record<string, unknown>): Promise<{ readonly status: number; readonly reads: number; readonly asked: string }> => {
  const m = createApiMock({ fields: "all" });
  const res = await motorwayAroundRoute(req("/fragment/motorway-around", headers, { lang: "de", road: "a7", how: "browser", r: 10, ...body }), { api: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2_000 }, true);
  return { status: res.status, reads: m.calls.length, asked: m.calls.map((c) => String(c.url)).join(" ") };
};
const withKey = (): void => {
  vi.stubEnv("WEB_FRAGMENT_KEY", KEY);
};
let restore: (() => void) | null = null;
const logged = (): void => {
  lines.length = 0;
  restore = setLogSink((l) => void lines.push(JSON.parse(l) as Record<string, unknown>));
};

afterEach(() => {
  vi.unstubAllEnvs();
  restore?.();
  restore = null;
});

describe("a request from a page of this site, by its shape", () => {
  it("is a same-origin script's fetch, or a browser's request with no fetch metadata; nothing else", () => {
    expect(asksFromPage(asking(SCRIPT))).toBe(true);
    expect(asksFromPage(asking({ ...SCRIPT, "sec-fetch-mode": "same-origin" }))).toBe(true);
    expect(asksFromPage(asking(OLD))).toBe(true);
    for (const [name, h] of Object.entries(NOT_A_PAGE)) expect(asksFromPage(asking(h)), name).toBe(false);
    expect(asksFromPage({ ...asking(SCRIPT), method: "PUT" })).toBe(false);
  });
});

describe("the key a request may be read at", () => {
  it("a signed key is read as asked, whoever sends it", () => {
    expect(keyAskOf(asking({}), OFF_GRID, true)).toEqual({ kind: "read", at: OFF_GRID, signed: true });
  });

  it("from a page: a catalogue key, a grid point in the box; an off-grid point at its cell, never finer; a far one costs no read", () => {
    for (const h of [SCRIPT, OLD]) {
      for (const k of CATALOGUE) expect(keyAskOf(asking(h), k, false)).toEqual({ kind: "read", at: k, signed: false });
      expect(keyAskOf(asking(h), GRID, false)).toEqual({ kind: "read", at: GRID, signed: false });
      // the same cell written with trailing zeros is the same point
      expect(keyAskOf(asking(h), "pt:50.9400,6.9600", false).kind).toBe("read");
      expect(keyAskOf(asking(h), OFF_GRID, false)).toEqual({ kind: "read", at: cellKey(50.93811, 6.95707), signed: false });
      expect(keyAskOf(asking(h), "pt:50.94,6.96001", false)).toEqual({ kind: "read", at: "pt:50.94,6.96", signed: false });
      expect(keyAskOf(asking(h), FAR, false)).toEqual({ kind: "far" });
    }
    // the box's own corners are grid points inside it; one cell further out is far
    expect(keyAskOf(asking(SCRIPT), cellKey(POINT_BOX.south + 0.01, POINT_BOX.west + 0.01), false).kind).toBe("read");
    expect(keyAskOf(asking(SCRIPT), cellKey(POINT_BOX.north + 0.01, 10), false).kind).toBe("far");
    expect(keyAskOf(asking(SCRIPT), cellKey(50, POINT_BOX.east + 0.01), false).kind).toBe("far");
  });

  it("from anything else: refused, whatever the key", () => {
    for (const [name, h] of Object.entries(NOT_A_PAGE)) for (const k of [...CATALOGUE, GRID, OFF_GRID, FAR]) expect(keyAskOf(asking(h), k, false), `${name} ${k}`).toEqual({ kind: "refused" });
  });

  it("a verified crawler's request is read as before, under the same limits on the key", () => {
    const crawler = asking(NOT_A_PAGE["a crawler's agent without headers"] ?? {});
    expect(withAgentClass("search", () => keyAskOf(crawler, "slug:koeln", false))).toEqual({ kind: "read", at: "slug:koeln", signed: false });
    expect(withAgentClass("search", () => keyAskOf(crawler, OFF_GRID, false))).toEqual({ kind: "read", at: cellKey(50.93811, 6.95707), signed: false });
    expect(withAgentClass("crawler", () => keyAskOf(crawler, "slug:koeln", false))).toEqual({ kind: "refused" });
  });
});

describe("the signature beside a key", () => {
  it("is made with the key only; one scope's is none of another's, a changed value's none, an expired one's none", () => {
    const now = 1_800_000_000_000;
    const g = signedAsk(PLACE_KEY_SCOPE, [OFF_GRID], { keys: KEYS, nowMs: now });
    expect(g.g).toMatch(/^\d{10}\.[\w-]{43}$/u);
    expect(askSigned(PLACE_KEY_SCOPE, [OFF_GRID], g, { keys: KEYS, nowMs: now })).toBe(true);
    expect(askSigned(PLACE_FILL_SCOPE, [OFF_GRID], g, { keys: KEYS, nowMs: now })).toBe(false);
    expect(askSigned(PLACE_KEY_SCOPE, ["pt:50.93812,6.95707"], g, { keys: KEYS, nowMs: now })).toBe(false);
    expect(askSigned(PLACE_KEY_SCOPE, [OFF_GRID], g, { keys: KEYS, nowMs: now + 7 * 3_600_000 })).toBe(false);
    expect(askSigned(PLACE_KEY_SCOPE, [OFF_GRID], g, { keys: { current: Buffer.alloc(32, 1) }, nowMs: now })).toBe(false);
    expect(askSigned(PLACE_KEY_SCOPE, [OFF_GRID], {}, { keys: KEYS, nowMs: now })).toBe(false);
    expect(askSigned(PLACE_KEY_SCOPE, [OFF_GRID], { g: 7 }, { keys: KEYS, nowMs: now })).toBe(false);
    expect(signedAsk(PLACE_KEY_SCOPE, [OFF_GRID], { keys: undefined })).toEqual({});
    expect(askSigned(PLACE_KEY_SCOPE, [OFF_GRID], g, { keys: undefined, nowMs: now })).toBe(false);
  });

  it("the server signs what it issues: a page's placeholder, a suggestion's point", () => {
    withKey();
    const doc = { method: "GET", headers: new Headers({ "user-agent": BROWSER, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }), url: "http://shell/de" };
    const body = JSON.parse((/data-vf-body="([^"]+)"/u.exec(placeCardsPlaceholder("slug:koeln", "de", { how: "page", request: doc }))?.[1] ?? "").replaceAll("&quot;", '"')) as Record<string, unknown>;
    expect(askSigned(PLACE_FILL_SCOPE, ["de", "slug:koeln", "0"], body)).toBe(true);
    expect(askSigned(PLACE_FILL_SCOPE, ["de", "slug:bonn", "0"], body)).toBe(false);
    const hit = { kind: "station", name: "Köln Hbf", where: [], href: "/de/station/koeln-hbf", score: 1, family: null, read: null } as const;
    const li = itemHtml({ ...hit, at: OFF_GRID });
    const m = / data-at="pt:50\.93811,6\.95707" data-kind="station" data-g="(\d+\.[\w-]{43})">/u.exec(li);
    expect(askSigned(PLACE_KEY_SCOPE, [OFF_GRID], { g: m?.[1] })).toBe(true);
    // a catalogue key needs none
    expect(itemHtml({ ...hit, at: "ags:05315000" })).not.toContain("data-g=");
  });

  it("without a key nothing is signed and the markup is as before", () => {
    const hit = { kind: "station", name: "Köln Hbf", where: [], href: "/de/station/koeln-hbf", score: 1, family: null, read: null, at: OFF_GRID } as const;
    expect(itemHtml(hit)).toContain(' data-kind="station"><span');
  });
});

describe("POST /fragment/place reads only what it may", () => {
  it("a page's request: a catalogue key and a grid point are read", async () => {
    for (const h of [SCRIPT, OLD]) {
      const a = await place(h, { at: "slug:koeln" });
      expect(a.status).toBe(200);
      expect(a.reads).toBeGreaterThan(0);
      const p = await place(h, { at: GRID });
      expect(p.status).toBe(200);
      expect(p.res.headers.get("place-key")).toBe(GRID);
    }
  });

  it("a refusal is a 403 with no body, no read, private and no-store, and one line that names the route only", async () => {
    logged();
    for (const [name, h] of Object.entries(NOT_A_PAGE)) {
      for (const at of ["slug:koeln", GRID, OFF_GRID]) {
        const a = await place(h, { at });
        expect(a.status, `${name} ${at}`).toBe(403);
        expect(a.reads, `${name} ${at}`).toBe(0);
        expect(await a.res.text()).toBe("");
        expect(a.res.headers.get("cache-control")).toBe("private, no-store");
      }
    }
    const off = await place(SCRIPT, { at: OFF_GRID });
    expect([off.status, off.res.headers.get("place-key")]).toEqual([200, cellKey(50.93811, 6.95707)]);
    const refused = lines.filter((l) => l["kind"] === "fragment_refused");
    expect(refused.length).toBe(Object.keys(NOT_A_PAGE).length * 3);
    for (const l of refused) {
      expect(l["key"]).toBe("/fragment/place");
      expect(l["status"]).toBe(403);
      expect(JSON.stringify(l)).not.toMatch(/pt:|50\.9|slug:/u);
    }
  });

  it("a point far from Germany is answered as all of Germany without a read; a key of no shape is a 404 without one", async () => {
    const far = await place(SCRIPT, { at: FAR });
    expect([far.status, far.reads, far.res.headers.get("place-outside")]).toEqual([200, 0, "far"]);
    for (const at of ["pt:abc", "slug:Köln", "x:1", ""]) expect([(await place(SCRIPT, { at })).status, (await place(SCRIPT, { at })).reads], at).toEqual([404, 0]);
  });

  it("a signed key is read off the grid, from any client; the same signature keeps no other point exact, and none after its time", async () => {
    withKey();
    const g = signedAsk(PLACE_KEY_SCOPE, [OFF_GRID]);
    for (const h of [SCRIPT, OLD, {}]) {
      const a = await place(h, { at: OFF_GRID, ...g });
      expect(a.status).toBe(200);
      expect(a.res.headers.get("place-key")).toBe(OFF_GRID);
    }
    const fill = signedAsk(PLACE_FILL_SCOPE, ["de", OFF_GRID, "1"]);
    expect((await place({}, { at: OFF_GRID, snap: true, ...fill })).status).toBe(200);
    // the fill's signature covers its language and snap
    expect((await place({}, { at: OFF_GRID, ...fill })).status).toBe(403);
    expect((await place({}, { at: OFF_GRID, snap: true, lang: "en", ...fill })).status).toBe(403);
    const other = await place(SCRIPT, { at: "pt:50.93812,6.95707", ...g });
    expect([other.status, other.res.headers.get("place-key")]).toEqual([200, cellKey(50.93812, 6.95707)]);
    const old = signedAsk(PLACE_KEY_SCOPE, [OFF_GRID], { nowMs: Date.now() - 7 * 3_600_000 });
    // a signature that ran out: from a page the point is read at its cell (the page recovers by itself), else refused
    const late = await place(SCRIPT, { at: OFF_GRID, ...old });
    expect([late.status, late.res.headers.get("place-key")]).toEqual([200, cellKey(50.93811, 6.95707)]);
    const lateElsewhere = await place({}, { at: OFF_GRID, ...old });
    expect([lateElsewhere.status, lateElsewhere.reads]).toEqual([403, 0]);
    // a catalogue key with one is judged as an unsigned key
    expect((await place(SCRIPT, { at: "slug:koeln", ...signedAsk(PLACE_KEY_SCOPE, ["slug:koeln"], { nowMs: Date.now() - 7 * 3_600_000 }) })).status).toBe(200);
  });
});

describe("POST /fragment/motorway-around reads only what it may", () => {
  it("a page's request for a grid point is read; a refusal is a 403 with no read", async () => {
    logged();
    const ok = await around(SCRIPT, { at: "pt:51.31,9.4875" });
    expect(ok.status).toBe(200);
    expect(ok.reads).toBeGreaterThan(0);
    expect((await around(OLD, { at: "pt:51.31,9.4875" })).status).toBe(200);
    for (const [name, h] of Object.entries(NOT_A_PAGE)) expect(await around(h, { at: "pt:51.31,9.4875" }), name).toMatchObject({ status: 403, reads: 0 });
    // an off-grid point is read at its cell, never finer
    const cellRead = await around(SCRIPT, { at: "pt:51.31001,9.4875" });
    expect([cellRead.status, cellRead.asked.includes("51.31001"), cellRead.asked.includes("51.31%2C9.4875") || cellRead.asked.includes("51.31,9.4875")]).toEqual([200, false, true]);
    expect(await around({}, { at: "slug:kassel" })).toMatchObject({ status: 403, reads: 0 });
    expect(await around(SCRIPT, { at: FAR })).toMatchObject({ status: 404, reads: 0 });
    expect(await around(SCRIPT, { at: "nothing" })).toMatchObject({ status: 404, reads: 0 });
    for (const l of lines.filter((x) => x["kind"] === "fragment_refused")) {
      expect(l["key"]).toBe("/fragment/motorway-around");
      expect(JSON.stringify(l)).not.toMatch(/pt:|51\.3/u);
    }
    expect(lines.filter((x) => x["kind"] === "fragment_refused").length).toBe(Object.keys(NOT_A_PAGE).length + 1);
  });

  it("a signed point is read off the grid; the place fill's signature is none of this route's", async () => {
    withKey();
    const at = "pt:51.31001,9.4875";
    expect((await around({}, { at, ...signedAsk(PLACE_KEY_SCOPE, [at]) })).status).toBe(200);
    expect((await around({}, { at, ...signedAsk(PLACE_KEY_SCOPE, [at]) })).asked).toContain("51.31001");
    expect(await around({}, { at, ...signedAsk(PLACE_FILL_SCOPE, ["de", at, "0"]) })).toMatchObject({ status: 403, reads: 0 });
  });
});

describe("a prerendering page asks nothing until it is activated", () => {
  type Doc = { prerendering: boolean; hidden: boolean; added: string[]; fire: Record<string, () => void>; addEventListener(n: string, f: () => void): void; currentScript: null; createElement(): Record<string, unknown>; head: { appendChild(): void } };
  const doc = (prerendering: boolean): Doc => {
    const d: Doc = { prerendering, hidden: true, added: [], fire: {}, addEventListener: (n, f) => void (d.fire[n] = f), currentScript: null, createElement: () => ({}), head: { appendChild: () => void d.added.push("script") } };
    return d;
  };

  it("the filler starts on `prerenderingchange`, not before", () => {
    const d = doc(true);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped script is the point
    new Function("window", fillScript())({ document: d });
    expect(Object.keys(d.fire)).toEqual(["prerenderingchange"]);
  });

  it("the island's file is asked for on `prerenderingchange`, not before; a page that is not prerendering asks at once", () => {
    const cfg = { lang: "de", server: { source: "none", at: null, label: null }, labels: {} as never, cell: { lat: 0, lon: 0 } } as const;
    const run = (d: Doc): { vfIslandP?: Promise<unknown> } => {
      const w: { vfIslandP?: Promise<unknown>; vfIsland: () => void } = { vfIsland: () => undefined };
      // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped script is the point
      new Function("window", "document", "setTimeout", islandLoader(cfg))(w, d, (f: () => void) => f());
      w.vfIslandP?.catch(() => undefined);
      return w;
    };
    const pre = doc(true);
    run(pre);
    expect([Object.keys(pre.fire), pre.added]).toEqual([["prerenderingchange"], []]);
    pre.fire["prerenderingchange"]?.();
    expect(pre.added).toEqual(["script"]);
    const shown = doc(false);
    run(shown);
    expect([Object.keys(shown.fire), shown.added]).toEqual([[], ["script"]]);
  });
});
