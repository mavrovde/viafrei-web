/**
 * Every kind of page of the site, rendered whole (head and body) through Astro's container over the API's stand-in:
 * loopback, no database, no provider. For tests that ask one thing of all of them (viafrei-web#358).
 */
import { fileURLToPath } from "node:url";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { createServer } from "vite";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { listMotorways } from "../e2e/api-world-motorway.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import type { Lang, PageId } from "../src/site/pages.js";
import type { pageRewriter as PageRewriter } from "../src/lib/html-stream.js";
import { exitSlug } from "../src/site/slug.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/**
 * A page of one file: its address without the language, its route's parameters, and a query of the page's own.
 * `away`: a query that is none of the page's own is no page there: it leads for good to the clean address.
 */
export type Case = { readonly file: string; readonly path: string; readonly params?: Readonly<Record<string, string>>; readonly own?: string; readonly legal?: true; readonly away?: true };
const IN_LANG = "[lang]/";
function exitSlugs(): readonly string[] {
  const [road] = listMotorways(new URLSearchParams({ road: "A7", with_exits: "true" })) as readonly { readonly exits?: readonly { readonly number: string | null; readonly name: string }[] }[];
  return (road?.exits ?? []).map((e) => exitSlug({ no: e.number, name: e.name }));
}
const STATION = { slug: "koeln-hbf" };
/** An exit of the stand-in's A7 alone: the first is an interchange, whose one address is the A1's (`main-urls.test.ts`). */
const EXIT = exitSlugs()[1] ?? "";
export const CASES: readonly Case[] = [
  { file: `${IN_LANG}index.astro`, path: "", own: "at=koeln&topics=fuel" },
  { file: `${IN_LANG}connect.astro`, path: "/connect" },
  { file: `${IN_LANG}developers.astro`, path: "/developers" },
  { file: `${IN_LANG}business.astro`, path: "/business" },
  { file: `${IN_LANG}examples.astro`, path: "/examples" },
  { file: `${IN_LANG}about.astro`, path: "/about" },
  { file: `${IN_LANG}news.astro`, path: "/news", own: "page=2" },
  { file: `${IN_LANG}search.astro`, path: "/search", own: "q=koeln" },
  { file: `${IN_LANG}fuel.astro`, path: "/fuel", own: "fuel=e10" },
  { file: `${IN_LANG}states.astro`, path: "/states" },
  { file: `${IN_LANG}station.astro`, path: "/station", own: "q=koeln" },
  { file: `${IN_LANG}road.astro`, path: "/road", own: "q=b51" },
  { file: `${IN_LANG}autobahn.astro`, path: "/autobahn", own: "q=7" },
  { file: `${IN_LANG}place/[slug].astro`, path: "/place/koeln", params: { slug: "koeln" }, own: "parking=2&topics=fuel&ev_kw=150" },
  { file: `${IN_LANG}place/[slug]/fuel.astro`, path: "/place/koeln/fuel", params: { slug: "koeln" } },
  { file: `${IN_LANG}place/[slug]/charging.astro`, path: "/place/berlin/charging", params: { slug: "berlin" } },
  { file: `${IN_LANG}charging.astro`, path: "/charging" },
  { file: `${IN_LANG}state/[slug].astro`, path: "/state/nordrhein-westfalen", params: { slug: "nordrhein-westfalen" } },
  { file: `${IN_LANG}station/[slug].astro`, path: "/station/koeln-hbf", params: STATION, own: "platform=4" },
  { file: `${IN_LANG}station/[slug]/stop/[stop].astro`, path: "/station/koeln-hbf/stop/de-05315-12001", params: { ...STATION, stop: "de-05315-12001" } },
  { file: `${IN_LANG}road/[...rest].astro`, path: "/road/b51", params: { rest: "b51" } },
  { file: `${IN_LANG}autobahn/[road]/[...rest].astro`, path: "/autobahn/a7", params: { road: "a7" }, own: "find=kreuz", away: true },
  { file: `${IN_LANG}autobahn/[road]/[...rest].astro`, path: `/autobahn/a7/${EXIT}`, params: { road: "a7", rest: EXIT }, own: "layers=events" },
  { file: `${IN_LANG}charging/[slug].astro`, path: "/charging/tanke-koeln-ludwigstr-6-qwertzuiop", params: { slug: "tanke-koeln-ludwigstr-6-qwertzuiop" } },
  { file: `${IN_LANG}fuel/[slug].astro`, path: "/fuel/aral-fulda-hauptstrasse-wcmsxofnfs", params: { slug: "aral-fulda-hauptstrasse-wcmsxofnfs" } },
  // the German legal texts stand at the root, their translations under the language
  ...["datenschutz", "impressum", "terms"].map((p) => ({ file: `${IN_LANG}${p}.astro`, path: `/${p}`, legal: true as const })),
];
/** Pages without a language before them: the front door in the browser's language, and the German legal texts. */
export const ROOT_CASES = [
  { file: "index.astro", path: "/", canonical: "/de" },
  ...["datenschutz", "impressum", "terms"].map((p) => ({ file: `${p}.astro`, path: `/${p}`, canonical: `/${p}` })),
];
/** Answers that are no page: they carry a 404. */
export const NO_PAGE = ["404.astro", `${IN_LANG}404.astro`];

/**
 * Every wait of a page and every deadline of a read as long as the settings allow together: a page here is what its reads
 * answered, never what a busy machine had not read yet. What a late read does is tested where it is made late.
 */
const PATIENT = {
  ...Object.fromEntries(["API_MAX_TIMEOUT", "READ_TIMEOUT_CEILING", "TILE_TIMEOUT", "PLACE_TIMEOUT", "PAGE_BUDGET", "CRAWLER_PAGE_BUDGET", "PLACE_PAGE_BUDGET"].map((k) => [`WEB_${k}_MS`, "18000"])),
  WEB_PLACE_PAGE_CARDS_MS: "12000",
  WEB_PLACE_LATE_RELOAD_MS: "6000",
  WEB_PLACE_SPEED_TOWN_WAIT_MS: "4000",
  WEB_PLACE_ASKS_SSR_MS: "4000",
  WEB_LIVE_MAP_READ_MS: "6000",
  WEB_ROAD_FACTS_READ_MS: "6000",
  WEB_PANEL_DEADLINE_MS: "5000",
  WEB_LONG_LIST_MS: "10000",
  WEB_SEARCH_PAGE_TIMEOUT_MS: "15000",
  WEB_SEARCH_RESULTS_DEADLINE_MS: "12000",
};
const ENV = { ...PATIENT, IMPRESSUM_NAME: "Page Probe", IMPRESSUM_STREET: "Probeweg 7", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "probe@example.invalid", WEB_MCP_URL: "http://127.0.0.1:9/mcp" };
type Component = Parameters<AstroContainer["renderToResponse"]>[0];

export type SitePages = {
  /** The answer of the page file `file` at `address` (a path, with its query). */
  readonly answer: (file: string, address: string, params: Readonly<Record<string, string>>, lang: string, o?: { /** before it leaves: the blocks' own credits still in them */ readonly asRendered?: boolean }) => Promise<Response>;
  /** The list of `i18n/original.ts` as these pages read it: a test may plant a page without a translation. */
  readonly textIn: () => Promise<Partial<Record<PageId, readonly Lang[]>>>;
  /**
   * `run` over another API, asked anew: the reads whose address (path and query) `fail` matches are answered with a 500,
   * and so is the `card` of the one bundled read of a place's cards (or with `status`).
   * `old`: every answer calls the data of every source it credits old, of one time.
   * `bare`: a motorway without a junction, as the API answers the A320 and the A640; the stand-in's short A59 under its number.
   */
  readonly changed: <T>(o: { readonly bare?: string; readonly fail?: RegExp; readonly card?: string; readonly status?: number; readonly old?: string }, run: () => Promise<T>) => Promise<T>;
  /** A module of the site as these pages read it. */
  readonly module: <T>(path: string) => Promise<T>;
  readonly close: () => Promise<void>;
};

/** `body` with every source of every answer in it (the bundled reads hold several) called old since `at`. */
function aged(body: unknown, at: string): unknown {
  if (Array.isArray(body)) return body.map((x) => aged(x, at));
  if (typeof body !== "object" || body === null) return body;
  const out = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, aged(v, at)]));
  const credits = out["attribution"];
  if (!Array.isArray(credits) || !("generatedAt" in out)) return out;
  return { ...out, freshness: (credits as readonly { readonly family: string }[]).map(({ family }) => ({ family, dataAsOf: at, lastCheckedAt: at, ageS: 9999, staleAfterS: 900, stale: true })) };
}

export async function startSitePages(): Promise<SitePages> {
  const api = await startApiStandIn();
  const saved = new Map<string, string | undefined>();
  for (const [k, v] of Object.entries({ ...ENV, VIAFREI_API_URL: api.url })) {
    saved.set(k, process.env[k]);
    process.env[k] = v;
  }
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  const vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  const container = await AstroContainer.create();
  const svelte = (await vite.ssrLoadModule("@astrojs/svelte/server.js")) as { default: Parameters<AstroContainer["addServerRenderer"]>[0] extends { renderer: infer R } ? R : never };
  container.addServerRenderer({ name: "@astrojs/svelte", renderer: svelte.default });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
  return {
    answer: async (file, address, params, lang, o = {}) => {
      const mod = (await vite.ssrLoadModule(`/src/pages/${file}`)) as { default: Component };
      const r = await container.renderToResponse(mod.default, {
        params: { ...params },
        request: new Request(`${SITE_ORIGIN}${address}`, { headers: { "accept-language": lang, "user-agent": "Mozilla/5.0" } }),
        locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" } as unknown as App.Locals,
      });
      if (o.asRendered === true || r.status !== 200 || r.headers.get("content-type")?.includes("html") !== true) return r;
      // as the page leaves: one connect note, one list of credits
      const { pageRewriter } = (await vite.ssrLoadModule("/src/lib/html-stream.ts")) as { pageRewriter: typeof PageRewriter };
      const out = pageRewriter({ before: (x) => x, after: (x) => x });
      return new Response(out.push(await r.text()) + out.end(), { status: r.status, headers: r.headers });
    },
    textIn: async () => ((await vite.ssrLoadModule("/src/i18n/original.ts")) as { TEXT_IN: Partial<Record<PageId, readonly Lang[]>> }).TEXT_IN,
    changed: async ({ bare, fail, card, status = 500, old }, run) => {
      const [other, was, ask] = [await startApiStandIn(), process.env["VIAFREI_API_URL"], globalThis.fetch];
      process.env["VIAFREI_API_URL"] = other.url;
      globalThis.fetch = async (input, init) => {
        const { pathname, search } = new URL(input instanceof Request ? input.url : input);
        if (fail?.test(pathname + search) === true) return new Response("{}", { status: 500 });
        if (bare !== undefined && (pathname + search).includes(bare)) {
          const r = await ask((input instanceof Request ? input.url : String(input)).replaceAll(bare, "A59"), init);
          const body = JSON.parse((await r.text()).replaceAll('"A59"', JSON.stringify(bare))) as { readonly data: unknown };
          const data = pathname === "/v1/motorways" ? (body.data as Readonly<Record<string, unknown>>[]).map(({ exits: _, ...row }) => ({ ...row, states: [], junctions: 0, ends: null })) : body.data;
          return Response.json({ ...body, data }, { status: r.status, headers: { "cache-control": r.headers.get("cache-control") ?? "no-store" } });
        }
        const answer = await ask(input, init);
        if (old !== undefined && answer.ok && answer.headers.get("content-type")?.includes("json") === true)
          return Response.json(aged(await answer.json(), old), { status: answer.status, headers: { "cache-control": answer.headers.get("cache-control") ?? "no-store" } });
        if (card === undefined || pathname !== "/v1/place-cards" || !answer.ok) return answer;
        const body = (await answer.json()) as { readonly data: Readonly<Record<string, unknown>> };
        return Response.json({ ...body, data: { ...body.data, [card]: { status, answer: { type: "about:blank", title: "failed", status } } } }, { headers: { "cache-control": answer.headers.get("cache-control") ?? "no-store" } });
      };
      try {
        return await run();
      } finally {
        globalThis.fetch = ask;
        process.env["VIAFREI_API_URL"] = was;
        await other.close();
      }
    },
    module: async <T>(path: string) => (await vite.ssrLoadModule(path)) as T,
    close: async () => {
      await vite.close();
      await api.close();
      for (const [k, v] of saved) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    },
  };
}
