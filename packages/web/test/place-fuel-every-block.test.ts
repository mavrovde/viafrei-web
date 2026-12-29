/**
 * The place block carries the fuel script on EVERY render, with or without cards of its own (prod 2026-12-19, an
 * Android tablet's Firefox): a home rendered with no place (no IP lookup — the browser's GPC or Do-Not-Track signal, no
 * GeoIP answer, "Ganz Deutschland") printed no `placeFuelScript()`; the location island then put the kept place's cards
 * in (POST /fragment/place, `vf:loaded`), and their fuel card kept its no-script sentence ("Чтобы загрузить цены,
 * включите в браузере скрипты.") with no price asked — nothing on the page was there to hear the event. The browser
 * half (`e2e/place-fuel-kept-place.e2e.ts`) runs the island in Chromium.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { all } from "@viafrei/design/testing";
import { freshAgesScript } from "../src/lib/motorway-filter.js";
import { placeFuelScript } from "../src/lib/place-fuel.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILE = "/src/components/PlaceBlock.astro";
let vite: ViteDevServer | undefined;
let container: AstroContainer;

beforeAll(async () => {
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
}, 30_000);

afterAll(async () => {
  await vite?.close();
});

const render = async (props: Record<string, unknown>): Promise<string> => {
  const mod = (await vite!.ssrLoadModule(FILE)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  return container.renderToString(mod.default, { props: { lang: "ru", path: "/ru", showTopicsFilter: false, ...props } });
};

describe("every place block carries the fuel script, the island's cards included", () => {
  // the home's renders with no place of the server's own: the island fills the slot later, from the kept place or a pick
  for (const source of ["none", "outside", "germany"] as const) {
    it(`a home rendered with no place (${source}) carries the script the island's cards need`, async () => {
      const html = await render({ source, place: null, deferred: null });
      expect(html).toContain('id="place-slot"');
      expect(all(html, ".pcard__fuelslot")).toHaveLength(0);
      expect(html).toContain(placeFuelScript());
    });
  }

  it("a block with cards still carries it once", async () => {
    const html = await render({ source: "ip", place: { html: '<section class="place" id="place-cards"></section>', at: "ags:05334002", label: "Alsdorf", point: false, slug: "alsdorf" }, deferred: null });
    expect(html.split(placeFuelScript()).length - 1).toBe(1);
  });

  it("and the page's clock once, for the times of the prices it asks for", async () => {
    expect((await render({ source: "none", place: null, deferred: null })).split(freshAgesScript("ru")).length - 1).toBe(1);
  });

  it("whatever prints a script that loads prices prints the clock before it", () => {
    const src = join(ROOT, "src");
    const loads = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".astro")).flatMap((f) => {
      const text = readFileSync(join(src, f), "utf8");
      const at = text.search(/set:html=\{(?:placeFuelScript|fuelStationScript|exampleFuelScript)\(\)\}/u);
      return at < 0 ? [] : [[f, text.slice(0, at).includes("<Ages lang={lang} />")]];
    });
    expect(loads.length).toBeGreaterThanOrEqual(5);
    expect(loads.filter(([, clock]) => clock !== true)).toEqual([]);
  });
});
