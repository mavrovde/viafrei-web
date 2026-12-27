/**
 * Every address in every sitemap file is a clean page address (viafrei-web#358): no query, no fragment, no old marker,
 * once a file. Each file robots.txt and the indexes name is read through its own route over the API's stand-in.
 */
import type { APIContext, APIRoute } from "astro";
import { all, text } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { GET as parts } from "../src/pages/sitemap-charging-[file].xml.js";
import { GET as exits } from "../src/pages/sitemap-exits-[lang].xml.js";
import { GET as fuel } from "../src/pages/sitemap-fuel-[file].xml.js";
import { GET as index } from "../src/pages/sitemap-index.xml.js";
import { GET as motorways } from "../src/pages/sitemap-motorways-[lang].xml.js";
import { GET as places } from "../src/pages/sitemap-places-[lang].xml.js";
import { GET as placesIndex } from "../src/pages/sitemap-places.xml.js";
import { GET as roads } from "../src/pages/sitemap-roads-[lang].xml.js";
import { GET as states } from "../src/pages/sitemap-states-[lang].xml.js";
import { GET as stations } from "../src/pages/sitemap-stations-[lang].xml.js";
import { GET as stops } from "../src/pages/sitemap-stops-[file].xml.js";
import { GET as pages } from "../src/pages/sitemap.xml.js";
import { robotsTxt } from "../src/site/discovery.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";

const FIXED: Readonly<Record<string, APIRoute>> = { "/sitemap.xml": pages, "/sitemap-index.xml": index, "/sitemap-places.xml": placesIndex };
const KINDS: Readonly<Record<string, APIRoute>> = { charging: parts, fuel, stops, exits, motorways, places, roads, states, stations };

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

/** A sitemap file's XML through the route its name leads to. */
async function xmlOf(path: string): Promise<string> {
  const [, kind = "", rest = ""] = /^\/sitemap-([a-z]+)-([a-z]{2}(?:-\d+)?)\.xml$/u.exec(path) ?? [];
  const route = FIXED[path] ?? KINDS[kind];
  if (route === undefined) throw new Error(`no route for ${path}`);
  const r = (await route({ params: { lang: rest, file: rest }, url: new URL(`${SITE_ORIGIN}${path}`), request: new Request(`${SITE_ORIGIN}${path}`) } as unknown as APIContext)) as Response;
  expect(r.status, path).toBe(200);
  return r.text();
}
const locs = (xml: string): readonly string[] => all(xml, "loc").map((e) => text(e));

describe("every sitemap file", () => {
  it("names clean page addresses alone, each once", async () => {
    const files = [...robotsTxt().matchAll(/^Sitemap: (\S+)$/gmu)].map((m) => new URL(m[1] ?? "").pathname);
    const seen = new Set(files);
    let pagesRead = 0;
    // a file an index names is read too (the set grows while it is walked)
    for (const path of seen) {
      const xml = await xmlOf(path);
      const named = locs(xml);
      expect(named.length, path).toBeGreaterThan(0);
      expect(named.filter((u) => u !== `${SITE_ORIGIN}${new URL(u).pathname}`), path).toEqual([]);
      expect(new Set(named).size, path).toBe(named.length);
      const alternates = all(xml, "xhtml:link").map((e) => String(e.attrs["href"]));
      expect(alternates.filter((u) => /[?#]/u.test(u)), path).toEqual([]);
      if (all(xml, "sitemapindex").length > 0) for (const u of named) seen.add(new URL(u).pathname);
      else pagesRead += named.length;
    }
    // more files than robots.txt names: the parts, through their indexes
    expect(seen.size).toBeGreaterThan(files.length);
    expect(pagesRead).toBeGreaterThan(100);
  }, 60_000);
});
