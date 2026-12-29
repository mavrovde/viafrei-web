/**
 * Every address in every sitemap file is a clean page address (viafrei-web#358): no query, no fragment, no old marker,
 * once a file, in the file's own language, and no file goes over the protocol's limits. Each file robots.txt and the
 * indexes name is read through its own route over the API's stand-in (`sitemap-files.ts`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { sitemapFiles } from "./sitemap-files.js";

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
      const lang = /-([a-z]{2})(?:-\d+)?\.xml$/u.exec(path)?.[1];
      if (lang !== undefined && !index) expect(names.filter((u) => !u.startsWith(`${SITE_ORIGIN}/${lang}/`)), path).toEqual([]);
    }
    // more files than robots.txt names: the parts, through their indexes
    expect(files.some((f) => !f.declared)).toBe(true);
  }, 60_000);

  it("a list is the same pages in every language", async () => {
    const files = await sitemapFiles();
    const german = files.filter((f) => !f.index && /-de(?:-\d+)?\.xml$/u.test(f.path));
    // places, motorways, exits, stations, roads, Länder, and a part of charging, fuel and stops
    expect(german).toHaveLength(9);
    for (const f of german) {
      for (const l of LIVE_LANGS) {
        const other = files.find((x) => x.path === f.path.replace(/-de(?=[-.])/u, `-${l}`));
        expect(other?.names, `${f.path} in ${l}`).toEqual(f.names.map((u) => u.replace(`${SITE_ORIGIN}/de/`, `${SITE_ORIGIN}/${l}/`)));
      }
    }
  }, 60_000);
});
