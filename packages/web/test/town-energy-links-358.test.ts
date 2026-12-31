/**
 * What leads to the pages on fuel and charging in a town (viafrei-web#358): the cards of the town's page, also when one is
 * refreshed in place, the fuel page's cities, the road links, the sitemaps and robots.txt, each only for a town that has one.
 */
import { all, first, text } from "@viafrei/design/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { energyPageLink } from "../src/features/place/parts.js";
import { cardRefreshRoute } from "../src/lib/card-refresh.js";
import { OBJECT_KINDS } from "../src/lib/page-answer.js";
import { slugCardsFromApi } from "../src/lib/place-api.js";
import { cachedPlaceIndex, clearHeldPlaceIndex } from "../src/lib/place-catalogue.js";
import { clearSitemapApiCache } from "../src/lib/sitemap-api.js";
import { langRoute } from "../src/lib/sitemap-files.js";
import { clearHeldSitemaps } from "../src/lib/sitemap-held.js";
import { CORPUS_DISALLOW } from "../src/site/discovery.js";
import { townEnergyPath } from "../src/site/energy.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { API_BASE, createApiMock, RELEASE_A } from "./api-mock.js";
import { countedCatalogue, TOWN_LISTS } from "./town-energy-api.js";

const TOWNS = [["koeln", "Köln", "05315000"], ["nuernberg", "Nürnberg", "09564000"], ["ohne", "Ohne", null]] as const;
const world = (counted = true) => {
  const mock = createApiMock({ offered: RELEASE_A, fields: "all", respond: { ...TOWN_LISTS, listCatalogue: countedCatalogue(TOWNS, counted) } });
  return { mock, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: mock.fetch, env: {} }) };
};
const hrefs = (html: string, card: string): readonly (string | undefined)[] => all(html, `#pcard-${card} .pcard__note a`).map((a) => a.attrs["href"]).filter((h) => h?.startsWith("/de/place/"));
beforeEach(() => clearHeldPlaceIndex());

describe("the cards of a town's page", () => {
  const cards = async (slug: string, counted = true): Promise<string> => {
    const { cache } = world(counted);
    await cachedPlaceIndex(cache, 2000);
    const r = await slugCardsFromApi("de", slug, { cache, index: cache, timeoutMs: 2000 });
    if (r.kind !== "place") throw new Error(r.kind);
    return r.place.html;
  };
  it("lead to the page of their kind, and to none in a town we know no station of, or whose towns nobody has counted", async () => {
    const koeln = await cards("koeln");
    expect([hrefs(koeln, "fuel"), hrefs(koeln, "charging")]).toEqual([["/de/place/koeln/fuel"], ["/de/place/koeln/charging"]]);
    const nuernberg = await cards("nuernberg");
    expect([hrefs(nuernberg, "fuel"), hrefs(nuernberg, "charging")]).toEqual([[], ["/de/place/nuernberg/charging"]]);
    const uncounted = await cards("koeln", false);
    expect([hrefs(uncounted, "fuel"), hrefs(uncounted, "charging")]).toEqual([[], []]);
  });
  it("keep the link when the card is refreshed in place", async () => {
    const { cache } = world();
    await cachedPlaceIndex(cache, 2000);
    const ask = (towns: boolean) => cardRefreshRoute(new Request("https://viafrei.de/fragment/card?place=koeln&card=charging&lang=de"), { cache, timeoutMs: 2000, ...(towns ? { towns: cache } : {}) });
    expect(hrefs(await (await ask(true)).text(), "charging")).toEqual(["/de/place/koeln/charging"]);
    expect(hrefs(await (await ask(false)).text(), "charging")).toEqual([]);
  });
  it("the link names the town in every language, and stands on no card of a point", () => {
    for (const lang of LIVE_LANGS) {
      const link = first(energyPageLink("charging", { lang, label: "Köln", slug: "koeln", energy: ["charging"] }), "a")!;
      expect(link.attrs["href"]).toBe(townEnergyPath("charging", lang, "koeln"));
      expect(text(link)).toContain("Köln");
    }
    expect(energyPageLink("fuel", { lang: "de", label: "Köln", slug: null, energy: ["fuel"] })).toBe("");
    expect(energyPageLink("fuel", { lang: "de", label: "Köln", slug: "koeln" })).toBe("");
  });
});

describe("the sitemaps", () => {
  const read = async (kind: "town-fuel" | "town-charging", counted: boolean | null = true): Promise<Response> => {
    const { mock } = counted === null ? { mock: { fetch: () => Promise.reject(new Error("down")) } } : world(counted);
    clearHeldSitemaps();
    clearSitemapApiCache();
    vi.stubGlobal("fetch", mock.fetch);
    vi.stubEnv("VIAFREI_API_URL", API_BASE);
    try {
      return await langRoute(kind)({ params: { lang: "de" }, request: new Request(`https://viafrei.de/sitemap-${kind}-de.xml`) } as never);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  };
  it("name the towns with a known station or site alone, and no file while nobody has counted them", async () => {
    const names = async (kind: "town-fuel" | "town-charging") => all(await (await read(kind)).text(), "loc").map(text);
    expect(await names("town-fuel")).toEqual(["https://viafrei.de/de/place/koeln/fuel"]);
    expect(await names("town-charging")).toEqual(["https://viafrei.de/de/place/koeln/charging", "https://viafrei.de/de/place/nuernberg/charging"]);
    expect((await read("town-fuel", false)).status).toBe(503);
    expect((await read("town-charging", null)).status).toBe(503);
  });
});

describe("the addresses", () => {
  it("the pages on fuel are closed to whoever collects texts, those on charging are not", () => {
    expect(CORPUS_DISALLOW).toContain("/*/place/*/fuel");
    expect(CORPUS_DISALLOW.join(" ")).not.toContain("charging");
  });
  it("each kind has its one address, and none for a slug that is no town's", () => {
    expect(OBJECT_KINDS.townFuel.path("de", { slug: "koeln" })).toBe("/de/place/koeln/fuel");
    expect(OBJECT_KINDS.townCharging.path("en", { slug: "koeln" })).toBe("/en/place/koeln/charging");
    expect(OBJECT_KINDS.townFuel.path("de", { slug: "Köln" })).toBeNull();
  });
});
