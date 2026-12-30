/**
 * The station pages of #1041 against the BUILT shell and the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP): the
 * catalogue and a station page answer 200 in every language with the station's
 * name as the one h1, the canonical and every language's alternate pointing at
 * the same station, each card's licence line, and a JSON-LD graph carrying
 * StaDa's address and credit (#1044); the live part or its error block (#1042); another spelling and a renamed station's old slug are 301s, an
 * unknown station the 404 page; a search of the catalogue is noindex; the
 * per-language station sitemaps list the pages and robots.txt names them.
 * Since 2.4.2 the place, exit and station sitemaps carry no alternates, so a
 * place page's head is asserted here too: every language and x-default.
 */
import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { shortSource } from "@viafrei/design";
import { all, text as nodeText } from "@viafrei/design/testing";
import { inViewOf } from "../src/shared/licence-class.js";
import { DEFAULT_LANG, LIVE_LANGS, pathFor } from "../src/site/pages.js";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import { stationsSitemap } from "../src/site/sitemaps.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";

const PORT = 8817;
const BASE = `http://127.0.0.1:${PORT}`;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, IMPRESSUM_NAME: "Site Probe", IMPRESSUM_STREET: "Probeweg 3", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "site@example.invalid" });
});
afterAll(async () => {
  shell?.kill();
  await api?.close();
});

const get = async (path: string): Promise<{ status: number; location: string | null; body: string; headers: Headers }> => {
  const r = await fetch(`${BASE}${path}`, { redirect: "manual" });
  return { status: r.status, location: r.headers.get("location"), body: await r.text(), headers: r.headers };
};

describe("a place page's head carries every language's alternate and x-default (2.4.2: the sitemap no longer does)", () => {
  for (const lang of LIVE_LANGS) {
    it(`${placePath(lang, "koeln")}`, async () => {
      const r = await get(placePath(lang, "koeln"));
      expect(r.status).toBe(200);
      for (const l of LIVE_LANGS) expect(all(r.body, `link[rel="alternate"][hreflang="${l}"]`).map((e) => e.attrs.href), l).toEqual([`https://viafrei.de${placePath(l, "koeln")}`]);
      expect(all(r.body, 'link[rel="alternate"][hreflang="x-default"]').map((e) => e.attrs.href)).toEqual([`https://viafrei.de${placePath(DEFAULT_LANG, "koeln")}`]);
    });
  }
});

type Part = Parameters<typeof all>[0];
const wordsOf = (e: Parameters<typeof nodeText>[0]): string => nodeText(e).replace(/\s+/gu, " ").trim();
/**
 * What a card fails to say of its sources: its one line of them holding a credit, each name beside it one of a credit in
 * the line, and none missing that a licence wants seen, unless the line says how many it holds inside. `above`: what the page's lines have in view, for its own list of
 * its sources, which names only what no line above it does.
 */
const uncredited = (card: Part, above = ""): readonly string[] => {
  const lines = all(card, "footer.sources__line");
  const credits = lines.flatMap((l) => all(l, "p.credit")).map(wordsOf).filter((x) => x !== "");
  if (lines.length !== 1 || credits.length === 0) return [`${String(lines.length)} lines of sources, ${String(credits.length)} credits`];
  const names = all(lines[0]!, '.sources__view span[translate="no"]').map(wordsOf);
  const known = credits.map((x) => x.replaceAll("-Mitwirkende", ""));
  const strange = names.filter((n) => n !== "Daten verändert" && !known.some((x) => x.includes(n.replace(/^Quelle: |^© | \([^()]*\)$/gu, "").split(", © ")[0]!)));
  const counted = /\(\d+\)$/u.test(all(lines[0]!, "summary").map(wordsOf).join(" "));
  const missing = credits.filter((x) => !counted && ["labelled", "holders", "prescribed", "cautioned"].includes(inViewOf(null, x).form) && ![...names, above].some((n) => n.includes(shortSource(x).replace("-Mitwirkende", "").split(" (")[0]!)));
  return [...strange.map((x) => `a name of no credit: ${x}`), ...missing.map((x) => `not named: ${x}`)];
};

describe("a station page (#1041)", () => {
  for (const lang of LIVE_LANGS) {
    it(`${stationPath(lang, "koeln-hbf")}: 200, the name as the one h1, the same station in every language, a credit on every card`, async () => {
      const r = await get(stationPath(lang, "koeln-hbf"));
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(all(r.body, "h1").map((h) => nodeText(h).split(":")[0]?.trim())).toEqual(["Köln Hbf"]);
      expect(all(r.body, "section.stpage#station")).toHaveLength(1);
      expect(all(r.body, `link[rel="canonical"][href="https://viafrei.de${stationPath(lang, "koeln-hbf")}"]`).length).toBeGreaterThan(0);
      for (const l of LIVE_LANGS) expect(r.body).toContain(`hreflang="${l}" href="https://viafrei.de${stationPath(l, "koeln-hbf")}"`);
      expect(r.body).toContain(`hreflang="x-default" href="https://viafrei.de${stationPath(DEFAULT_LANG, "koeln-hbf")}"`);
      // the static cards and, since #1042, the live ones (an article each; the live platforms card stands in for the static one)
      const cards = [...all(r.body, "section.stpage__card"), ...all(r.body, "article.stpage__card")];
      expect(cards.length).toBeGreaterThan(2);
      const inView = all(r.body, ".sources__view").map(wordsOf).join(" · ");
      for (const card of cards) expect(uncredited(card, card.attrs.id === "station-sources" ? inView : ""), card.attrs.id ?? "").toEqual([]);
      expect(r.body).toContain("Bahnhofsdaten: Deutsche Bahn AG, DB API Marketplace, CC BY 4.0, bearbeitet");
      const ld = /<script type="application\/ld\+json"[^>]*>([^<]+)<\/script>/.exec(r.body)?.[1];
      const graph = (JSON.parse(ld!) as { "@graph": { "@type": string }[] })["@graph"];
      expect(graph.map((n) => n["@type"])).toEqual(["Organization", "WebSite", "WebPage", "BreadcrumbList", "TrainStation"]);
      // #1044: the TrainStation carries StaDa's address and its credit, free entry, and no live figure
      const station = graph.find((n) => n["@type"] === "TrainStation") as Record<string, unknown>;
      expect(station["isAccessibleForFree"]).toBe(true);
      expect((station["address"] as Record<string, unknown>)["addressLocality"]).toBe("Köln");
      expect((station["isBasedOn"] as Record<string, unknown>)["creditText"]).toBe("Bahnhofsdaten: Deutsche Bahn AG, DB API Marketplace, CC BY 4.0, bearbeitet");
      expect(ld).not.toMatch(/Min\. später|min late|fällt aus|außer Betrieb|out of service/);
      // #1042: the live part (or its loading block, which says one sentence) after the head; every live card with its licence line
      // the LIVE part itself — the selector alone also matches the block written when its reads did not come (`stpart--loading`)
      expect(all(r.body, "section.stlive#station-live")).toHaveLength(1);
      expect(all(r.body, "section.stlive.stpart--loading")).toHaveLength(0);
      expect(all(r.body, "section.stlive#station-live article.stpage__card").length).toBeGreaterThan(0);
      for (const card of all(r.body, "article.stpage__card")) expect(uncredited(card), card.attrs.id ?? "").toEqual([]);
    });
  }

  for (const lang of ["de", "en"] as const) {
    it(`${stationPath(lang, "koeln-hbf")}?platform=4: a person's filter is noindex with the bare page as its canonical; the refresh script rides along`, async () => {
      const r = await get(`${stationPath(lang, "koeln-hbf")}?platform=4&access=1`);
      expect(r.status).toBe(200);
      // #1084: the page carries its area's fuel card, so it is noarchive as well (the fuel page's rule)
      expect(r.body).toContain('content="noindex, follow, noarchive"');
      expect(all(r.body, `link[rel="canonical"][href="https://viafrei.de${stationPath(lang, "koeln-hbf")}"]`).length).toBeGreaterThan(0);
      // the preconditions, unconditionally: the live part rendered (not its loading block), its cards refresh in place and
      // its board carries the filter form — so the two claims below are about something the page has
      expect(all(r.body, "section.stlive.stpart--loading")).toHaveLength(0);
      expect(r.body).toContain('data-card="/fragment/card?station=');
      expect(all(r.body, "form.stlive__filter")).toHaveLength(1);
      expect(r.body).toContain("&amp;platform=4");
      expect(r.headers.get("content-security-policy") ?? "").toContain("form-action 'self'");
    });
  }

  it("another spelling is a 301 to the slug; a renamed station's old slug a 301 to its page; an unknown one the 404 page", async () => {
    const respelled = await get("/en/station/K%C3%B6ln%20Hbf");
    expect(respelled.status).toBe(301);
    expect(respelled.location).toMatch(/\/en\/station\/koeln-hbf$/);
    const moved = await get("/fr/station/koeln-alt");
    expect(moved.status).toBe(301);
    expect(moved.location).toMatch(/\/fr\/station\/koeln-hbf$/);
    const unknown = await get("/de/station/gibt-es-nicht");
    expect(unknown.status).toBe(404);
  });
});

describe("the station catalogue (#1041)", () => {
  for (const lang of LIVE_LANGS) {
    it(`${pathFor("stations", lang)}: 200, its h1 and every station of the largest linked`, async () => {
      const r = await get(pathFor("stations", lang));
      expect(r.status).toBe(200);
      expect(all(r.body, "h1").length).toBe(1);
      expect(r.body).toContain(`href="${stationPath(lang, "koeln-hbf")}"`);
      expect(all(r.body, "form.stpage-search")).toHaveLength(1);
    });
  }

  it("a search is noindex with the bare catalogue as its canonical", async () => {
    const r = await get(`${pathFor("stations", "de")}?q=bonn`);
    expect(r.status).toBe(200);
    expect(r.body).toContain('content="noindex, follow"');
    expect(all(r.body, `link[rel="canonical"][href="https://viafrei.de${pathFor("stations", "de")}"]`).length).toBeGreaterThan(0);
    expect(r.body).toContain(`href="${stationPath("de", "bonn-hbf")}"`);
  });
});

describe("the station sitemaps (#1041)", () => {
  it("every language's file lists every station page (address and lastmod; the alternates are in the head); robots.txt and the index name it", async () => {
    const robots = (await get("/robots.txt")).body;
    const index = (await get("/sitemap-index.xml")).body;
    for (const lang of LIVE_LANGS) {
      const r = await get(stationsSitemap(lang));
      expect(r.status, lang).toBe(200);
      const locs = all(r.body, "url loc").map((e) => nodeText(e));
      expect(locs).toContain(`https://viafrei.de${stationPath(lang, "koeln-hbf")}`);
      expect(locs).toContain(`https://viafrei.de${stationPath(lang, "bonn-hbf")}`);
      expect(robots).toContain(`Sitemap: https://viafrei.de${stationsSitemap(lang)}`);
      expect(index, lang).toContain(`https://viafrei.de${stationsSitemap(lang)}`);
    }
  });
});

describe("the stop pages: indexable, linked from their station, in no sitemap", () => {
  const STOPS = ["de-05315-12001", "de-05315-11111"] as const;
  const stopPath = (lang: (typeof LIVE_LANGS)[number], key: string): string => `${stationPath(lang, "koeln-hbf")}/stop/${key}`;

  it("no sitemap names a stop or a charging site; the addresses of their old files answer 404", async () => {
    const named = [(await get("/robots.txt")).body, (await get("/sitemap-index.xml")).body].join("\n");
    for (const kind of ["stops", "charging"]) {
      expect(named, kind).not.toContain(`/sitemap-${kind}`);
      for (const lang of LIVE_LANGS) for (const file of [lang, `${lang}-1`]) expect((await get(`/sitemap-${kind}-${file}.xml`)).status, `${kind} ${file}`).toBe(404);
    }
  });

  for (const lang of LIVE_LANGS) {
    it(`${stopPath(lang, STOPS[0])}: 200, no robots meta, its own canonical, the same stop in every language and x-default`, async () => {
      for (const key of STOPS) {
        const r = await get(stopPath(lang, key));
        expect(r.status, key).toBe(200);
        expect(all(r.body, 'meta[name="robots"]'), key).toHaveLength(0);
        expect(r.headers.get("x-robots-tag"), key).toBeNull();
        expect(all(r.body, 'link[rel="canonical"]').map((e) => e.attrs.href), key).toEqual([`https://viafrei.de${stopPath(lang, key)}`]);
        for (const l of LIVE_LANGS) expect(all(r.body, `link[rel="alternate"][hreflang="${l}"]`).map((e) => e.attrs.href), `${key} ${l}`).toEqual([`https://viafrei.de${stopPath(l, key)}`]);
        expect(all(r.body, 'link[rel="alternate"][hreflang="x-default"]').map((e) => e.attrs.href), key).toEqual([`https://viafrei.de${stopPath(DEFAULT_LANG, key)}`]);
      }
    });
  }
});
