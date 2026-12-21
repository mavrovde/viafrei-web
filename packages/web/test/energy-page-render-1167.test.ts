/**
 * On the RENDERED page, in every live language, through Astro's container. #1167 S2 (data-steward ruling 2026-11-04)
 * kept every graph off a fuel station's page; the OWNER RULING OF 2026-12-21 (recorded in src/site/structured-data.ts's header) supersedes it here: the station
 * as a `GasStation` — name, postal address and point on its own page — and NO price, NO `offers`. A charging site's
 * page keeps its graph (a `Place`); the fuel board's page keeps none (`NO_JSON_LD`).
 *
 * The pages read the API mock (`api-mock-server.ts`: loopback, no database, no network) — the contract's examples.
 */
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { startApiMockServer } from "./api-mock-server.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { appReference } from "./app-reference.js";
const { chargingPageKeyedSlug, fuelPageKeyedSlug } = await appReference(import.meta.url, "ingest:index.js");

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FUEL_FILE = "/src/pages/[lang]/fuel/[slug].astro";
const CHARGING_FILE = "/src/pages/[lang]/charging/[slug].astro";

const FUEL_SLUG = fuelPageKeyedSlug({ id: "f-1167", brand: "Zapfwerk", name: "Zapfwerk Tankstelle", city: "Fulda", street: "Tankgasse" });
const CHARGING_SLUG = chargingPageKeyedSlug({ sourceFeed: "afir_chargecloud_stat", siteId: "S-1167", operator: "Stromwerk", name: "Ladepark", city: "Fulda", street: "Ladeweg" });

let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = await startApiMockServer();
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  await vite.ssrLoadModule(FUEL_FILE);
  await vite.ssrLoadModule(CHARGING_FILE);
}, 30_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

const render = async (file: string, params: Record<string, string>, url: string, lang: Lang): Promise<string> => {
  const mod = (await vite!.ssrLoadModule(file)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  return container.renderToString(mod.default, {
    params,
    request: new Request(url, { headers: { "accept-language": lang, "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
};

describe("owner 2026-12-21 (superseding #1167 S2 here): a fuel station's page carries its GasStation, no price; a charging site's keeps its graph", () => {
  for (const lang of LIVE_LANGS) {
    it(lang, async () => {
      const fuel = await render(FUEL_FILE, { lang, slug: FUEL_SLUG }, `${SITE_ORIGIN}/${lang}/fuel/${FUEL_SLUG}`, lang);
      expect(fuel, `${lang} fuel rendered`).toContain("energypage--fuel");
      const graphs = [...fuel.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gsu)].map((m) => JSON.parse(m[1] ?? "") as { "@graph": Record<string, unknown>[] });
      expect(graphs, `${lang} fuel: one graph`).toHaveLength(1);
      const station = graphs[0]?.["@graph"].find((x) => x["@type"] === "GasStation");
      expect(station, `${lang} fuel: a GasStation`).toBeDefined();
      expect(station?.["name"], `${lang} fuel: the mock station's name`).toBe("Beispiel-Tankstelle 1");
      expect(station?.["address"], `${lang} fuel`).toMatchObject({ "@type": "PostalAddress", addressCountry: "DE" });
      // the point is the mock station's own (getFuelStation: 51.111, 7.111), carried to five places
      expect(station?.["geo"], `${lang} fuel: the mock station's point`).toEqual({ "@type": "GeoCoordinates", latitude: 51.111, longitude: 7.111 });
      // name, address and point only: no price, no offer, no fuel kind, no hours anywhere in the graph
      expect(Object.keys(station ?? {}).sort(), `${lang} fuel`).toEqual(["@id", "@type", "address", "geo", "name"]);
      for (const k of Object.keys(station ?? {})) expect(["@id", "@type", "address", "name", "geo"], `${lang} fuel: ${k}`).toContain(k);
      expect(JSON.stringify(station), `${lang} fuel`).not.toMatch(/offers|price|openingHours|e5|e10|diesel/iu);
      // the page's own copy may say "fuel prices"; no node of the graph states one
      expect(JSON.stringify(graphs), `${lang} fuel`).not.toMatch(/"offers"|"price"|"priceSpecification"|"@type":"(?:Offer|PriceSpecification)"|\d+[.,]\d{2,3}\s?€/u);
      const charging = await render(CHARGING_FILE, { lang, slug: CHARGING_SLUG }, `${SITE_ORIGIN}/${lang}/charging/${CHARGING_SLUG}`, lang);
      expect(charging, `${lang} charging rendered`).toContain("energypage--charging");
      expect(charging, `${lang} charging`).toContain("application/ld+json");
      expect(charging, `${lang} charging`).toContain('"@type":"Place"');
    });
  }
});

// #1187 (owner 2026-11-04: "switch between … fuel stations, the header loses my position"): a fuel STATION's page shares
// the board's page id but is not the board — its header carries the location island like every other page, so the
// visitor's remembered place stays on the pill. #1198 (owner 2026-11-06, "add the place script"): so does the board,
// which ran no script from v1.8.18 — still no analytics and no consent island there (`scripts/budget.ts`).
describe("#1187, #1198: a fuel station's page and the fuel board carry the header's island", () => {
  const ISLAND = '"server":{"source":"none","at":null,"label":null}';
  it("the fuel station's and the charging site's pages, in every language", async () => {
    for (const lang of LIVE_LANGS) {
      const fuel = await render(FUEL_FILE, { lang, slug: FUEL_SLUG }, `${SITE_ORIGIN}/${lang}/fuel/${FUEL_SLUG}`, lang);
      expect(fuel, `${lang} fuel`).toContain(ISLAND);
      const charging = await render(CHARGING_FILE, { lang, slug: CHARGING_SLUG }, `${SITE_ORIGIN}/${lang}/charging/${CHARGING_SLUG}`, lang);
      expect(charging, `${lang} charging`).toContain(ISLAND);
    }
  });
  it("the fuel board: the header's island, and no analytics (the nonce is the middleware's: e2e/place-pill-1198)", async () => {
    for (const lang of LIVE_LANGS) {
      const board = await render("/src/pages/[lang]/fuel.astro", { lang }, `${SITE_ORIGIN}/${lang}/fuel`, lang);
      expect(board, lang).toContain('id="place-pill"');
      expect(board, lang).toContain(ISLAND);
      expect(board, lang).not.toMatch(/googletagmanager|clarity\.ms|gtag\(|<astro-island\b|<vf-consent\b|application\/ld\+json/);
    }
  });
});
