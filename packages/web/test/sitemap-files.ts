/**
 * Every sitemap file of the site, read as a crawler reads them: robots.txt names the files, an index names more, and each
 * is answered by its own route. For tests over all of them (viafrei-web#358); the API is the one `VIAFREI_API_URL` names.
 */
import type { APIContext, APIRoute } from "astro";
import { all, text } from "@viafrei/design/testing";
import { GET as exits } from "../src/pages/sitemap-exits-[lang].xml.js";
import { GET as fuel } from "../src/pages/sitemap-fuel-[lang].xml.js";
import { GET as index } from "../src/pages/sitemap-index.xml.js";
import { GET as motorways } from "../src/pages/sitemap-motorways-[lang].xml.js";
import { GET as places } from "../src/pages/sitemap-places-[lang].xml.js";
import { GET as placesIndex } from "../src/pages/sitemap-places.xml.js";
import { GET as roads } from "../src/pages/sitemap-roads-[lang].xml.js";
import { GET as states } from "../src/pages/sitemap-states-[lang].xml.js";
import { GET as stations } from "../src/pages/sitemap-stations-[lang].xml.js";
import { GET as townCharging } from "../src/pages/sitemap-town-charging-[lang].xml.js";
import { GET as townFuel } from "../src/pages/sitemap-town-fuel-[lang].xml.js";
import { GET as pages } from "../src/pages/sitemap.xml.js";
import { robotsTxt } from "../src/site/discovery.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";

const FIXED: Readonly<Record<string, APIRoute>> = { "/sitemap.xml": pages, "/sitemap-index.xml": index, "/sitemap-places.xml": placesIndex };
const KINDS: Readonly<Record<string, APIRoute>> = { exits, fuel, motorways, places, roads, states, stations, "town-charging": townCharging, "town-fuel": townFuel };

/** The path of a page of one charging site or stop: online and linked, in no sitemap. */
export const SINGLE_SITE = /^\/[a-z]{2}\/(?:charging\/|station\/[^/]+\/stop\/)/u;

/** A file: its path, whether robots.txt names it, whether it is an index, and the addresses it names. */
type SitemapFile = { readonly path: string; readonly declared: boolean; readonly index: boolean; readonly xml: string; readonly names: readonly string[] };

/** A sitemap file's XML through the route its name leads to; throws for a file that does not answer 200. */
async function xmlOf(path: string): Promise<string> {
  const [, kind = "", lang = ""] = /^\/sitemap-([a-z-]+)-([a-z]{2})\.xml$/u.exec(path) ?? [];
  const route = FIXED[path] ?? KINDS[kind];
  if (route === undefined) throw new Error(`no route for ${path}`);
  const r = (await route({ params: { lang }, url: new URL(`${SITE_ORIGIN}${path}`), request: new Request(`${SITE_ORIGIN}${path}`) } as unknown as APIContext)) as Response;
  if (r.status !== 200) throw new Error(`${path}: ${String(r.status)}`);
  return r.text();
}

/** All files, the ones robots.txt names first, then those only an index names. */
export async function sitemapFiles(): Promise<readonly SitemapFile[]> {
  const declared = [...robotsTxt().matchAll(/^Sitemap: (\S+)$/gmu)].map((m) => new URL(m[1] ?? "").pathname);
  const seen = new Set(declared);
  const files: SitemapFile[] = [];
  // the set grows while it is walked
  for (const path of seen) {
    const xml = await xmlOf(path);
    const file = { path, declared: declared.includes(path), index: all(xml, "sitemapindex").length > 0, xml, names: all(xml, "loc").map((e) => text(e)) };
    files.push(file);
    if (file.index) for (const u of file.names) seen.add(new URL(u).pathname);
  }
  return files;
}
