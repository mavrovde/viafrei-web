/**
 * An older address the site no longer answers — a charging or fuel page (the ten-letter key published before the slugs were stored, or another
 * record of the site's place) that the API answers under another, current slug: the RENDERED route answers 410 Gone,
 * never a 301 and never a link to the current slug (owner: a page answers only at its current slug), so a crawler
 * drops it sooner than a 404. An unknown slug stays 404. The same for a stop view's old five-part key (the 0.11 site's
 * quay key) on a known station; a three-part key naming no stop of the walk stays 404, as on 0.11.7. Through Astro's container, on the API mock (loopback, no network).
 */
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { first, text } from "@viafrei/design/testing";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { startApiMockServer } from "./api-mock-server.js";
import { exampleOf, problem, RELEASE_A, snapshotOf, type MockReply } from "./api-mock.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FUEL_FILE = "/src/pages/[lang]/fuel/[slug].astro";
const CHARGING_FILE = "/src/pages/[lang]/charging/[slug].astro";
const STATION_FILE = "/src/pages/[lang]/station/[slug].astro";
const STOP_FILE = "/src/pages/[lang]/station/[slug]/stop/[stop].astro";
const OLD = "stromwerk-fulda-ladeweg-abcdefghij";
const UNKNOWN = "nobody-nowhere-noweg";
/** A site or a station the API answers a 410 for: closed for good. */
const CLOSED = "stromwerk-fulda-schlussweg";
const CURRENT = "stromwerk-fulda-ladeweg";

type Ex = { data: Record<string, unknown>; meta: Record<string, unknown> };
/** The recorded answer under the current slug, whatever slug was asked; an unknown slug is the API's 404. */
const under = (ex: Ex | undefined) => (url: URL): MockReply => {
  if (url.pathname.endsWith(`/${UNKNOWN}`)) return problem(404, "not-found");
  if (url.pathname.endsWith(`/${CLOSED}`)) return problem(410, "gone");
  if (ex === undefined) throw new Error("no recorded example");
  const e = structuredClone(ex);
  e.data["slug"] = CURRENT;
  return { status: 200, body: e };
};

/** The recorded station; closed for good a 410, closed for a short time (the API's own rule) a 404 as an unknown one. */
const station = (url: URL): MockReply => {
  if (url.pathname.includes(`/${CLOSED}/`)) return problem(410, "gone");
  if (url.pathname.includes(`/${UNKNOWN}/`)) return problem(404, "not-found");
  return { status: 200, body: snapshotOf<Ex>("getStationPage") };
};

let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: { getChargingSite: under(snapshotOf<Ex>("getChargingSite")), getFuelStation: under(exampleOf<Ex>("getFuelStation")), getStationPage: station } });
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  // the pages' first compile belongs to the setup: on a busy machine it alone is longer than one test's time
  for (const file of [CHARGING_FILE, FUEL_FILE, STATION_FILE, STOP_FILE]) await vite.ssrLoadModule(file);
}, 120_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

const render = async (file: string, kind: string, slug: string, stop?: string): Promise<Response> => {
  const mod = (await vite!.ssrLoadModule(file)) as { default: Parameters<AstroContainer["renderToResponse"]>[0] };
  return container.renderToResponse(mod.default, {
    params: stop === undefined ? { lang: "de", slug } : { lang: "de", slug, stop },
    request: new Request(`${SITE_ORIGIN}/de/${kind}/${slug}${stop === undefined ? "" : `/stop/${stop}`}`, { headers: { "accept-language": "de", "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
};

describe("an older address the API knows under another slug: 410, no redirect, no link", () => {
  for (const [file, kind] of [[CHARGING_FILE, "charging"], [FUEL_FILE, "fuel"]] as const) {
    it(kind, async () => {
      const r = await render(file, kind, OLD);
      expect(r.status).toBe(410);
      expect(r.headers.get("location")).toBeNull();
      const html = await r.text();
      const code = first(html, ".notfound__code");
      expect(code === null ? null : text(code)).toBe("410");
      expect(html).not.toContain(CURRENT);
      expect(html).not.toContain(`energypage--${kind}`);
    });
    it(`${kind}: an unknown slug is the 404 page, not the gone page`, async () => {
      // the route rewrites to /404 (the 404 page); the container holds no /404 route, so the rewrite is what it reports
      await expect(render(file, kind, UNKNOWN)).rejects.toThrow(/route \/404\b/);
    });
  }
});

describe("a stop view's old five-part key on a known station: 410, no redirect, no link; a three-part key it names no stop by: 404", () => {
  it("the old key", async () => {
    const r = await render(STOP_FILE, "station", "koeln-hbf", "de-05315-11212-1-1");
    expect(r.status).toBe(410);
    expect(r.headers.get("location")).toBeNull();
    // kept by nobody, and no robots meta, as the 404 page
    expect(r.headers.get("cache-control")).toBe("no-store");
    const html = await r.text();
    const code = first(html, ".notfound__code");
    expect(code === null ? null : text(code)).toBe("410");
    expect(html).not.toContain("/stop/");
    expect(html).not.toContain('name="robots"');
  });
  it("a three-part key naming no stop of the walk is the 404 page", async () => {
    await expect(render(STOP_FILE, "station", "koeln-hbf", "de-05315-99999")).rejects.toThrow(/route \/404\b/);
  });
});

describe("what the API says is closed for good (its 410): 410 with the 404 page's words, no robots meta, no link to the page", () => {
  for (const [name, file, kind, stop] of [
    ["a charging site", CHARGING_FILE, "charging", undefined],
    ["a station", STATION_FILE, "station", undefined],
    ["a stop page of it", STOP_FILE, "station", "de-05315-11212"],
  ] as const) {
    it(name, async () => {
      const r = await render(file, kind, CLOSED, stop);
      expect(r.status).toBe(410);
      expect(r.headers.get("location")).toBeNull();
      expect(r.headers.get("cache-control")).toBe("no-store");
      const html = await r.text();
      const code = first(html, ".notfound__code");
      expect(code === null ? null : text(code)).toBe("410");
      expect(html).not.toContain('name="robots"');
      expect(html).not.toContain(CLOSED);
    });
  }
  it("a station the API's 404 answers (unknown, or closed for a short time) is the 404 page, its stop page too", async () => {
    await expect(render(STATION_FILE, "station", UNKNOWN)).rejects.toThrow(/route \/404\b/);
    await expect(render(STOP_FILE, "station", UNKNOWN, "de-05315-11212")).rejects.toThrow(/route \/404\b/);
  });
});
