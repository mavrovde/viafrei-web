/**
 * An older address of a charging or fuel page (the ten-letter key published before the slugs were stored, or another
 * record of the site's place) that the API answers under another, current slug: the RENDERED route answers 410 Gone,
 * never a 301 and never a link to the current slug (owner: a page answers only at its current slug), so a crawler
 * drops it sooner than a 404. An unknown slug stays 404. Through Astro's container, on the API mock (loopback, no network).
 */
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { startApiMockServer } from "./api-mock-server.js";
import { exampleOf, problem, RELEASE_A, snapshotOf, type MockReply } from "./api-mock.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FUEL_FILE = "/src/pages/[lang]/fuel/[slug].astro";
const CHARGING_FILE = "/src/pages/[lang]/charging/[slug].astro";
const OLD = "stromwerk-fulda-ladeweg-abcdefghij";
const UNKNOWN = "nobody-nowhere-noweg";
const CURRENT = "stromwerk-fulda-ladeweg";

type Ex = { data: Record<string, unknown>; meta: Record<string, unknown> };
/** The recorded answer under the current slug, whatever slug was asked; an unknown slug is the API's 404. */
const under = (ex: Ex | undefined) => (url: URL): MockReply => {
  if (url.pathname.endsWith(`/${UNKNOWN}`)) return problem(404, "not-found");
  if (ex === undefined) throw new Error("no recorded example");
  const e = structuredClone(ex);
  e.data["slug"] = CURRENT;
  return { status: 200, body: e };
};

let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: { getChargingSite: under(snapshotOf<Ex>("getChargingSite")), getFuelStation: under(exampleOf<Ex>("getFuelStation")) } });
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
}, 30_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

const render = async (file: string, kind: string, slug: string): Promise<Response> => {
  const mod = (await vite!.ssrLoadModule(file)) as { default: Parameters<AstroContainer["renderToResponse"]>[0] };
  return container.renderToResponse(mod.default, {
    params: { lang: "de", slug },
    request: new Request(`${SITE_ORIGIN}/de/${kind}/${slug}`, { headers: { "accept-language": "de", "user-agent": "Mozilla/5.0" } }),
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
      expect(html).toContain('class="notfound__code" aria-hidden="true">410<');
      expect(html).not.toContain(CURRENT);
      expect(html).not.toContain(`energypage--${kind}`);
    });
    it(`${kind}: an unknown slug is the 404 page, not the gone page`, async () => {
      // the route rewrites to /404 (the 404 page); the container holds no /404 route, so the rewrite is what it reports
      await expect(render(file, kind, UNKNOWN)).rejects.toThrow(/route \/404\b/);
    });
  }
});
