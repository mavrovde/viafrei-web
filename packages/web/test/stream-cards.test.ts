/**
 * The station, motorway and Land pages decide their status and write their head from their own reads alone, and their
 * shell (the head, the trail, the H1) leaves before their card reads answer; the cards follow in the same answer
 * (`resolveStationPageStreamed`, `resolveMotorwayPageStreamed`, `resolveStatePage`). The head's tags are the
 * ones the whole page writes for the same data. Rendered for real: Astro's Vite plugin over the API mock
 * (`api-mock-server.ts`: loopback, no network) behind a gate that holds every card read until the test opens it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer as createHttpServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { first, text, wellFormed } from "@viafrei/design/testing";
import { startApiMockServer } from "./api-mock-server.js";
import { RELEASE_A, snapshotOf } from "./api-mock.js";
import { statePageOf } from "./state-page-of.js";
import { createApiCache } from "../src/api/cache.js";
import { resolveStatePage } from "../src/features/state/resolve.js";
import { resolveStationPageFromApi, resolveStationPageStreamed } from "../src/features/station/resolve.js";
import { resolveMotorwayPageStreamed, resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { motorwayHeadOf } from "../src/lib/motorway-head.js";
import { stationHeadOf } from "../src/features/station/name.js";
import { stationMeta } from "../src/site/meta.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORIGIN = "https://viafrei.de";
/** A page's own reads, which the gate never holds: the Land's motorways, the station and its point, the road's conditions, junctions, crossings and map lines, its messages and weather warnings, an exit's ways, the list of the exits. */
const OWN = [/^\/v1\/states\/[^/]+\/road-conditions\?(?![^#]*kinds=)/u, /^\/v1\/stations\/[^/]+\/page/u, /^\/v1\/locations\/describe/u, /^\/v1\/motorways\?(?:road|with_exits)=/u, /^\/v1\/motorways\/[^/]+\/conditions/u, /^\/v1\/map\/layers\/motorways(?:\?|$)/u, /^\/v1\/motorways\/[^/]+\/(?:crossings|along|weather)(?:\?|$)/u, /^\/v1\/motorways\/[^/]+\/exits\//u, /^\/v1\/catalogue\//u, /^\/v1\/places\/[^/]+\/overview/u];
let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let gateServer: Server | undefined;
let gateUrl = "";
let open: () => void = () => undefined;
let gate: Promise<void> = Promise.resolve();
const held: string[] = [];
/** The station's board reads (departures, arrivals) answer 503 while set: the board falls back to its static frame. */
let boardFails = false;
let boardRefused = 0;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];
const savedTimeout = process.env["WEB_TILE_TIMEOUT_MS"];
const savedCeiling = process.env["WEB_READ_TIMEOUT_CEILING_MS"];

/** Shut the gate: every card read waits until `open()`. */
function shut(): void {
  gate = new Promise<void>((r) => (open = r));
}

beforeAll(async () => {
  // the road's junctions as the exit catalogue names them (`motorway-page-13.test.ts`'s), so the exit page has its junction
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  const exits = [{ id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 }, { id: "lcl:110", number: "110", name: "AK Deggendorf", kind: "interchange", state: "09", lat: 48.79, lon: 12.98 }];
  api = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: { listMotorways: () => ({ status: 200, body: { ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits }] } }) } });
  const upstream = new URL(api.url);
  // a pass-through to the mock that holds every read but the pages' own while the gate is shut
  gateServer = createHttpServer((req, res) => {
    const path = req.url ?? "/";
    if (boardFails && /^\/v1\/stations\/[^/]+\/departures/u.test(path)) {
      boardRefused++;
      res.writeHead(503, { "content-type": "application/json" });
      res.end("{}");
      return;
    }
    const own = OWN.some((re) => re.test(path));
    if (!own) held.push(path);
    void (own ? Promise.resolve() : gate).then(() => {
      const up = httpRequest({ host: upstream.hostname, port: upstream.port, path, method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      });
      // a read its caller gave up on while it was held: the answer has no one to go to
      up.on("error", () => res.destroy());
      res.on("error", () => up.destroy());
      req.pipe(up);
    });
  });
  await new Promise<void>((ok) => gateServer!.listen(0, "127.0.0.1", ok));
  gateUrl = `http://127.0.0.1:${String((gateServer.address() as AddressInfo).port)}`;
  process.env["VIAFREI_API_URL"] = gateUrl;
  // a held card read waits for the gate, never for the site's own deadline
  process.env["WEB_READ_TIMEOUT_CEILING_MS"] = "20000";
  process.env["WEB_TILE_TIMEOUT_MS"] = "20000";
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  // streamed, as the server answers: the shell leaves before the body's awaits
  container = await AstroContainer.create({ streaming: true });
  const svelte = (await vite.ssrLoadModule("@astrojs/svelte/server.js")) as { default: Parameters<AstroContainer["addServerRenderer"]>[0] extends { renderer: infer R } ? R : never };
  container.addServerRenderer({ name: "@astrojs/svelte", renderer: svelte.default });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
}, 60_000);

afterAll(async () => {
  open();
  await vite?.close();
  await new Promise<void>((ok) => (gateServer === undefined ? ok() : gateServer.close(() => ok())));
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
  if (savedTimeout === undefined) delete process.env["WEB_TILE_TIMEOUT_MS"];
  else process.env["WEB_TILE_TIMEOUT_MS"] = savedTimeout;
  if (savedCeiling === undefined) delete process.env["WEB_READ_TIMEOUT_CEILING_MS"];
  else process.env["WEB_READ_TIMEOUT_CEILING_MS"] = savedCeiling;
});

const within = <T,>(p: Promise<T>, ms: number): Promise<T | "late"> => Promise.race([p, new Promise<"late">((r) => setTimeout(() => r("late"), ms))]);

type Page = Parameters<AstroContainer["renderToResponse"]>[0];

/** The page's module, compiled and loaded: the first load of a page compiles its whole module graph (seconds under coverage). */
async function load(file: string): Promise<Page> {
  if (vite === undefined) throw new Error("vite did not start");
  return ((await vite.ssrLoadModule(file)) as { default: Page }).default;
}

function route(file: string, params: Record<string, string>, path: string): Promise<Response> {
  return render(pageOf(file), params, path);
}

/** One render of a loaded page: what a request to the server pays, so this alone is what a time bound measures. */
function render(page: Page, params: Record<string, string>, path: string, ua = "Mozilla/5.0"): Promise<Response> {
  return container.renderToResponse(page, {
    params,
    request: new Request(`${ORIGIN}${path}`, { headers: { "accept-language": "de", "user-agent": ua } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
}

/** Each distinct page file the cases render, compiled and loaded once by the `beforeAll` below. */
const loaded = new Map<string, Page>();

const PAGES = [
  { name: "a Land", file: "/src/pages/[lang]/state/[slug].astro", params: { lang: "de", slug: "nordrhein-westfalen" }, path: "/de/state/nordrhein-westfalen", card: 'id="statepage"' },
  { name: "a station", file: "/src/pages/[lang]/station/[slug].astro", params: { lang: "de", slug: "koeln-hbf" }, path: "/de/station/koeln-hbf", card: 'class="stpage"' },
  { name: "a place", file: "/src/pages/[lang]/place/[slug].astro", params: { lang: "de", slug: "koeln" }, path: "/de/place/koeln", card: 'id="place-slot"' },
  { name: "a motorway", file: "/src/pages/[lang]/autobahn/[road]/[...rest].astro", params: { lang: "de", road: "a3" }, path: "/de/autobahn/a3", card: 'id="motorway-main"' },
] as const;

// The compile is the hook's, under its own 30 s (`hookTimeout`), never a case's: the first load of a page compiles its
// whole module graph, and under coverage on CI that took the first case past its 10 s render bound (run 50011647459).
// Measured under coverage (`vitest run --coverage` of this file, 2026-12-17, laptop): the four page modules every case
// renders loaded in 3.8 s, under an eighth of the hook's 30 s.
beforeAll(async () => {
  for (const file of new Set(PAGES.map((p) => p.file))) loaded.set(file, await load(file));
}, 30_000);

/** A page this file loaded in its hook. */
function pageOf(file: string): Page {
  const page = loaded.get(file);
  if (page === undefined) throw new Error(`${file} was not loaded in the hook`);
  return page;
}

describe("the shell leaves before the card reads answer; the cards follow in the same answer", () => {
  for (const p of PAGES) {
    it(`${p.name}: status, head and H1 while every card read is held; the whole document once they answer`, async () => {
      shut();
      held.length = 0;
      try {
        // loaded in the hook: the bound is on the render alone, what a request pays
        const res = await within(render(pageOf(p.file), p.params, p.path), 10_000);
        expect(res, "the answer waited for a card read").not.toBe("late");
        const r = res as Response;
        expect(r.status).toBe(200);
        const reader = r.body!.getReader();
        const dec = new TextDecoder();
        let shell = "";
        // read what leaves while the gate is shut, until the H1 has
        while (!shell.includes("</h1>")) {
          const c = await within(reader.read(), 10_000);
          expect(c, "the H1 waited for a card read").not.toBe("late");
          const chunk = c as ReadableStreamReadResult<Uint8Array>;
          if (chunk.done) break;
          shell += dec.decode(chunk.value, { stream: true });
        }
        expect(shell).toContain("<title>");
        expect(shell).toMatch(/<meta name="description" content="[^"]+"/u);
        expect(shell).toContain("</h1>");
        expect(shell).not.toContain(p.card);
        // the card reads were asked (they may reach the gate after the H1 has left): held, not answered
        await expect.poll(() => held.length, { timeout: 5_000 }).toBeGreaterThan(0);
        open();
        let rest = "";
        for (let c = await reader.read(); !c.done; c = await reader.read()) rest += dec.decode(c.value, { stream: true });
        const html = shell + rest;
        expect(html).toContain(p.card);
        expect(html.trimEnd().endsWith("</html>")).toBe(true);
        expect(wellFormed(html)).toEqual([]);
        // the whole sheet once; a station's after its own cards, which paint on the first-screen CSS before it
        expect(html.split('<link rel="stylesheet"').length - 1).toBe(1);
        if (p.name === "a station") expect(html.indexOf('<link rel="stylesheet"')).toBeGreaterThan(html.indexOf('id="station"'));
      } finally {
        open();
      }
      // its bounds: 10 s for the render, 10 s for the H1's reads, 5 s for the poll, and 5 s for the rest after `open()`
    }, 30_000);
  }
});

/** Who keeps an answer gets the whole page in one piece, or none (coordinator 2026-12-30). */
describe("a client that is no person waits for the whole page", () => {
  const SCRIPT = "curl/8.7.1";
  const EXIT = { name: "an exit", file: "/src/pages/[lang]/autobahn/[road]/[...rest].astro", params: { lang: "de", road: "a3", rest: "exit-115-passau-nord" }, path: "/de/autobahn/a3/exit-115-passau-nord", card: 'id="motorway-main"' };
  for (const p of [...PAGES, EXIT]) {
    it(`${p.name}: no answer while a card read is held, then the page with its cards and nothing that stands in their place`, async () => {
      shut();
      held.length = 0;
      try {
        const answer = render(pageOf(p.file), { ...p.params, lang: "en" }, p.path.replace("/de/", "/en/"), SCRIPT);
        await expect.poll(() => held.length, { timeout: 10_000 }).toBeGreaterThan(0);
        expect(await within(answer, 100)).toBe("late");
        open();
        const res = await answer;
        const html = await res.text();
        if (res.status === 503) {
          // the place's budget is its own two seconds, whatever the reads' deadline: a machine too slow for it gets none
          expect([res.headers.get("retry-after"), html]).toEqual([expect.stringMatching(/^\d+$/u), ""]);
          return;
        }
        expect(res.status).toBe(200);
        expect(html).toContain(p.card);
        expect(html).not.toMatch(/<(?:div|p)\b[^>]*class="[^"]*(?:place-fill--loading|stpart--loading|place--later|is-loading|late-error)/u);
      } finally {
        open();
      }
    }, 30_000);
  }
});

/** A cache straight on the gate, so the resolvers' own reads answer and their card reads wait. */
const cache = () => createApiCache({ baseUrl: gateUrl, env: {} });

describe("the head from the page's own reads is the whole page's", () => {
  it("a Land: which one it is; its cards' reads still wait", async () => {
    shut();
    const s = await within(resolveStatePage("de", "nordrhein-westfalen", { cache: cache() }), 10_000);
    open();
    expect(s).not.toBe("late");
    const whole = await statePageOf("de", "nordrhein-westfalen", { cache: cache() });
    if (s === "late" || s.state !== "current" || whole.state !== "current") throw new Error(`no page: ${JSON.stringify(s)}, ${JSON.stringify(whole).slice(0, 200)} held ${held.join(" ")}`);
    expect([s.slug, s.code]).toEqual([whole.slug, whole.code]);
    expect(await s.html).toContain('id="statepage"');
  }, 30_000);

  it("a station: the name and the facts the title, description, trail and graph are written from", async () => {
    shut();
    const s = await within(resolveStationPageStreamed("de", "koeln-hbf", { cache: cache() }), 10_000);
    open();
    expect(s).not.toBe("late");
    const whole = await resolveStationPageFromApi("de", "koeln-hbf", { cache: cache() });
    if (s === "late" || s.state !== "current" || whole.state !== "current") throw new Error(`no page: ${JSON.stringify(s)}, ${JSON.stringify(whole).slice(0, 200)} held ${held.join(" ")}`);
    expect(s.name).toBe(stationHeadOf(whole.html).name);
    expect(s.name).not.toBeNull();
    expect(s.facts).toEqual(whole.facts);
    // the head that leaves before the cards is the whole page's: evergreen (2026-12-22), from the station's master data
    const plain = stationMeta(s.name ?? "", "de", s.facts).title;
    const mainTitle = stationMeta(s.name ?? "", "de", whole.facts).title;
    expect(whole.html).toContain("data-nosnippet");
    expect(mainTitle).toBe(plain);
    // and the page sent has it, though its status line under the H1 reports the disruption
    open();
    const sent = await (await route(PAGES[1].file, PAGES[1].params, PAGES[1].path)).text();
    expect(/<head>[\s\S]*?<title>([^<]*)<\/title>/u.exec(sent)?.[1]?.replace(/&amp;/g, "&")).toBe(plain);
    expect(whole.html).toMatch(/statusline--(red|yellow)/u);
  }, 30_000);

  // robots are never looser than main's: main's expression (`variant || loading.static ? noindex… : archive ? noarchive`)
  // read from main's whole-page answer, for a station whose board fell back to its static frame and for a live one
  for (const board of ["static", "live"] as const) {
    for (const query of ["", "?direction=koeln"] as const) {
      it(`a station with a ${board} board${query === "" ? "" : ", a variant"}: robots equal main's`, async () => {
        open();
        boardFails = board === "static";
        boardRefused = 0;
        try {
          const params = new URLSearchParams(query);
          const whole = await resolveStationPageFromApi("de", "koeln-hbf", { cache: cache() }, params);
          if (whole.state !== "current") throw new Error(`no page: ${JSON.stringify(whole).slice(0, 200)}`);
          const archive = (whole.area.kind === "ok" && whole.area.html.includes('id="pcard-fuel"')) || whole.area.kind === "loading";
          const main = whole.variant || whole.loading.static ? (archive ? "noindex, follow, noarchive" : "noindex, follow") : archive ? "noarchive" : null;
          const sent = await (await route(PAGES[1].file, PAGES[1].params, `${PAGES[1].path}${query}`)).text();
          expect(first(sent, 'meta[name="robots"]')?.attrs.content ?? null).toBe(main);
          // the static case is one: its board reads were refused, for main's resolver and for the page sent
          if (board === "static") expect(boardRefused).toBeGreaterThanOrEqual(2);
          else expect(boardRefused).toBe(0);
        } finally {
          boardFails = false;
        }
      }, 30_000);
    }
  }

  for (const exit of [undefined, "exit-115-passau-nord"] as const) {
    it(`a motorway${exit === undefined ? "" : "'s exit"}: title, description, robots, exit, canonical, first block and lead`, async () => {
      shut();
      const c = cache();
      const s = await within(resolveMotorwayPageStreamed("de", "a3", exit, new URLSearchParams(), { cache: c, catalogue: c }), 10_000);
      open();
      expect(s).not.toBe("late");
      const c2 = cache();
      const whole = await resolveMotorwayPage("de", "a3", exit, new URLSearchParams(), { cache: c2, catalogue: c2 });
      if (s === "late" || s.state !== "current" || whole.state !== "current") throw new Error(`no page: ${JSON.stringify(s)}, ${JSON.stringify(whole).slice(0, 200)} held ${held.join(" ")}`);
      const own = { ...motorwayHeadOf("a3", s.head, "de"), html: "" };
      expect(own).toEqual({ ...motorwayHeadOf("a3", whole.html, "de"), html: "" });
      expect(own.first).not.toBeNull();
      const lead = first(own.first ?? "", "p.lead");
      expect(lead === null ? "" : text(lead)).not.toBe("");
    }, 30_000);
  }
});

/** The text of a sent page's head tags, its entities read back. */
const unescape = (s: string | undefined): string | null => (s === undefined ? null : s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
/** The WebPage (or its kind) node of a page's JSON-LD: its name and description. */
function graphPage(html: string): { name: unknown; description: unknown } | null {
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gu)) {
    const doc = JSON.parse(m[1] ?? "null") as Record<string, unknown> | null;
    const nodes = (Array.isArray(doc?.["@graph"]) ? doc["@graph"] : [doc]) as Record<string, unknown>[];
    const page = nodes.find((n) => n !== null && /WebPage$/u.test(String(n["@type"])));
    if (page !== undefined) return { name: page["name"], description: page["description"] };
  }
  return null;
}

// owner 2026-12-22 09:58: the title and the description a page sends are its head's, and og:, twitter: and the JSON-LD
// say the same — one head per page, whatever its reads answered
describe("the sent page's title, description, og:, twitter: and JSON-LD agree", () => {
  const CASES = [...PAGES, { name: "a motorway's exit", file: PAGES[3].file, params: { lang: "de", road: "a3", rest: "exit-115-passau-nord" }, path: "/de/autobahn/a3/exit-115-passau-nord", card: "" }] as const;
  for (const p of CASES) {
    it(p.name, async () => {
      open();
      const sent = await (await route(p.file, p.params, p.path)).text();
      const head = /<head>([\s\S]*?)<\/head>/u.exec(sent)?.[1] ?? "";
      const title = unescape(/<title>([^<]*)<\/title>/u.exec(head)?.[1]);
      const meta = (attr: string, key: string): string | null => unescape(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`, "u").exec(head)?.[1]);
      const description = meta("name", "description");
      expect(title, p.name).not.toBeNull();
      expect(description, p.name).not.toBeNull();
      expect([meta("property", "og:title"), meta("name", "twitter:title")], p.name).toEqual([title, title]);
      expect([meta("property", "og:description"), meta("name", "twitter:description")], p.name).toEqual([description, description]);
      const graph = graphPage(sent);
      expect(graph, `${p.name}: a WebPage node`).not.toBeNull();
      expect(graph, p.name).toEqual({ name: title, description });
      if (p.path.includes("/exit-")) expect(title, "the exit page itself, not its road").toContain("Ausfahrt Passau-Nord");
    }, 30_000);
  }
});
