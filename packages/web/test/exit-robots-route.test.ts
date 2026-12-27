/**
 * An exit page's three verdicts on the rendered route, for a crawler and for a person: listed, not listed, and unknown
 * (no exit list was ever read by this process: a fresh replica while the API is slow). Unknown was answered `noindex`,
 * which takes a good page out of an index; a crawler now gets the 503 with `Retry-After` the site gives it for any page
 * it could not read, and a person the page with no robots mark. The exit sitemap stands on the same list in each state.
 * SYNTHETIC: the recorded road with one junction of the A3 (as `verified-exit-read.test.ts`), an interchange
 * with the A8 in one case. Loopback only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { all } from "@viafrei/design/testing";
import { startApiMockServer, type ApiMockServer } from "./api-mock-server.js";
import { RELEASE_A, snapshotOf, type MockReply } from "./api-mock.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILE = "/src/pages/[lang]/autobahn/[road]/[...rest].astro";
const EXIT = "exit-115-passau-nord";
const PATH = `/de/autobahn/a3/${EXIT}`;
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36";
const CRAWLER = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

type Junction = Readonly<Record<string, unknown>>;
const PASSAU: Junction = { id: "58:1:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 };
const motorways = (roads: Readonly<Record<string, readonly Junction[]>>) => (): MockReply => {
  const s = snapshotOf<{ data: Record<string, unknown>[] }>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  return { status: 200, body: { ...s, data: Object.entries(roads).map(([road, exits]) => ({ ...s.data[0], road, name: road, exits })) } };
};
const away = (): MockReply => ({ status: 503, body: { type: "about:blank", status: 503, title: "Service Unavailable", code: "unavailable" } });

/** The register with every junction, which the exit list is read from. */
let register: () => MockReply = away;
let api: ApiMockServer | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
let saved: string | undefined;

beforeAll(async () => {
  saved = process.env["VIAFREI_API_URL"];
  api = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: { listMotorways: (u) => (u.searchParams.get("with_exits") === "true" ? register() : motorways({ A3: [PASSAU], A8: [PASSAU] })()) } });
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  const svelte = (await vite.ssrLoadModule("@astrojs/svelte/server.js")) as { default: Parameters<AstroContainer["addServerRenderer"]>[0] extends { renderer: infer R } ? R : never };
  container.addServerRenderer({ name: "@astrojs/svelte", renderer: svelte.default });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
  await vite.ssrLoadModule(FILE);
}, 180_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

/** A fresh process: no exit list held, nothing cached (the route's own module instances). */
beforeEach(async () => {
  const list = (await vite!.ssrLoadModule("/src/lib/exit-list.ts")) as unknown as { readonly clearHeldExits: () => void };
  list.clearHeldExits();
  const m = (await vite!.ssrLoadModule("/src/lib/sitemap-api.ts")) as unknown as { readonly clearSitemapApiCache: () => void };
  m.clearSitemapApiCache();
  const h = (await vite!.ssrLoadModule("/src/lib/sitemap-held.ts")) as unknown as { readonly clearHeldSitemaps: () => void };
  h.clearHeldSitemaps();
});

const get = async (ua: string, query = "", road = "a3"): Promise<{ readonly status: number; readonly retryAfter: string | null; readonly robots: readonly string[]; readonly html: string }> => {
  const mod = (await vite!.ssrLoadModule(FILE)) as { default: Parameters<AstroContainer["renderToResponse"]>[0] };
  const locals: App.Locals = { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" };
  const r = await container.renderToResponse(mod.default, {
    params: { lang: "de", road, rest: EXIT },
    request: new Request(`https://viafrei.de/de/autobahn/${road}/${EXIT}${query}`, { headers: { "accept-language": "de", "user-agent": ua } }),
    locals,
  });
  const html = await r.text();
  return { status: r.status, retryAfter: r.headers.get("retry-after"), robots: all(html, 'meta[name="robots"]').map((e) => String(e.attrs["content"])), html };
};
const exitsFile = async (): Promise<Response> => {
  const m = (await vite!.ssrLoadModule("/src/lib/sitemap-files.ts")) as unknown as { readonly sitemapFile: (kind: "exits", lang: "de", apiUrl: string) => Promise<Response> };
  return m.sitemapFile("exits", "de", api!.url);
};
const noindex = (robots: readonly string[]): boolean => robots.some((r) => /noindex/u.test(r));

describe("an exit page's robots in the three states of the exit list", () => {
  it("listed: the page, no noindex, for a crawler and a person; the exit file lists it", async () => {
    register = motorways({ A3: [PASSAU] });
    for (const ua of [CRAWLER, BROWSER]) {
      const p = await get(ua);
      expect([p.status, noindex(p.robots)], ua).toEqual([200, false]);
      expect(p.html, ua).toContain("Passau-Nord");
    }
    expect(await (await exitsFile()).text()).toContain(`${PATH}<`);
  }, 60_000);

  it("not listed: the page, noindex, for both; the exit file does not list it", async () => {
    register = motorways({ A3: [{ ...PASSAU, id: "58:1:118", number: "118", name: "AS Pocking" }] });
    for (const ua of [CRAWLER, BROWSER]) {
      const p = await get(ua);
      expect([p.status, noindex(p.robots)], ua).toEqual([200, true]);
    }
    const file = await exitsFile();
    expect(file.status).toBe(200);
    expect(await file.text()).not.toContain(`${PATH}<`);
  }, 60_000);

  it("the second page of an interchange names the first as its canonical and carries no noindex; the exit file lists the first alone", async () => {
    const crossing = { ...PASSAU, kind: "interchange" };
    register = motorways({ A3: [crossing], A8: [{ ...crossing, id: "58:1:900" }] });
    const canonicals = (html: string): readonly string[] => all(html, 'link[rel="canonical"]').map((e) => String(e.attrs["href"]));
    for (const road of ["a3", "a8"]) {
      const p = await get(CRAWLER, "", road);
      expect([p.status, noindex(p.robots), canonicals(p.html)], road).toEqual([200, false, [`https://viafrei.de${PATH}`]]);
    }
    // an address with a query is a variant of either and stays out
    expect(noindex((await get(CRAWLER, "?r=5", "a8")).robots)).toBe(true);
    const file = await (await exitsFile()).text();
    expect(all(file, "loc")).toHaveLength(1);
    expect(file).toContain(`${PATH}<`);
  }, 60_000);

  it("unknown: a crawler the 503 with Retry-After, a person the page with no noindex; the exit file is a 503 too", async () => {
    register = away;
    const crawler = await get(CRAWLER);
    expect([crawler.status, crawler.retryAfter !== null, crawler.html]).toEqual([503, true, ""]);
    const person = await get(BROWSER);
    expect([person.status, noindex(person.robots)]).toEqual([200, false]);
    expect(person.html).toContain("Passau-Nord");
    expect((await exitsFile()).status).toBe(503);
    // an address with a query is noindex whatever the list says: it waits for no verdict
    const variant = await get(CRAWLER, "?r=5");
    expect([variant.status, noindex(variant.robots)]).toEqual([200, true]);
  }, 60_000);
});
