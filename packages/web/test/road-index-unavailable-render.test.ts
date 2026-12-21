/**
 * The road hub when the roads catalogue does NOT answer, rendered (its own file: the site cache holds a catalogue
 * answer) through Astro's container over the API mock (`api-mock-server.ts`: loopback, no database, no network): the
 * page refuses through `unavailableAnswer` — a crawler a bodiless 503 with `retry-after`, a person the degraded page —
 * and never an empty hub.
 */
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { startApiMockServer } from "./api-mock-server.js";
import { RELEASE_A } from "./api-mock.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { DEGRADED_HEADER } from "../src/lib/degraded.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILE = "/src/pages/[lang]/road.astro";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  // the catalogue read fails: the API answers 500 for the roads catalogue
  api = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: { listCatalogue: () => ({ status: 500, body: { error: { code: "internal", message: "down" } } }) } });
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  await vite.ssrLoadModule(FILE);
}, 30_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

const answer = async (userAgent: string): Promise<Response> => {
  const mod = (await vite!.ssrLoadModule(FILE)) as { default: Parameters<AstroContainer["renderToResponse"]>[0] };
  return container.renderToResponse(mod.default, {
    params: { lang: "de" },
    request: new Request(`${SITE_ORIGIN}/de/road`, { headers: { "accept-language": "de", "user-agent": userAgent } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
};

describe("the road hub, the roads catalogue not answering", () => {
  it("a crawler is answered 503 with retry-after, not an empty hub", async () => {
    const r = await answer(GOOGLEBOT);
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toMatch(/^\d+$/u);
    expect(r.headers.get(DEGRADED_HEADER)).toBe("1");
  });
  it("a person is given the degraded page, kept out of the index, linking no road", async () => {
    const r = await answer(BROWSER);
    expect(r.headers.get(DEGRADED_HEADER)).toBe("1");
    expect(r.headers.get("x-robots-tag")).toBe("noindex");
    expect(await r.text()).not.toMatch(/href="\/de\/road\/[^"]+"/u);
  });
});
