/**
 * #1027 on the RENDERED page, in every live language, through Astro's container: a Bundesstraße's page and a
 * Landesstraße's page carry their title and h1, a self-canonical on the English route word with the language token,
 * an alternate per language, the register line of every entry verbatim, where / when / a map link, the "Weiter" row of
 * #1110 item 3 (a road link and the AI link with a prefilled question), and no robots directive while something is in
 * force. A road with nothing in force and nothing ended this week is `noindex, follow`.
 *
 * The site reads viafrei-api's `listRoadSituations` (`GET /v1/roads/{road}/situations`, proposed): the API mock serves
 * it on loopback (no database, no network), its answer for each road built from the same rows the main app's page model
 * (`roadPageOf`) is asserted against, each row's line the register's own text for its feed — so what the page credits
 * and says is checked against the main app's model, not against the answer the test wrote. SYNTHETIC answers, as the
 * contract's own example for the operation is.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { all, text as nodeText } from "@viafrei/design/testing";
import { ROAD_AT, roadRow } from "./digest-support/road-service.test.support.js";
import { startApiMockServer, type ApiMockServer } from "./api-mock-server.js";
import { exampleOf, problem, type MockReply } from "./api-mock.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { appReference, type AppAny } from "./app-reference.js";
const { roadRefOfId } = await appReference(import.meta.url, "ingest:domain/roads/road-ref.js");
type RoadRef = AppAny;
const { roadPageOf, roadPageSources } = await appReference(import.meta.url, "digest:src/analysis/road-page.js");
type RoadPageRow = AppAny;

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILE = "/src/pages/[lang]/road/[...rest].astro";
const CONNECT = "/src/pages/[lang]/connect.astro";
const SOURCES = roadPageSources();
const B51 = roadRefOfId("b51") as RoadRef;
const L249 = roadRefOfId("nw/l249") as RoadRef;
const L249_ROW = roadRow({ road_number: "L 249", publication_id: "pub-l249", place_text: "Ortsdurchfahrt Telgte", detail_text: "Kanalbau" });
const B51_ROWS = [roadRow(), roadRow({ feed_key: "traffic_bw" })];

/** The rows each road's answer carries (by the API's road and Land): the B 51 with two sources on one entry, the L 249, and a quiet B 52. */
const ROWS: Readonly<Record<string, readonly RoadPageRow[]>> = { "B51:": B51_ROWS, "L249:05": [L249_ROW], "B52:": [] };

/** The Gemeinden the rows name, with their place-page slugs (the API's `gemeinde.slug`). */
const SLUGS: Readonly<Record<string, string>> = { "05515000": "muenster" };

const iso = (d: Date | null): string | null => (d === null ? null : d.toISOString());

/** One row as the API's item (`RoadSituation`): the row's own fields, its feed as the family. */
const itemOf = (r: RoadPageRow): Record<string, unknown> => ({
  feedKey: r.feed_key,
  sourceId: r.source_id,
  publicationId: r.publication_id,
  eventType: r.event_type,
  kind: r.event_type,
  closes: r.closes,
  start: iso(r.overall_start),
  end: iso(r.overall_end),
  closedAt: iso(r.closed_at),
  endedAt: iso(r.ended_at),
  firstSeen: iso(r.first_seen_at),
  lastSeen: iso(r.last_seen_at),
  inForce: r.in_force,
  fresh: r.fresh,
  // the API's group, by the main app's rule (`groupOf`): in force and fresh now, ended once ended, else announced
  group: r.in_force && r.fresh ? "now" : r.ended_at !== null ? "ended" : r.closed_at === null && r.fresh ? "soon" : null,
  lat: r.lat,
  lon: r.lon,
  place: r.place_text,
  detail: r.detail_text,
  detourVia: r.detour_via,
  gemeinde: r.gem_ags === null || r.gem_name === null ? null : { ags: r.gem_ags, name: r.gem_name, slug: SLUGS[r.gem_ags] ?? null },
  sourceFamily: r.feed_key,
});

/** Each feed's line: the register's text for it (the main app's `roadPageSources`), in the API's attribution shape. */
const lineOf = (feed: string): Record<string, unknown> => {
  const a = SOURCES.feeds.find((f) => f.feed === feed)?.attribution;
  if (a === undefined) throw new Error(`no register line for ${feed}`);
  return { family: feed, domain: "roads", publisher: feed, text: a.text, licence: "dl-de/by-2-0", licenceUrl: "https://www.govdata.de/dl-de/by-2-0", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: a.url };
};

/** GET /v1/roads/{road}/situations: the road's rows at `ROAD_AT`; a road the test holds no rows for is not found. */
function situations(url: URL): MockReply {
  const road = decodeURIComponent(url.pathname.split("/")[3] ?? "");
  const state = url.searchParams.get("state");
  const rows = ROWS[`${road}:${state ?? ""}`];
  if (rows === undefined) return { status: 404, body: { type: "about:blank", status: 404, title: "Not Found", detail: `no road ${road}` } };
  const at = ROAD_AT.toISOString();
  return {
    status: 200,
    body: {
      data: { road, state, more: false, items: rows.map(itemOf) },
      meta: { requestId: "mock-request", generatedAt: at, language: "de", asOf: at, freshness: [], notes: { condition: [], purpose: [] }, warnings: [], attribution: [...new Set(rows.map((r) => r.feed_key))].map(lineOf) },
    },
  };
}

/** GET /v1/roads/{road}/facts: nothing lasting is known of the B 52 (the API's own 404); the others as the contract's example. */
const facts = (url: URL): MockReply => (url.pathname.includes("/B52/") ? problem(404, "not-found") : { status: 200, body: exampleOf("getRoadFacts") });

let api: ApiMockServer | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = await startApiMockServer({ offered: ["listRoadSituations"], respond: { listRoadSituations: situations, getRoadFacts: facts } });
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  await vite.ssrLoadModule(FILE);
  await vite.ssrLoadModule(CONNECT);
}, 30_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

/**
 * One page, rendered under the test's clock: the read deadlines (the tile's, the limiter's start floor, the cache's
 * ceiling) are timers and clock reads of the page's own code, and they are held still while it renders, so what the
 * page says depends on the API's answer and never on how loaded the machine is. Real time made a loaded run (the whole
 * suite under coverage) read past the tile deadline, and the page answered 503. The answers still travel over loopback
 * HTTP, which no fake timer touches.
 * A hang here means a read queued for a permit or slept on a timer (a retry pause, a limiter wait): under held timers
 * it never ends, so the page's code waited where it must not, not that the machine was slow.
 */
const render = async (file: string, params: Record<string, string>, url: string, lang: Lang, locals: Record<string, unknown> = {}): Promise<string> => {
  const mod = (await vite!.ssrLoadModule(file)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
  try {
    return await container.renderToString(mod.default, {
      params,
      request: new Request(url, { headers: { "accept-language": lang, "user-agent": "Mozilla/5.0" } }),
      locals: Object.assign(locals, { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" }) as never,
    });
  } finally {
    vi.useRealTimers();
  }
};
const amp = (s: string): string => s.replaceAll("&amp;", "&");
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

describe("#1027: a road page, rendered, in every language", () => {
  it("a page with the road's facts says how long its held copy may be shown: a day at most; one without them says nothing", async () => {
    const maxAge = async (id: string): Promise<unknown> => {
      const locals: Record<string, unknown> = {};
      await render(FILE, { lang: "de", rest: id }, `${SITE_ORIGIN}/de/road/${id}`, "de", locals);
      return locals["copyMaxAgeMs"];
    };
    expect(await maxAge("b51")).toBeGreaterThan(0);
    expect(await maxAge("b51")).toBeLessThanOrEqual(86_400_000);
    expect(await maxAge("b52")).toBeUndefined();
  });
  for (const lang of LIVE_LANGS) {
    it(`${lang}: the B 51 and the L 249 in NRW`, async () => {
      for (const [id, label] of [["b51", "B 51"], ["nw/l249", "L 249"]] as const) {
        const path = `/${lang}/road/${id}`;
        const html = await render(FILE, { lang, rest: id }, `${SITE_ORIGIN}${path}`, lang);
        const what = `${lang} ${id}`;
        // the head: its own title naming the road, one self-canonical, an alternate per language, no robots directive
        const title = all(html, "title").map(nodeText).join("");
        expect(title, what).toContain(label);
        expect(all(html, "h1").map(nodeText).join(""), what).toContain(label);
        expect(all(html, `link[rel="canonical"][href="${SITE_ORIGIN}${path}"]`).length, what).toBe(1);
        for (const l of LIVE_LANGS) expect(all(html, `link[rel="alternate"][hreflang="${l}"][href="${SITE_ORIGIN}/${l}/road/${id}"]`).length, `${what} → ${l}`).toBe(1);
        expect(all(html, 'meta[name="robots"]').length, what).toBe(0);
        // the shell stripped the digest's head attributes
        expect(html, what).not.toMatch(/<section class="roadpage"[^>]*\sdata-/u);
        // every entry: where (a place link in this language), a map link, and its register line verbatim
        const items = all(html, "li.roadpage__item");
        expect(items.length, what).toBe(1);
        expect(html, what).toContain(`href="/${lang}/place/`);
        const page = id === "b51" ? roadPageOf(B51, B51_ROWS, SOURCES, ROAD_AT, 40) : roadPageOf(L249, [L249_ROW], SOURCES, ROAD_AT, 40);
        expect(page.items[0]!.attributions.length, what).toBeGreaterThanOrEqual(1);
        for (const a of page.items[0]!.attributions) expect(html, `${what}: ${a.text}`).toContain(esc(a.text));
        // the publisher's own words are on the German page only
        if (lang === "de") expect(html, what).toContain(id === "b51" ? "Fahrbahnerneuerung" : "Kanalbau");
        else expect(html, what).not.toContain(id === "b51" ? "Fahrbahnerneuerung" : "Kanalbau");
        // #1110 item 3: the Weiter row — at least one road link and the AI link, whose connect page prefills a question
        expect(all(html, "nav.next-step").length, what).toBe(1);
        const links = all(html, "nav.next-step a").map((e) => amp(String(e.attrs.href)));
        expect(links.filter((h) => h.startsWith(`/${lang}/autobahn`)).length, `${what}: a road link`).toBeGreaterThanOrEqual(1);
        const ask = links.find((h) => h.startsWith(`/${lang}/connect?`));
        expect(ask, `${what}: the AI link`).toBeDefined();
        const connect = await render(CONNECT, { lang }, `${SITE_ORIGIN}${ask!}`, lang);
        expect(all(connect, ".connect-about .ask__text").map(nodeText).join(" "), what).toContain("Münster");
      }
    }, 20_000);
  }

  it("a road with nothing reported and nothing lasting is noindex, follow; the page still renders", async () => {
    const html = await render(FILE, { lang: "de", rest: "b52" }, `${SITE_ORIGIN}/de/road/b52`, "de");
    // which page answered, should it not be the road's: its title, its robots and whether it holds the road page at all
    const seen = `title ${JSON.stringify(all(html, "title").map(nodeText).join(""))}, robots ${JSON.stringify(all(html, 'meta[name="robots"]').map((e) => String(e.attrs.content)))}, road page ${String(all(html, "section.roadpage").length)}, ${String(html.length)} bytes`;
    expect(all(html, 'meta[name="robots"][content="noindex, follow"]').length, seen).toBe(1);
    expect(all(html, "h1").map(nodeText).join(""), seen).toContain("B 52");
  });
});
