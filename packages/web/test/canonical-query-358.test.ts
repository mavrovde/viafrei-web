/**
 * An address with a query is never a page of its own for a search engine (viafrei-web#358): whatever the query says, a
 * tracking word or a page's own filter, the page names ONE canonical, the clean address. Every page file of the site
 * is rendered in several languages over the API's stand-in (loopback, no database, no provider); a new page file
 * without a case here is named.
 */
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { all } from "@viafrei/design/testing";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { listMotorways } from "../e2e/api-world-motorway.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { exitSlug } from "../src/site/slug.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGES = fileURLToPath(new URL("../src/pages", import.meta.url));
const LANGS = ["de", "en", "uk", "el"] as const;
/** What a link from elsewhere, or an old one of ours, adds to an address. */
const FOREIGN = "utm_source=x&setlang=1";

/**
 * A page of one file: its address without the language, its route's parameters, and a query of the page's own.
 * `away`: a query that is none of the page's own is no page there: it leads for good to the clean address.
 */
type Case = { readonly file: string; readonly path: string; readonly params?: Readonly<Record<string, string>>; readonly own?: string; readonly langs?: readonly string[]; readonly away?: true };
const IN_LANG = "[lang]/";
function exitSlugs(): readonly string[] {
  const [road] = listMotorways(new URLSearchParams({ road: "A7", with_exits: "true" })) as readonly { readonly exits?: readonly { readonly number: string | null; readonly name: string }[] }[];
  return (road?.exits ?? []).map((e) => exitSlug({ no: e.number, name: e.name }));
}
const STATION = { slug: "koeln-hbf" };
/** An exit of the stand-in's A7. */
const EXIT = exitSlugs()[0] ?? "";
const CASES: readonly Case[] = [
  { file: `${IN_LANG}index.astro`, path: "", own: "at=koeln&topics=fuel" },
  { file: `${IN_LANG}connect.astro`, path: "/connect" },
  { file: `${IN_LANG}developers.astro`, path: "/developers" },
  { file: `${IN_LANG}business.astro`, path: "/business" },
  { file: `${IN_LANG}examples.astro`, path: "/examples" },
  { file: `${IN_LANG}news.astro`, path: "/news", own: "page=2" },
  { file: `${IN_LANG}search.astro`, path: "/search", own: "q=koeln" },
  { file: `${IN_LANG}fuel.astro`, path: "/fuel", own: "fuel=e10" },
  { file: `${IN_LANG}states.astro`, path: "/states" },
  { file: `${IN_LANG}station.astro`, path: "/station", own: "q=koeln" },
  { file: `${IN_LANG}road.astro`, path: "/road", own: "q=b51" },
  { file: `${IN_LANG}autobahn.astro`, path: "/autobahn", own: "q=7" },
  { file: `${IN_LANG}place/[slug].astro`, path: "/place/koeln", params: { slug: "koeln" }, own: "parking=2&topics=fuel&ev_kw=150" },
  { file: `${IN_LANG}state/[slug].astro`, path: "/state/nordrhein-westfalen", params: { slug: "nordrhein-westfalen" } },
  { file: `${IN_LANG}station/[slug].astro`, path: "/station/koeln-hbf", params: STATION, own: "platform=4" },
  { file: `${IN_LANG}station/[slug]/stop/[stop].astro`, path: "/station/koeln-hbf/stop/de-05315-12001", params: { ...STATION, stop: "de-05315-12001" } },
  { file: `${IN_LANG}road/[...rest].astro`, path: "/road/b51", params: { rest: "b51" } },
  { file: `${IN_LANG}autobahn/[road]/[...rest].astro`, path: "/autobahn/a7", params: { road: "a7" }, own: "find=kreuz", away: true },
  { file: `${IN_LANG}autobahn/[road]/[...rest].astro`, path: `/autobahn/a7/${EXIT}`, params: { road: "a7", rest: EXIT }, own: "layers=events" },
  { file: `${IN_LANG}charging/[slug].astro`, path: "/charging/tanke-koeln-ludwigstr-6-qwertzuiop", params: { slug: "tanke-koeln-ludwigstr-6-qwertzuiop" } },
  { file: `${IN_LANG}fuel/[slug].astro`, path: "/fuel/aral-fulda-hauptstrasse-wcmsxofnfs", params: { slug: "aral-fulda-hauptstrasse-wcmsxofnfs" } },
  // the German legal texts stand at the root, their translations under the language
  ...["datenschutz", "impressum", "terms"].map((p) => ({ file: `${IN_LANG}${p}.astro`, path: `/${p}`, langs: ["en", "uk", "el"] })),
];
/** Pages without a language before them: the front door in the browser's language, and the German legal texts. */
const ROOT_CASES = [
  { file: "index.astro", path: "/", canonical: "/de" },
  ...["datenschutz", "impressum", "terms"].map((p) => ({ file: `${p}.astro`, path: `/${p}`, canonical: `/${p}` })),
];
/** Answers that are no page: they carry a 404. */
const NO_PAGE = ["404.astro", `${IN_LANG}404.astro`];

const ENV = { IMPRESSUM_NAME: "Canonical Probe", IMPRESSUM_STREET: "Probeweg 7", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "canonical@example.invalid" };
const saved = new Map<string, string | undefined>();
let api: Awaited<ReturnType<typeof startApiStandIn>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;

beforeAll(async () => {
  api = await startApiStandIn();
  for (const [k, v] of Object.entries({ ...ENV, VIAFREI_API_URL: api.url })) {
    saved.set(k, process.env[k]);
    process.env[k] = v;
  }
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  const svelte = (await vite.ssrLoadModule("@astrojs/svelte/server.js")) as { default: Parameters<AstroContainer["addServerRenderer"]>[0] extends { renderer: infer R } ? R : never };
  container.addServerRenderer({ name: "@astrojs/svelte", renderer: svelte.default });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
}, 180_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  for (const [k, v] of saved) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

type Read = { readonly status: number; readonly canonicals: readonly unknown[]; readonly location: string | null };
/** What a search engine reads of an address: the answer's status, every canonical in it, and where it leads. */
async function read(file: string, address: string, params: Readonly<Record<string, string>>, lang: string): Promise<Read> {
  const mod = (await vite!.ssrLoadModule(`/src/pages/${file}`)) as { default: Parameters<AstroContainer["renderToResponse"]>[0] };
  const r = await container.renderToResponse(mod.default, {
    params: { ...params },
    request: new Request(`${SITE_ORIGIN}${address}`, { headers: { "accept-language": lang, "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" } as unknown as App.Locals,
  });
  return { status: r.status, canonicals: all(await r.text(), 'link[rel="canonical"]').map((e) => e.attrs["href"]), location: r.headers.get("location") };
}
const page = (canonical: string): Read => ({ status: 200, canonicals: [`${SITE_ORIGIN}${canonical}`], location: null });

describe("an address with a query", () => {
  it("is checked here for every page file of the site", () => {
    const files = readdirSync(PAGES, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".astro"));
    expect(files.sort()).toEqual([...new Set([...CASES.map((c) => c.file), ...ROOT_CASES.map((c) => c.file), ...NO_PAGE])].sort());
  });

  it.each(CASES.map((c) => [c.path === "" ? "the home page" : c.path, c] as const))("%s: one canonical, the clean address, in every language read", async (_, c) => {
    for (const lang of c.langs ?? LANGS) {
      const clean = `/${lang}${c.path}`;
      const at = (query: string): Promise<Read> => read(c.file, `${clean}?${query}`, { ...c.params, lang }, lang);
      expect(await at(FOREIGN), clean).toEqual(c.away === true ? { status: 301, canonicals: [], location: clean } : page(clean));
      if (c.own !== undefined) expect(await at(c.own), `${clean}?${c.own}`).toEqual(page(clean));
    }
  }, 120_000);

  it.each(ROOT_CASES.map((c) => [c.path, c] as const))("%s: one canonical, without the query", async (_, c) => {
    expect(await read(c.file, `${c.path}?${FOREIGN}`, {}, "de")).toEqual(page(c.canonical));
  }, 60_000);
});
