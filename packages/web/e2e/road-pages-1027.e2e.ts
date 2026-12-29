/**
 * The road pages of #1027 against the BUILT shell and the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP): the two examples llms.txt names answer
 * 200 in every language with the road's own title; the per-language roads sitemap lists exactly the lasting roads;
 * another spelling is a 301 and a road with no page the 404 page; and the two states the shell answers 503 for — the
 * digest holding no road, and the digest not answering — are each a 503 with a Retry-After, never an empty urlset.
 */
import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { all, text as nodeText } from "@viafrei/design/testing";
import { LIVE_LANGS } from "../src/site/pages.js";
import { roadPath } from "../src/site/roads.js";
import { isSitemapLang } from "../src/site/sitemaps.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";

const PORT = 8927;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const ENV = { IMPRESSUM_NAME: "Road Probe", IMPRESSUM_STREET: "Probeweg 9", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "road@example.invalid" };
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, ...ENV });
});
afterAll(async () => {
  shell?.kill();
  await api?.close();
});

/** The road ids a roads sitemap lists in its language (`<loc>https://viafrei.de/<lang>/road/<id></loc>`). */
const sitemapIds = (xml: string, lang: string): string[] =>
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1]!).filter((u) => u.startsWith(`https://viafrei.de/${lang}/road/`)).map((u) => u.slice(`https://viafrei.de/${lang}/road/`.length));
const get = async (
  base: string,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; location: string | null; retry: string | null; degraded: string | null; cache: string | null; body: string }> => {
  const r = await fetch(`${base}${path}`, { redirect: "manual", headers });
  return { status: r.status, location: r.headers.get("location"), retry: r.headers.get("retry-after"), degraded: r.headers.get("x-vf-degraded"), cache: r.headers.get("cache-control"), body: await r.text() };
};

describe("a road page (#1027)", () => {
  for (const lang of LIVE_LANGS) {
    it(`${roadPath(lang, "b51")} and ${roadPath(lang, "nw/l249")}: 200, the road in the h1, indexable, the digest's fragment`, async () => {
      for (const [id, label] of [["b51", "B 51"], ["nw/l249", "L 249"]] as const) {
        const r = await get(BASE, roadPath(lang, id));
        expect(r.status, `${lang} ${id}`).toBe(200);
        const h1 = all(r.body, "h1").map(nodeText);
        expect(h1, `${lang} ${id}`).toHaveLength(1);
        expect(h1[0], `${lang} ${id}`).toContain(label);
        expect(all(r.body, "section.roadpage").length, `${lang} ${id}`).toBe(1);
        expect(r.body, `${lang} ${id}`).not.toMatch(/<meta name="robots" content="noindex/u);
        expect(all(r.body, `link[rel="canonical"][href="https://viafrei.de${roadPath(lang, id)}"]`).length, `${lang} ${id}`).toBe(1);
      }
    });
  }
  it("another spelling is a 301 to the canonical address; a K road and an unknown Land are the 404 page", async () => {
    expect(await get(BASE, "/de/road/B51").then((r) => [r.status, r.location])).toEqual([301, "/de/road/b51"]);
    expect(await get(BASE, "/en/road/NW/L249").then((r) => [r.status, r.location])).toEqual([301, "/en/road/nw/l249"]);
    for (const p of ["/de/road/k12", "/de/road/xx/l249", "/en/road/l249"]) expect((await get(BASE, p)).status, p).toBe(404);
  });
});

describe("what a road page shows whatever is reported (viafrei-web#358)", () => {
  it("the B 51: its towns, course, motorway junctions, charging, parking and stored messages, no filling station in the page; the L 249: its map, its towns and its messages", async () => {
    const ids = (body: string): string[] => all(body, "section.roadpage h2").flatMap((h) => h.attrs["id"] ?? []).filter((id) => !/^road-(?:now|soon|ended)$/u.test(id));
    const rich = (await get(BASE, roadPath("de", "b51"))).body;
    expect(ids(rich)).toEqual(["road-map", "road-places", "road-course", "road-motorways", "road-charging", "road-parking", "road-messages"]);
    expect(rich).toContain('href="/de/autobahn/a1/exit-77-muenster-sued"');
    // the stations are a person's fragment: no name, no link, no credit in the page; the fragment has them without a price
    expect(rich).not.toMatch(/Tankstelle Musterstraße|\/de\/fuel\/|tankerkoenig/iu);
    const person = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
    const stations = (await get(BASE, "/fragment/road-fuel?road=b51&lang=de", person)).body;
    expect(stations).toContain("Tankstelle Musterstraße");
    expect(stations).not.toMatch(/\d[.,]\d{2,3}\s*(?:€|EUR)/u);
    expect((await get(BASE, "/fragment/road-fuel?road=b51&lang=de", { ...person, "x-vf-agent-class": "search" })).body).toBe('<div class="road-fuel"></div>');
    expect(ids((await get(BASE, roadPath("de", "nw/l249"))).body)).toEqual(["road-map", "road-places", "road-messages"]);
  });
});

describe("the roads sitemaps (#1027)", () => {
  it("the de and en files list exactly the fixture's indexable roads, each with its lastmod; robots.txt names them alone", async () => {
    const robots = (await get(BASE, "/robots.txt")).body;
    for (const lang of LIVE_LANGS) {
      const r = await get(BASE, `/sitemap-roads-${lang}.xml`);
      if (!isSitemapLang(lang)) {
        // #49: a language other than de and en has no sitemap, and no index or robots.txt line names one
        expect(r.status, lang).toBe(404);
        expect(robots, lang).not.toContain(`/sitemap-roads-${lang}.xml`);
        continue;
      }
      expect(r.status, lang).toBe(200);
      expect(sitemapIds(r.body, lang), lang).toEqual(["b51", "nw/l249"]);
      expect(r.body.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/gu)?.length, lang).toBe(2);
      expect(robots, lang).toContain(`Sitemap: https://viafrei.de/sitemap-roads-${lang}.xml`);
    }
    expect((await get(BASE, "/sitemap-roads-xx.xml")).status).toBe(404);
  });

  for (const state of ["empty", "down"] as const) {
    it(`a digest whose road read is ${state}: the sitemaps answer 503 with a Retry-After, never an empty urlset`, async () => {
      // the API holding no road (an empty catalogue and empty road reads), or its road reads answering 503
      const d = await startApiStandIn({ roads: state });
      const port = PORT + (state === "empty" ? 1 : 2);
      const s = await startShell(port, { VIAFREI_API_URL: d.url, ...ENV });
      const base = `http://127.0.0.1:${String(port)}`;
      try {
        for (const lang of ["de", "en"] as const) {
          const r = await get(base, `/sitemap-roads-${lang}.xml`);
          expect([r.status, r.retry, r.body], lang).toEqual([503, "300", ""]);
        }
        // the page: a road with nothing on it is a noindex page; an API that does not answer is a 503 with
        // Retry-After (lib/page-answer.ts): a person's with the page that loads itself again, a crawler's bare
        const page = await get(base, roadPath("de", "b51"));
        if (state === "empty") {
          expect(page.status).toBe(200);
          expect(page.body).toMatch(/<meta name="robots" content="noindex, follow"/u);
        } else {
          expect([page.status, page.retry, page.degraded, page.cache]).toEqual([503, "60", "1", "no-store"]);
          expect(page.body).toMatch(/<meta name="robots" content="noindex">/u);
          expect(page.body).toMatch(/<meta http-equiv="refresh" content="5;url=\/de\/road\/b51\?vf_wait=1">/u);
          expect(all(page.body, "section.roadpage")).toHaveLength(0);
          const bot = await get(base, roadPath("de", "b51"), { "x-vf-agent-class": "crawler" });
          expect([bot.status, bot.retry, bot.degraded, bot.body]).toEqual([503, "60", "1", ""]);
        }
      } finally {
        s.kill();
        await d.close();
      }
    });
  }
});
