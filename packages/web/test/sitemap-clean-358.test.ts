/**
 * Every address in every sitemap file is a clean page address (viafrei-web#358): no query, no fragment, no old marker,
 * once a file, in the file's own language, and no file goes over the protocol's limits. Each file robots.txt and the
 * indexes name is read through its own route over the API's stand-in (`sitemap-files.ts`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { stationStopPath } from "../src/features/station/stops.js";
import { energyPath } from "../src/site/energy.js";
import { SINGLE_SITE, sitemapFiles } from "./sitemap-files.js";

let api: Awaited<ReturnType<typeof startApiStandIn>> | undefined;
const saved = process.env["VIAFREI_API_URL"];
beforeAll(async () => {
  api = await startApiStandIn();
  process.env["VIAFREI_API_URL"] = api.url;
});
afterAll(async () => {
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

/** The protocol's limits of one file. */
const MOST_ADDRESSES = 50_000;
const MOST_BYTES = 50 * 1024 * 1024;

describe("every sitemap file", () => {
  it("names clean page addresses alone, each once, under the limits", async () => {
    const files = await sitemapFiles();
    for (const { path, xml, names, index } of files) {
      expect(names.length, path).toBeGreaterThan(0);
      expect(names.length, path).toBeLessThanOrEqual(MOST_ADDRESSES);
      expect(Buffer.byteLength(xml), path).toBeLessThanOrEqual(MOST_BYTES);
      expect(names.filter((u) => u !== `${SITE_ORIGIN}${new URL(u).pathname}`), path).toEqual([]);
      expect(new Set(names).size, path).toBe(names.length);
      const lang = /-([a-z]{2})\.xml$/u.exec(path)?.[1];
      if (lang !== undefined && !index) expect(names.filter((u) => !u.startsWith(`${SITE_ORIGIN}/${lang}/`)), path).toEqual([]);
    }
  }, 60_000);

  it("robots.txt, the site's index and the routes name the same files: the page map's and, in every language, the strong kinds'", async () => {
    const files = await sitemapFiles();
    const kinds = ["places", "motorways", "exits", "stations", "roads", "states", "fuel", "town-fuel", "town-charging"];
    const lists = ["/sitemap.xml", ...LIVE_LANGS.flatMap((l) => kinds.map((k) => `/sitemap-${k}-${l}.xml`))].sort();
    expect(files.filter((f) => !f.declared)).toEqual([]);
    expect(files.filter((f) => !f.index).map((f) => f.path).sort()).toEqual(lists);
    expect(files.find((f) => f.path === "/sitemap-index.xml")?.names.map((u) => new URL(u).pathname).sort()).toEqual(lists);
  }, 60_000);

  it("no page of a single charging site or stop stands in any file", async () => {
    // the addresses the site gives them, so the pattern is theirs
    expect([energyPath("charging", "de", "x"), stationStopPath("en", "koeln-hbf", "de-05315-12001")].filter((p) => !SINGLE_SITE.test(p))).toEqual([]);
    expect((await sitemapFiles()).flatMap((f) => f.names).filter((u) => SINGLE_SITE.test(new URL(u).pathname))).toEqual([]);
  }, 60_000);

  it("a list is the same pages in every language", async () => {
    const files = await sitemapFiles();
    const german = files.filter((f) => !f.index && /-de\.xml$/u.test(f.path));
    // places, motorways, exits, stations, roads, Länder, filling stations, fuel and charging in a town
    expect(german).toHaveLength(9);
    for (const f of german) {
      for (const l of LIVE_LANGS) {
        const other = files.find((x) => x.path === f.path.replace(/-de(?=\.)/u, `-${l}`));
        expect(other?.names, `${f.path} in ${l}`).toEqual(f.names.map((u) => u.replace(`${SITE_ORIGIN}/de/`, `${SITE_ORIGIN}/${l}/`)));
      }
    }
  }, 60_000);
});
