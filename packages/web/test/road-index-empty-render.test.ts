/**
 * The road hub with an EMPTY roads catalogue, rendered (its own file: the site cache holds a catalogue answer).
 * The road hub on the RENDERED page (GSC 2026-12-21), through Astro's container over the API mock (`api-mock-server.ts`:
 * loopback, no database, no network): `/<lang>/road` is indexable with its own title and trail and links only road
 * pages; `?land=` is `noindex, follow` with the bare hub canonical.
 */
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { startApiMockServer } from "./api-mock-server.js";
import { RELEASE_A } from "./api-mock.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { first } from "@viafrei/design/testing";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILE = "/src/pages/[lang]/road.astro";

// an empty roads catalogue (nothing in force, nothing ended this week)
const items: { slug: string; lastModified: string }[] = [];
let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: { listCatalogue: () => ({ status: 200, body: { data: { kind: "roads", total: items.length, items }, meta: { page: { hasMore: false, nextCursor: null } } } }) } });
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

const render = async (lang: "de" | "en", query: string): Promise<string> => {
  const mod = (await vite!.ssrLoadModule(FILE)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  return container.renderToString(mod.default, {
    params: { lang },
    request: new Request(`${SITE_ORIGIN}/${lang}/road${query}`, { headers: { "accept-language": lang, "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
};

describe("the road hub, an empty catalogue", () => {
  it("links no road and stays out of the index, its links followed", async () => {
    const html = await render("de", "");
    expect(first(html, "title")).not.toBeNull();
    expect(html).toMatch(/<meta name="robots" content="noindex, follow"/u);
    expect(html).not.toMatch(/href="\/de\/road\/[^"]+"/u);
  });
});
