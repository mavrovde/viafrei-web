/**
 * #945 in the shell:
 *
 *  - AC 3: a sweep over every block the site renders with motorway badges, read from the API mock (`api-mock.ts`: the
 *    contract's recorded answers, no network) in every site language — the motorway index, the motorways near a
 *    place, the busiest motorways and the traffic news: each badge link (`a.shield`) leads to a motorway page of the
 *    site's route map in the block's language, carries its accessible name with the number, and a registered
 *    motorway's badge is never left unlinked (unless a link around it already leads to that road's page);
 *  - the shell's own badge (the hero's Wegweiser) is drawn by the same renderer, linked only for a registered
 *    motorway, and its name is in the site catalogue of every language (AC 4);
 *  - the badge link's look: the class vocabulary carries it, the stylesheet styles hover only and adds no colour
 *    (AC 5's contrast gate is unchanged).
 *
 * Retired with the digest (the site reads viafrei-api alone): the crossings card's junction-centred badge links of
 * #1048/#1032 are no badge of the site any more — the motorway page's related and crossing roads are held by
 * `motorway-around.test.ts` and `motorway-around-parity.test.ts`; the register's equality with the ingest register by
 * `motorway-716.test.ts` ("equals @viafrei/ingest's MOTORWAY_REGISTER in both directions").
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { all, text as nodeText, type El } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { fetchMotorwayIndexFromApi, indexQueryOf } from "../src/blocks/motorway-index.js";
import { motorwayNearFromApi } from "../src/blocks/motorway-near.js";
import { fetchMotorwayTopFromApi } from "../src/blocks/motorway-top.js";
import { newsTrafficFromApi } from "../src/blocks/news-traffic.js";
import { t } from "../src/i18n/index.js";
import { MOTORWAY_REGISTER, motorwayPageAt } from "../src/site/motorways.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, snapshotOf, type ApiMock } from "./api-mock.js";
import { siteCss } from "./site-css.js";

const ROOT = new URL("../../../", import.meta.url);
const read = (p: string): string => readFileSync(new URL(p, ROOT), "utf8");

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});

/** Every block with motorway badges the site renders in one language, from the API mock. */
async function blocks(lang: Lang): Promise<readonly { readonly name: string; readonly html: string }[]> {
  // the recorded description names no Gemeinde: the near block's place is Köln's, as describeLocation names it today
  const loc = snapshotOf<{ data: Record<string, unknown>; meta: unknown }>("describeLocation");
  const gemeinde = { name: "Köln", code: "05315000", inside: true, sourceFamily: "bkg_gvisys", slug: "koeln" };
  // the recorded list was asked with no point: asked around one, its roads carry their distance, as the API answers
  const roads = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways");
  const around = (url: URL) => (url.searchParams.has("at") ? { ...roads, data: (roads?.data ?? []).map((r, i) => ({ ...r, distanceM: 1_000 * (i + 1) })) } : roads);
  const m = createApiMock({
    fields: "all",
    respond: {
      describeLocation: () => ({ status: 200, body: { ...loc, data: { ...loc?.data, gemeinde } } }),
      listMotorways: (url) => ({ status: 200, body: around(url) }),
    },
  });
  mocks.push(m);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
  const near = await motorwayNearFromApi(cache, lang, "pt:50.94,6.96", 25);
  return [
    { name: "index", html: (await fetchMotorwayIndexFromApi(lang, cache, indexQueryOf(new URLSearchParams()))) ?? "" },
    { name: "near", html: near?.status === 200 ? near.html : "" },
    { name: "top", html: (await fetchMotorwayTopFromApi(lang, cache)).html },
    { name: "news", html: await newsTrafficFromApi(lang, { cache }) },
  ];
}

/** Whether a link around the element already leads to `road`'s page (a card that is a link holds a plain badge). */
const insideRoadLink = (e: El, road: string): boolean => {
  for (let p = e.parent; p !== null; p = p.parent) if (p.tag === "a" && motorwayPageAt(p.attrs["href"] ?? "")?.road === road) return true;
  return false;
};

describe("AC 3: every motorway-badge link the site renders leads to a page of the site", () => {
  it("in every language: a registered motorway's page in that language, named with its number; no registered badge unlinked", async () => {
    let links = 0;
    const bad: string[] = [];
    for (const l of LIVE_LANGS)
      for (const b of await blocks(l)) {
        expect(b.html, `${l} ${b.name}: the block rendered`).not.toBe("");
        for (const a of all(b.html, "a.shield")) {
          links += 1;
          const href = a.attrs["href"] ?? "";
          const road = nodeText(a);
          const page = motorwayPageAt(href);
          if (page === null || page.lang !== l || page.road !== road || !MOTORWAY_REGISTER.includes(road)) bad.push(`${l} ${b.name}: ${road} -> ${href}`);
          if (!(a.attrs["aria-label"] ?? "").startsWith(road)) bad.push(`${l} ${b.name}: ${road} unnamed`);
        }
        // and the other way round (AC 1): a registered motorway's badge is a link, or inside one to its page
        for (const s of all(b.html, "span.shield")) {
          const road = nodeText(s);
          if (MOTORWAY_REGISTER.includes(road) && !insideRoadLink(s, road)) bad.push(`${l} ${b.name}: ${road} is not linked`);
        }
      }
    expect(bad).toEqual([]);
    // the sweep read badges at all: a sweep over no link reports clean
    expect(links).toBeGreaterThan(LIVE_LANGS.length * 3);
  }, 120_000);

  it("the judge says no: a badge to another language, to an unregistered road, or unnamed is named", () => {
    const judge = (html: string, l: Lang): string[] =>
      all(html, "a.shield").flatMap((a) => {
        const page = motorwayPageAt(a.attrs["href"] ?? "");
        const road = nodeText(a);
        return [
          ...(page === null || page.lang !== l || page.road !== road || !MOTORWAY_REGISTER.includes(road) ? ["page"] : []),
          ...((a.attrs["aria-label"] ?? "").startsWith(road) ? [] : ["name"]),
        ];
      });
    expect(judge('<a class="shield" href="/en/autobahn/a7" aria-label="A7 – x">A7</a>', "de")).toEqual(["page"]);
    expect(judge('<a class="shield" href="/de/autobahn/a7">A7</a>', "de")).toEqual(["name"]);
    expect(judge('<a class="shield" href="/de/autobahn/a999" aria-label="A999 – x">A999</a>', "de")).toEqual(["page"]);
  });
});

describe("the shell's own badge and its words (AC 4)", () => {
  it("the hero's Wegweiser draws its route badge with the shared renderer, linked only for a registered motorway", () => {
    const src = read("packages/web/src/components/Sign.astro");
    expect(src).toContain("motorwayBadge(esc(road), {");
    expect(src).toContain("href: MOTORWAY_REGISTER.includes(road) ? motorwayPath(lang, road) : null,");
    expect(src).not.toMatch(/<span class="shield/);
  });

  it("every site language names the link, with the number as shown", () => {
    for (const l of LIVE_LANGS) {
      const name = t(l, "sign.badge", { road: "A8" });
      expect(name.startsWith("A8"), `${l}: ${name}`).toBe(true);
      expect(name.length, l).toBeGreaterThan("A8 – ".length);
    }
  });
});

describe("the look (AC 5): hover and focus only, no new colour", () => {
  it("a.shield's rules set no colour, background or border", () => {
    const css = siteCss();
    const rules = [...css.matchAll(/^a\.shield[^{]*\{([^}]*)\}/gm)].map((m) => m[1] ?? "");
    expect(rules.length).toBeGreaterThanOrEqual(2);
    for (const r of rules) expect(r).not.toMatch(/(?:^|;)\s*(?:color|background|border|box-shadow|outline)\s*:/);
  });
});
