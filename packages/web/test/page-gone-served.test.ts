/**
 * A page that is gone, through Astro itself: the built site behind its own node adapter, asked over loopback HTTP with
 * the raw address on the wire, on the API mock. A verified crawler's held copy of a page goes only
 * when the page says that the API itself holds nothing under its slug. A misspelt address that Astro reads as a living
 * page's path (an encoded backslash is a slash to it, an encoded tab or line break nothing) answers its 404 and drops
 * nothing, and neither does an error page in front of the API.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, get, type RequestListener } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEGRADED_HEADER } from "../src/lib/degraded.js";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";
import { startApiMockServer } from "./api-mock-server.js";
import { problem, RELEASE_A, snapshotOf, type MockReply } from "./api-mock.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SITE = "stromwerk-fulda-ladeweg";
const CHARGING = `/de/charging/${SITE}`;
const PLACE = "/de/place/koeln";
const ROAD = "/de/road/b51";
const STATION = "/de/station/koeln-hbf";
const STOP = `${STATION}/stop/de-05315-11212`;

type Ex = { data: Record<string, unknown>; meta: Record<string, unknown> };
/** The one charging site there is; any other slug is the API's own 404. */
const site = (url: URL): MockReply => {
  if (!url.pathname.endsWith(`/${SITE}`)) return problem(404, "not-found");
  const e = structuredClone(snapshotOf<Ex>("getChargingSite")!);
  e.data["slug"] = SITE;
  return { status: 200, body: e };
};

const closing: (() => Promise<unknown>)[] = [];
let origin = "";
const saved = process.env["VIAFREI_API_URL"];

/** The API every next request reads: a new origin, so nothing an earlier one answered is held for it (`siteApiCache`). */
async function api(reply?: MockReply): Promise<void> {
  const all = reply === undefined ? { getChargingSite: site } : Object.fromEntries(["getChargingSite", "listRoadSituations", "getStationPage", "getPlaceOverview"].map((op) => [op, () => reply]));
  const s = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: all });
  closing.push(s.close);
  process.env["VIAFREI_API_URL"] = s.url;
}
/** An origin that answers every read with an HTML error page of this status: not the API's word. */
async function errorPages(status: number): Promise<void> {
  const s = createServer((_q, r) => void r.writeHead(status, { "content-type": "text/html", connection: "close" }).end("<h1>error</h1>"));
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  closing.push(() => new Promise((ok) => s.close(ok)));
  process.env["VIAFREI_API_URL"] = `http://127.0.0.1:${String((s.address() as AddressInfo).port)}`;
}
const down = (): Promise<void> => api(problem(503, "upstream-unavailable"));

/** One request with `path` as it is on the wire, a verified crawler's or a person's; the answer read to its end. */
const ask = (path: string, who: "crawler" | "person" = "crawler"): Promise<{ readonly status: number; readonly degraded: boolean }> =>
  new Promise((ok, fail) => {
    const u = new URL(origin);
    const headers = who === "crawler" ? { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", [VERIFIED_BOT_HEADER]: "1" } : { "user-agent": "Mozilla/5.0", "accept-language": "de" };
    get({ host: u.hostname, port: u.port, path, headers, agent: false }, (r) => {
      r.resume();
      r.on("end", () => ok({ status: r.statusCode ?? 0, degraded: r.headers[DEGRADED_HEADER.toLowerCase()] !== undefined }));
      r.on("error", fail);
    }).on("error", fail);
  });
/** Whether the page's copy is held: with the API down, a verified crawler gets it, else the 503. */
const held = async (path: string): Promise<boolean> => {
  await down();
  const a = await ask(path);
  expect([200, 503], path).toContain(a.status);
  expect(a.status === 503 || a.degraded, "a 200 of an API that is down is the copy").toBe(true);
  return a.status === 200;
};
const hold = async (path: string): Promise<void> => {
  await api();
  expect(await ask(path), path).toEqual({ status: 200, degraded: false });
  expect(await held(path), `${path} is held`).toBe(true);
};

beforeAll(async () => {
  // the site as it is released: `astro build` into a directory of its own, then the entry's request handler
  const out = mkdtempSync(join(tmpdir(), "vf-page-gone-"));
  closing.push(() => Promise.resolve(rmSync(out, { recursive: true, force: true })));
  const astro = join(dirname(createRequire(import.meta.url).resolve("astro/package.json")), "bin/astro.mjs");
  // without the test run's own marks: Astro and Vite read them
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITEST") && k !== "NODE_ENV"));
  await promisify(execFile)(process.execPath, [astro, "build", "--outDir", out], { cwd: ROOT, env: { ...env, ASTRO_TELEMETRY_DISABLED: "1" } });
  vi.stubEnv("ASTRO_NODE_AUTOSTART", "disabled");
  await api();
  const { handler } = (await import(/* @vite-ignore */ pathToFileURL(join(out, "server/entry.mjs")).href)) as { handler: RequestListener };
  const server = createServer(handler);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  closing.push(() => new Promise((ok) => server.close(ok)));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}, 180_000);

afterAll(async () => {
  for (const close of closing.reverse()) await close();
  vi.unstubAllEnvs();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

describe("nobody can empty the held pages with a misspelt address", () => {
  for (const good of [CHARGING, PLACE, ROAD, STATION, STOP]) {
    it(`${good} with an encoded backslash, tab, line break or double encoding at its end: the good copy stays`, async () => {
      await hold(good);
      await api();
      for (const end of ["%5C", "%09", "%0A", "%0D", "%255C", "%5C%5C", "/%5C", "%20"]) await ask(`${good}${end}`, "person");
      expect(await held(good)).toBe(true);
    }, 60_000);
  }
  it("the addresses the review named answer 404", async () => {
    await api();
    for (const a of [`${CHARGING}%5C`, `${CHARGING}%09`, `${CHARGING}%0A`, `${CHARGING}%0D`, `${CHARGING}%255C`, `${ROAD}%5C`]) expect((await ask(a, "person")).status, a).toBe(404);
  });
});

describe("a page the API itself says is gone loses its copy, whoever was told", () => {
  for (const good of [CHARGING, STATION, STOP]) {
    it(`${good}: 200, 410, 503 is the 503; the same with the API's 404`, async () => {
      for (const [status, name] of [[410, "gone"], [404, "not-found"]] as const) {
        await hold(good);
        await api(problem(status, name));
        expect((await ask(good, "person")).status).toBe(status);
        expect(await held(good), `${String(status)} ${name}`).toBe(false);
      }
    }, 60_000);
  }
  it("a road: 200, 404, 503 is the 503", async () => {
    await hold(ROAD);
    await api(problem(404, "not-found"));
    expect((await ask(ROAD)).status).toBe(404);
    expect(await held(ROAD)).toBe(false);
  });
  it("a place: the API's 404 is enough, though the name lookup after it did not answer (503)", async () => {
    await hold(PLACE);
    await api(problem(404, "not-found"));
    expect((await ask(PLACE)).status).toBe(503);
    expect(await held(PLACE)).toBe(false);
  });
});

describe("an error page in front of the API is no word on the page", () => {
  it("an HTML 410 is never the gone page, an HTML 404 drops nothing: the copy stays", async () => {
    await hold(CHARGING);
    await errorPages(410);
    // a person's page the API did not answer for is the waiting page, never the gone page
    expect(await ask(CHARGING, "person")).toEqual({ status: 200, degraded: true });
    expect(await ask(CHARGING)).toEqual({ status: 200, degraded: true });
    await errorPages(404);
    expect((await ask(CHARGING, "person")).status).toBe(404);
    expect(await held(CHARGING)).toBe(true);
  });
});
