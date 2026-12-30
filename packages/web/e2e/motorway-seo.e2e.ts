/**
 * 2.1.17 (#716 search): a motorway page's rendered head and intro, against the
 * BUILT shell and the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP) (`api-stand-in.ts`) — the A7 (production's
 * size, live), the A1 (a short live one), the A61 (its chain broken once,
 * nothing reported) and the A34 (no course in the LCL). Each in every
 * language: the per-motorway title and description in `<title>`, the meta
 * description and the social tags, inside the bounds; the intro under the
 * `<h1>`, quotable, built only from what the page holds; the head attributes
 * gone from the page; the JSON-LD still the catalogue's (steward M27: no LCL
 * name in a machine format).
 */
import type { ChildProcess } from "node:child_process";
import { all } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DESCRIPTION_MAX, DESCRIPTION_MIN, TITLE_MAX, motorwayMeta } from "../src/site/meta.js";
import { motorwayPath } from "../src/site/motorways.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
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

const decode = (s: string): string => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// French keeps its no-break spaces before ":" and ";" (#753), so they are not folded into a plain space
const text = (html: string): string => decode(html.replace(/<[^>]+>/g, "")).replace(/[^\S  ]+/gu, " ").trim();
type Head = { title: string; description: string; og: string; twitter: string; intro: string | null; lead: string | null; body: string };
async function head(lang: Lang, road: string): Promise<Head> {
  const r = await fetch(`${BASE}${motorwayPath(lang, road)}`);
  expect(r.status, `${lang} ${road}`).toBe(200);
  const body = await r.text();
  const one = (re: RegExp): string => decode(re.exec(body)?.[1] ?? "");
  const intro = /<p class="lead motorway__intro">([\s\S]*?)<\/p>/.exec(body)?.[1] ?? null;
  const lead = /<section class="wrap motorway-page__head">[\s\S]*?<p class="lead">([\s\S]*?)<\/p>/.exec(body)?.[1] ?? null;
  return {
    title: one(/<title>([^<]*)<\/title>/),
    description: one(/<meta name="description" content="([^"]*)"/),
    og: one(/<meta property="og:description" content="([^"]*)"/),
    twitter: one(/<meta name="twitter:title" content="([^"]*)"/),
    intro: intro === null ? null : text(intro),
    lead,
    body,
  };
}

const HOLLOW = /\{\w+\}|\bundefined\b|\bnull\b|\bNaN\b|[^\S\u00a0\u202f][,;.:)]|\(\)|\s{2}/u;

describe("the head and the intro of four motorway pages (#716, 2.1.17)", () => {
  for (const road of ["A7", "A1", "A61", "A34"])
    for (const lang of LIVE_LANGS) {
      it(`${motorwayPath(lang, road)}: its own title and description, inside the bounds; the intro under the h1, nothing hollow`, async () => {
        const h = await head(lang, road);
        expect(h.title.length, h.title).toBeLessThanOrEqual(TITLE_MAX);
        expect(h.description.length, h.description).toBeLessThanOrEqual(DESCRIPTION_MAX);
        // #1310 B2: the description is evergreen — the site's floor, and no clock time or count of the live read in it
        expect(h.description.length, h.description).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
        expect(h.description.replaceAll(road, ""), h.description).not.toMatch(/\d/u);
        expect(h.title).toContain(road);
        expect(h.description).toContain(road);
        expect(h.og).toBe(h.description);
        expect(h.twitter).toBe(h.title);
        for (const s of [h.title, h.description]) expect(s).not.toMatch(HOLLOW);
        // the head attributes are read and stripped: never on the page
        expect(h.body).not.toMatch(/data-title=|data-description=/);
        // the intro sits in the first block, straight under the h1 after what is reported now (viafrei-web#358), and the generic lead is gone
        expect(h.body).toMatch(/<h1>(?:<span[^>]*>[^<]+<\/span>)+<\/h1>\s*<div class="pagefirst" id="page-first"><p class="statusline/);
        expect(all(h.body, "#page-first p").map((p) => p.attrs["class"] ?? "").filter((c) => /^(?:statusline|lead)\b/u.test(c))).toEqual([expect.stringMatching(/^statusline /u), "lead motorway__intro"]);
        expect(h.lead).toBeNull();
        expect(h.intro, road).not.toBeNull();
        expect(h.intro!, road).toContain(road);
        expect(h.intro!, road).not.toMatch(HOLLOW);
        // JSON-LD keeps the catalogue's name: no LCL junction in a machine format (M27)
        const ld = /<script type="application\/ld\+json"[^>]*>([^<]+)<\/script>/.exec(h.body)?.[1] ?? "";
        expect(ld).toContain(JSON.stringify(motorwayMeta(road, lang).title).slice(1, -1));
        expect(ld).not.toMatch(/Musterstadt|Beispielort/);
      });
    }

  it("the A7 in German: the road and its Land in the description, the route ends, the length, the junctions with the interchanges and the break in the intro", async () => {
    const h = await head("de", "A7");
    // seo-heads-spec 2026-12-22 and the review of #297: the road's name alone, no map word, no ends or Länder (reads
    // that can fail), never today's counts or the Stand; the services "where recorded"
    expect(h.title).toBe("A7 Stau aktuell: Sperrung, Baustellen – ViaFrei");
    // the ends from the fixed table (`MOTORWAY_ENDS`, BASt LCL), never from the junction list read
    expect(h.description).toBe("A7 (Ellund – Füssen): Stau, Vollsperrungen und Baustellen je Richtung, dazu Rastplätze, Laden und Parken an der Strecke, soweit erfasst.");
    // #1173: the read stands in the status block; the paragraph is the course in one sentence
    expect(h.intro!).toMatch(/^Die A7 führt von A[SDK] Musterstadt-Nord 1 bis A[SDK] Musterstadt-\S+ \d+, schematisch etwa [\d.]+ km lang, durch Schleswig-Holstein, mit \d+ Anschlussstellen, Kreuzen und Dreiecken \(davon \d+ Kreuze und Dreiecke\); ihr Verlauf ist zwischen A[SDK] \S+ \d+ und A[SDK] \S+ \d+ unterbrochen\.$/);
    expect(h.intro!).not.toMatch(/gemeldet|Stand /);
  });
  it("the A7 in English and Russian: no German place in the description, the Land in the page's language", async () => {
    const en = await head("en", "A7");
    expect(en.title).toBe("A7 Germany: traffic jams, closures, roadworks – ViaFrei");
    expect(en.description).toMatch(/^A7 motorway \(Ellund – Füssen\): /u);
    expect(en.description).not.toMatch(/Musterstadt/);
    expect(en.intro!).toMatch(/^The A7 runs from Musterstadt-Nord 1 (junction|interchange) to /);
    const ru = await head("ru", "A7");
    expect(ru.description).toMatch(/^Автобан A7 \(Ellund – Füssen\): /u);
    // no German word but the table's ends (German names: no exonym in the site's rule)
    expect(ru.description.replace("Ellund – Füssen", "")).not.toMatch(/[A-Za-z]{4,}(?<!ViaFrei)/);
    expect(ru.intro!).toMatch(/^Маршрут автобана A7: /);
  });
  it("the A61 names its break; its description is the evergreen one; the A34 promises no map and has no route sentence", async () => {
    const a61 = await head("de", "A61");
    expect(a61.intro!).toContain("ihr Verlauf ist zwischen AS Beispielort-");
    expect(a61.intro!).toMatch(/^Die A61 führt /);
    // #1310 B2: nothing active changes nothing in the snippet — no "nothing reported", no Stand
    expect(a61.description).toMatch(/^A61\b/);
    expect(a61.description).not.toMatch(/gemeldet|Stand/);
    for (const lang of LIVE_LANGS) {
      const a34 = await head(lang, "A34");
      expect(a34.title, lang).not.toMatch(/Karte|\bmap\b|карт|hart|harita/iu);
      expect(a34.description, lang).not.toMatch(/Karte|\bmap\b|карт|hart|harita/iu);
      expect(a34.intro!, lang).not.toMatch(/Beispielort|km/);
    }
    expect((await head("de", "A34")).intro).toMatch(/^Auf der A34 ist derzeit nichts gemeldet \(Stand \d\d:\d\d\)\.$/);
  });
});
