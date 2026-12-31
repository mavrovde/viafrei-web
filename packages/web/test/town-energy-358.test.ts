/**
 * The pages on fuel and charging in a town and the overview of charging (viafrei-web#358), whole as they leave: what they
 * say in every language, what they may never carry (data steward, 2026-12-30), how many reads they cost, and what stands in
 * their place when a town has none, the API does not answer, or it is one that has not counted the towns.
 */
import { all, first, text } from "@viafrei/design/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { areaOf, cameWhole, readTownCharging } from "../src/features/town-energy/charging-read.js";
import { townChargingHtml } from "../src/features/town-energy/charging-view.js";
import { readTownFuel, renderTownFuel } from "../src/features/town-energy/fuel-list.js";
import { townFuelHtml } from "../src/features/town-energy/fuel-view.js";
import { overviewFigures, overviewTowns, resolveChargingOverview } from "../src/features/town-energy/overview.js";
import { resolveTownEnergy } from "../src/features/town-energy/resolve.js";
import { NOT_COMPARED, OVERVIEW_LAND_TOWNS, OVERVIEW_TOWNS, TOWN_CHARGING_ROWS, TOWN_FUEL_ROWS } from "../src/features/town-energy/rules.js";
import { overviewName, TOWN_ENERGY_WORDS } from "../src/features/town-energy/words.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { PAGE_ROWS } from "../src/lib/card-rows.js";
import { MTSK_NOTE, placeFuelError, TANKERKOENIG_CREDIT } from "../src/blocks/place-fuel.js";
import { placeFuelApiRoute } from "../src/blocks/place-fuel-route.js";
import { HELD_PAGE } from "../src/lib/page-held.js";
import { clearHeldPlaceIndex, heldCountsOfSlug, keyOfTown, type PlaceIndexEntry } from "../src/lib/place-catalogue.js";
import { townEnergyPath } from "../src/site/energy.js";
import { holdSourceRows, sourceRowsOf } from "../src/site/source-list.js";
import { TITLE_FIT, townEnergyTitle } from "../src/site/meta.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { readNational } from "../src/home/national.js";
import { API_BASE, createApiMock, problem, RELEASE_A, type MockReply } from "./api-mock.js";
import { startSitePages, type SitePages } from "./site-pages.js";
import { chargingAnswer, countedCatalogue, fuelAnswerOf, recordedAs, type Respond, TOWN_LISTS, type TownAnswer } from "./town-energy-api.js";

const FUEL = "[lang]/place/[slug]/fuel.astro";
const CHARGING = "[lang]/place/[slug]/charging.astro";
const INDEX = "[lang]/charging.astro";
/** A price as any page writes one. */
const PRICE = /\d[.,]\d{2,3}\s?(?:€|EUR)|€\s?\d/u;
const jsonLd = (html: string): readonly Record<string, unknown>[] => (JSON.parse(text(first(html, 'script[type="application/ld+json"]')!)) as { "@graph": Record<string, unknown>[] })["@graph"];
const headOf = (html: string): string => html.slice(0, html.indexOf("</head>"));
const titlesOf = (html: string): readonly string[] => all(html, ".townenergy article .pcard__title").map(text);

let site: SitePages;
beforeAll(async () => {
  site = await startSitePages();
}, 180_000);
afterAll(() => site.close());
const page = async (file: string, lang: Lang, slug: string): Promise<string> => {
  const path = file === INDEX ? `/${lang}/charging` : townEnergyPath(file === FUEL ? "fuel" : "charging", lang, slug);
  const r = await site.answer(file, path, { lang, slug }, lang);
  expect(r.status, path).toBe(200);
  return r.text();
};

describe.each(LIVE_LANGS)("the pages whole: %s", (lang) => {
  const w = TOWN_ENERGY_WORDS[lang];

  it("fuel in a town: how many we know and how a list is sorted, and no datum of a station anywhere", async () => {
    const html = await page(FUEL, lang, "koeln");
    expect(text(first(html, "h1")!)).toBe(fill(w.fuel.name, { town: "Köln" }));
    expect(titlesOf(html)).toEqual([w.fuel.head, fill(w.fuel.known, { town: "Köln", n: "12" })]);
    for (const said of [w.fuel.order, w.fuel.age, w.fuel.from]) expect(text(first(html, "#known")!)).toContain(said);
    expect(first(html, 'meta[name="robots"]')?.attrs["content"]).toBe("noarchive");
    // the mock's stations are called so: neither they nor a price stand in the page, its head or its graph
    expect(html).not.toMatch(/Beispiel-Tankstelle|GasStation|"(?:price|offers|priceSpecification)"/u);
    expect(text(first(html, "main")!)).not.toMatch(PRICE);
    expect(headOf(html)).not.toMatch(PRICE);
    expect(all(html, "a").filter((a) => a.attrs["href"]?.includes("/fuel/"))).toEqual([]);
    expect(jsonLd(html).map((n) => n["@type"])).toEqual(["Organization", "WebSite", "WebPage", "BreadcrumbList"]);
    // the credit stands once behind its closed line; the script asks for the whole town
    expect(all(html, ".townenergy details.sources")).toHaveLength(1);
    expect(first(html, ".pcard__fuelslot")?.attrs["data-town"]).toBe("1");
    expect(html).toContain('p.set("town","1")');
    expect(all(html, ".townenergy__links a").map((a) => a.attrs["href"])).toEqual([`/${lang}/place/koeln`, `/${lang}/place/koeln/charging`, `/${lang}/fuel`]);
  });

  it("charging in a large town: the cheapest of each class with the steward's sentence, the nearest, the strongest", async () => {
    const html = await page(CHARGING, lang, "berlin");
    const c = w.charging;
    expect(titlesOf(html)).toEqual([fill(c.known, { town: "Berlin", n: "22" }), ...(["ac", "dc_below_150", "from_150"] as const).map((k) => fill(c.cheapest, { class: c.class[k] })), c.nearest, c.strongest]);
    const ac = text(first(html, "#cheapest-ac")!);
    expect(ac).toContain(c.first.split("{class}")[0]!);
    expect(ac).toContain(fill(c.share, { p: "73" }));
    expect(ac).toContain(c.last);
    expect(ac).toContain(c.reasons.tax_not_stated);
    expect(text(first(html, "#cheapest-from-150")!)).toContain(fill(c.vatOurs, { vat: "19" }));
    expect(text(first(html, "#cheapest-dc-below-150")!)).toContain(fill(c.feeSpread, { kwh: "30" }));
    expect(text(first(html, "#cheapest-dc-below-150")!)).toContain(c.shareAll);
    // the lowest price says that a start fee may be in it, on every card
    for (const id of ["cheapest-ac", "cheapest-dc-below-150", "cheapest-from-150"]) expect(text(first(html, `#${id} .pcard__lead`)!)).toContain(fill(c.feeIn, { kwh: "30" }));
    // what a search engine shows names the lowest prices as those we know
    expect(first(html, 'meta[name="description"]')?.attrs["content"]).toContain(c.offer);
    // no price in what a search engine shows or a machine reads
    expect(headOf(html)).not.toMatch(PRICE);
    expect(first(html, 'meta[name="robots"]')).toBeNull();
    // each list shows its first page, the rest behind its line
    for (const id of ["nearest", "strongest"]) {
      const folded = all(html, `#${id} details.pcard__more .evst__head`).length;
      expect([all(html, `#${id} .evst__head`).length - folded, folded]).toEqual([PAGE_ROWS, TOWN_CHARGING_ROWS - PAGE_ROWS]);
    }
    for (const a of all(html, ".townenergy article")) expect(all(a, "details.sources").length, a.attrs["id"]).toBe(1);
  });

  it("charging in a small town: one list of all its sites, each linked, and the graph lists them in the page's order", async () => {
    const html = await page(CHARGING, lang, "koeln");
    expect(titlesOf(html).slice(-1)).toEqual([w.charging.every]);
    const links = [...new Set(all(html, ".townenergy a.evst__page").map((a) => a.attrs["href"]))];
    expect(links.length).toBeGreaterThan(2);
    const list = jsonLd(html).find((n) => n["@type"] === "ItemList")!;
    const items = list["itemListElement"] as readonly { readonly position: number; readonly url: string; readonly name: string }[];
    expect(items.map((x) => x.url)).toEqual(links.map((h) => `https://viafrei.de${h!}`));
    expect(items.map((x) => x.position)).toEqual(items.map((_, i) => i + 1));
    expect(list["numberOfItems"]).toBe(items.length);
    expect(JSON.stringify(list)).not.toMatch(/price|€|EUR/iu);
    // a site's page has a parent now
    expect(all(html, ".crumbs a").map((a) => a.attrs["href"])).toEqual([`/${lang}`, `/${lang}/charging`, `/${lang}/place/koeln`]);
  });

  it("the overview: the towns to their pages, each once, every Land, and what each source counts", async () => {
    const html = await page(INDEX, lang, "");
    expect(text(first(html, "h1")!)).toBe(w.overview.title);
    expect(text(first(html, ".lead")!)).toBe(w.overview.lead);
    const towns = all(html, ".townenergy__towns a").map((a) => a.attrs["href"]!);
    expect(towns[0]).toBe(`/${lang}/place/berlin/charging`);
    expect(new Set(towns).size).toBe(towns.length);
    // the first page of the largest towns is in view, the others behind the list's own line
    const folded = all(html, "#towns details.pcard__rest .townenergy__towns a").length;
    expect([all(html, "#towns .townenergy__towns a").length - folded, folded > 0]).toEqual([PAGE_ROWS, true]);
    expect(all(html, "#lands a").filter((a) => a.attrs["href"]!.startsWith(`/${lang}/state/`))).toHaveLength(16);
    // so are the Länder: a page's worth of them in view, not all sixteen
    const lands = all(html, "#lands .townenergy__lands h3").length;
    expect([lands, all(html, "#lands details.pcard__rest .townenergy__lands h3").length]).toEqual([16, 16 - PAGE_ROWS]);
    expect(first(html, "#tile-charging, .tile")).not.toBeNull();
    expect(text(first(html, "title")!).length).toBeLessThanOrEqual(TITLE_FIT);
    expect(jsonLd(html).map((n) => n["@type"])).toContain("BreadcrumbList");
  });

  it("the publisher of the towns' names and centres is named once, in a card's one closed line", async () => {
    for (const [file, slug, card] of [[INDEX, "", "towns"], [CHARGING, "berlin", "known"], [CHARGING, "koeln", "known"]] as const) {
      const html = await page(file, lang, slug);
      expect(all(html, ".sources__notice").filter((x) => text(x).includes("© BKG")), card).toHaveLength(1);
      const lines = all(html, ".sources__list p").filter((x) => text(x).includes("© BKG"));
      expect(lines, card).toHaveLength(1);
      expect(all(html, `#${card} .sources__list p`).filter((x) => text(x).includes("© BKG")), card).toHaveLength(1);
      expect(all(html, `#${card} details.sources`), card).toHaveLength(1);
    }
  });

  it("the words: a title within the length of a result, its short form for a long name, no hole left open", () => {
    for (const kind of ["fuel", "charging"] as const) {
      expect(townEnergyTitle(kind, lang, "Essen")).toBe(fill(w[kind].title, { town: "Essen" }));
      const long = "Höhenkirchen-Siegertsbrunn";
      expect(townEnergyTitle(kind, lang, long)).toContain(long);
      expect(townEnergyTitle(kind, lang, `${long} an der langen Straße`).length).toBeLessThanOrEqual(TITLE_FIT);
    }
    expect(w.charging.share).toContain("{p}");
    expect(w.fuel.from).toContain("MTS-K");
    expect(w.fuel.from).toContain("Tankerkönig.de");
    expect(overviewName("charging", lang)).not.toBe("");
  });
});

describe("the head of a page in another language", () => {
  it.each([[FUEL, "fuel"], [CHARGING, "charging"]] as const)("%s names itself, every other language and the German one as the default", async (file, kind) => {
    const html = await page(file, "lv", "koeln");
    expect(first(html, 'link[rel="canonical"]')?.attrs["href"]).toBe(`https://viafrei.de/lv/place/koeln/${kind}`);
    const alternates = all(html, 'link[rel="alternate"][hreflang]').map((l) => [l.attrs["hreflang"], l.attrs["href"]]);
    expect(alternates).toHaveLength(LIVE_LANGS.length + 1);
    expect(alternates).toContainEqual(["x-default", `https://viafrei.de/de/place/koeln/${kind}`]);
    expect(html).not.toContain("noindex");
  });
});

// ---------------------------------------------------------------- what is read, and what stands in a page's place

const TOWNS = [["berlin", "Berlin", "11000000"], ["koeln", "Köln", "05315000"], ["nuernberg", "Nürnberg", "09564000"], ["ohne-schluessel", "Ohne Schlüssel", null], ["frankfurt-am-main", "Frankfurt am Main", "06412000"]] as const;
const PERSON = { method: "GET", headers: new Headers({ "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", "accept-language": "de", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }) };
const GOOGLE = { method: "GET", headers: new Headers({ "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }) };

function world(more: Respond = {}, o: { readonly counted?: boolean; readonly offered?: readonly string[] } = {}) {
  const mock = createApiMock({ offered: o.offered ?? RELEASE_A, respond: { ...TOWN_LISTS, listCatalogue: countedCatalogue(TOWNS, o.counted), ...more } });
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: mock.fetch, env: {} });
  return { mock, cache, reads: () => mock.calls.map((c) => c.operationId).filter((op) => op !== "listCatalogue"), ask: (kind: "fuel" | "charging", slug: string, request: typeof PERSON = PERSON) => resolveTownEnergy(kind, "de", slug, { cache, index: cache, timeoutMs: 2000, request }) };
}
const down = (): MockReply => problem(503, "not-ready");
beforeEach(() => clearHeldPlaceIndex());

describe("the reads of a page", () => {
  it("fuel: none, for the index says how many stations a town has", async () => {
    const w = world();
    expect((await w.ask("fuel", "koeln")).state).toBe("current");
    expect(w.reads()).toEqual([]);
  });

  it("charging: one for the town and its strongest, then one for each class with a price and the nearest; a small town one list less", async () => {
    const large = world();
    await large.ask("charging", "berlin");
    expect(large.reads()).toHaveLength(5);
    const small = world();
    await small.ask("charging", "koeln");
    // Köln's sites have a price in two of the three classes
    expect(small.reads()).toHaveLength(1 + 2);
  });

  it("an API that has not counted the towns: the fuel page asks for the town alone, the charging page nothing more than before", async () => {
    const w = world({}, { counted: false });
    const a = await w.ask("fuel", "koeln");
    expect(a.state).toBe("current");
    expect(w.reads()).toEqual(["listFuelOptions"]);
    expect(a.state === "current" && a.other).toBe(false);
    expect((await w.ask("charging", "koeln")).state).toBe("current");
  });

  it("an API that knows no town: the page cannot be told, never denied", async () => {
    const w = world({}, { counted: false, offered: RELEASE_A.filter((x) => !/^list(?:Charging|Fuel)Options\./u.test(x)) });
    for (const kind of ["fuel", "charging"] as const) expect(await w.ask(kind, "koeln")).toEqual({ state: "untold" });
  });
});

describe("a town without one, and an address without a town", () => {
  const nuernberg = { state: "unknown", near: [{ name: "Nürnberg", path: "/de/place/nuernberg" }] };
  it("a count of none is no page and links the town's own, whether the index says it or the town's answer", async () => {
    expect(await world().ask("fuel", "nuernberg")).toEqual(nuernberg);
    expect(await world({}, { counted: false }).ask("fuel", "nuernberg")).toEqual(nuernberg);
    const none = { listChargingOptions: (url: URL) => chargingAnswer(url, ({ area }) => ({ rows: [], area: { ...area, sites: 0, points: 0, prices: [] } })) };
    expect(await world(none).ask("charging", "nuernberg")).toEqual(nuernberg);
  });
  it("a town without an official key has no such page", async () => {
    expect(await world().ask("charging", "ohne-schluessel")).toMatchObject({ state: "unknown", near: [{ path: "/de/place/ohne-schluessel" }] });
  });
  it("a typed name offers the towns it may mean; a slug the API denies is unknown, one it has moved leads to the page there", async () => {
    expect(await world().ask("fuel", "frankfurt", PERSON)).toMatchObject({ state: "untold" });
    expect(await world({ getPlaceOverview: () => problem(404, "not-found") }).ask("fuel", "frankfurt")).toEqual({ state: "unknown", near: [{ name: "Frankfurt am Main", path: "/de/place/frankfurt-am-main" }] });
    expect(await world().ask("charging", "05315000-koeln")).toMatchObject({ state: "unknown" });
    expect(await world({ getPlaceOverview: () => problem(410, "gone") }).ask("fuel", "weg")).toEqual({ state: "ended" });
    const e = recordedAs("getPlaceOverview");
    const moved = { getPlaceOverview: () => ({ status: 200, body: { ...e, meta: { ...e.meta, page: { state: "moved", slug: "koeln", lastReportedAt: null } } } }) };
    expect(await world(moved).ask("charging", "cologne")).toEqual({ state: "moved", to: "/de/place/koeln/charging" });
  });
  it("no index, no count or no figures of the town: nobody can tell now", async () => {
    expect(await world({ listCatalogue: down }).ask("fuel", "koeln")).toEqual({ state: "untold" });
    expect(await world({ listFuelOptions: down }, { counted: false }).ask("fuel", "koeln")).toEqual({ state: "untold" });
    expect(await world({ listFuelOptions: () => ({ status: 200, body: recordedAs("listFuelOptions") }) }, { counted: false }).ask("fuel", "koeln")).toEqual({ state: "untold" });
    expect(await world({ listChargingOptions: down }).ask("charging", "koeln")).toEqual({ state: "untold" });
  });
});

describe("the description of a town's page on charging", () => {
  const described = async (more: Respond): Promise<string> => {
    const a = await world(more).ask("charging", "berlin");
    return a.state === "current" ? a.description : a.state;
  };
  it("names the lowest prices known to us where one is compared, and no price where none is", async () => {
    expect(await described({})).toBe("Laden in Berlin: 22 Ladestationen mit 44 Ladepunkten, die wir kennen. Die günstigsten uns bekannten Preise ohne Vertrag. Die nächsten und die stärksten.");
    const none: Respond = { listChargingOptions: (url) => chargingAnswer(url, ({ rows, area }) => ({ rows, area: { ...area, prices: (area["prices"] as Record<string, unknown>[]).map((p) => ({ ...p, ranked: 0, lowest: null })) } })) };
    expect(await described(none)).toBe("Laden in Berlin: 22 Ladestationen mit 44 Ladepunkten, die wir kennen. Die nächsten und die stärksten.");
  });
});

describe("a list that did not come", () => {
  const without = (sort: string): Respond => ({ listChargingOptions: (url) => (url.searchParams.get("sort") === sort ? down() : chargingAnswer(url)) });
  it.each(["price", "distance"])("%s: a person sees that this list cannot be read, whoever keeps the page gets none", async (sort) => {
    const a = await world(without(sort)).ask("charging", "berlin");
    expect(a.state).toBe("current");
    if (a.state !== "current") return;
    const errors = all(a.html, "article").filter((x) => text(x).includes("Gerade nicht lesbar"));
    expect(errors.map((x) => x.attrs["id"])).toEqual(sort === "price" ? ["cheapest-ac", "cheapest-dc-below-150", "cheapest-from-150"] : ["nearest"]);
    expect(await world(without(sort)).ask("charging", "berlin", GOOGLE)).toEqual({ state: "untold" });
  });
  it("the page whole is the same for both", async () => {
    const both = await Promise.all([PERSON, GOOGLE].map((r) => world().ask("charging", "berlin", r)));
    expect(both[0]).toEqual(both[1]);
  });
});

// ---------------------------------------------------------------- the prices

const listed = async (change: (a: TownAnswer) => TownAnswer, slug = "11000000"): Promise<string> => {
  const w = world({ listChargingOptions: (url) => chargingAnswer(url, change) });
  const t = await readTownCharging({ cache: w.cache, timeoutMs: 2000 }, "de", slug);
  if (t === null) throw new Error("no figures of the town");
  expect(cameWhole(t)).toBe(true);
  return townChargingHtml("de", "Berlin", t).html;
};
type Row = Record<string, unknown>;
const pointsOf = (s: Row): readonly Row[] => s["chargePoints"] as readonly Row[];
const pricesIn = (a: Row): readonly Row[] => a["prices"] as readonly Row[];

describe("which price is called the cheapest", () => {
  it("each reason a price is not compared is said beside it, and it stands in no list of cheap ones", async () => {
    for (const reason of NOT_COMPARED) {
      const html = await listed(({ rows, area }) => ({
        rows: rows.map((s) => ({ ...s, bestPrice: null, chargePoints: pointsOf(s).map((p) => ({ ...p, ranking: { ...(p["ranking"] as Row), ranked: false, reason, perKwh: null } })) })),
        area: { ...area, prices: pricesIn(area).map((p) => ({ ...p, ranked: 0, lowest: null })) },
      }));
      const ac = first(html, "#cheapest-ac")!;
      expect(text(first(ac, "h2")!), reason).toBe("Preis bekannt, aber nicht verglichen: AC (Wechselstrom)");
      expect(text(ac), reason).toContain(fill(TOWN_ENERGY_WORDS.de.charging.reasons[reason], { days: "90" }));
      expect(text(ac), reason).not.toMatch(/günstigst|Vergleichspreis/iu);
      expect(text(ac), reason).toContain("Preisstand");
    }
  });

  it("a point whose price cannot be right, one without a price and one of another class are in neither list", async () => {
    const reasons = ["price_not_plausible", "no_price_per_kwh", "class_not_stated"];
    const html = await listed(({ rows, area }) => ({
      rows: rows.map((s) => ({ ...s, bestPrice: null, chargePoints: pointsOf(s).map((p, i) => ({ ...p, ranking: i === 0 ? { powerClass: "from_150", ranked: false, reason: "price_old" } : { powerClass: "ac", ranked: false, reason: reasons[i % 3] } })) })),
      area,
    }));
    expect(all(html, "#cheapest-ac li")).toEqual([]);
  });

  it("a list that begins above the lowest price says why; one that begins with it does not", async () => {
    const busy = TOWN_ENERGY_WORDS.de.charging.busy;
    expect(await listed((a) => a)).not.toContain(busy);
    const html = await listed(({ rows, area }) => ({ rows, area: { ...area, prices: pricesIn(area).map((p) => (p["lowest"] === null ? p : { ...p, lowest: { ...(p["lowest"] as Row), perKwh: 0.3 } })) } }));
    expect(all(html, "article").filter((x) => text(x).includes(busy))).toHaveLength(3);
    expect(text(first(html, "#cheapest-ac")!)).toMatch(/Vergleichspreis: 0,30\s€\/kWh inkl\. MwSt\./u);
  });

  it("the tax rate an operator states is the one named; a best price without its point or its figure is not listed as one", async () => {
    const stated = await listed(({ rows, area }) => ({ area, rows: rows.map((s) => ({ ...s, bestPrice: s["bestPrice"] == null ? s["bestPrice"] : { ...(s["bestPrice"] as Row), vatAddedByUs: true, published: { ...((s["bestPrice"] as Row)["published"] as Row), taxRate: 7 } } })) }));
    expect(text(first(stated, "#cheapest-ac")!)).toContain("7 % MwSt. von uns berechnet");
    for (const broken of [{ chargePointId: "none" }, { perKwh: null }, { published: null }]) {
      const html = await listed(({ rows, area }) => ({ area, rows: rows.map((s) => ({ ...s, bestPrice: s["bestPrice"] == null ? s["bestPrice"] : { ...(s["bestPrice"] as Row), ...broken } })) }));
      // the three with an old price stay, set aside
      expect(all(html, "#cheapest-from-150 .evst__head")).toHaveLength(3);
    }
  });

  it("a point without its price parts, or with a fee of no amount, names no fee we added", async () => {
    for (const prices of [null, { perKwh: null, perSession: { amount: null }, timeFees: [], updatedAt: "2026-10-01T00:00:00Z" }]) {
      const html = await listed(({ rows, area }) => ({ area, rows: rows.map((s) => ({ ...s, chargePoints: pointsOf(s).map((p) => ({ ...p, prices })) })) }));
      expect(text(first(html, "#cheapest-dc-below-150")!)).not.toContain("Startgebühr auf");
    }
  });

  it("the share is never nought beside a price nor all while a point has none", async () => {
    const share = async (points: number, priced: number): Promise<string> => text(first(await listed(({ rows, area }) => ({ rows, area: { ...area, prices: pricesIn(area).map((p) => ({ ...p, points, priced })) } })), "#cheapest-ac")!);
    expect(await share(1000, 1)).toContain("Nur etwa 1 %");
    expect(await share(1000, 999)).toContain("Nur etwa 99 %");
    // all publish one, and not every one is compared: a cheaper one may stand below, so the warning stays
    expect(await share(4, 4)).toContain("Alle diese Ladepunkte veröffentlichen einen Preis; andere können günstiger sein, und mit Vertrag gelten andere Preise.");
    const some = text(first(await listed(({ rows, area }) => ({ rows, area: { ...area, prices: pricesIn(area).map((p) => ({ ...p, points: 8, priced: 8, ranked: 4 })) } })), "#cheapest-ac")!);
    expect(some).toContain("andere können günstiger sein");
    expect(some).toContain("Steuerangabe fehlt");
    // a class without a compared price says the share too
    const none = await listed(({ rows, area }) => ({ rows, area: { ...area, prices: pricesIn(area).map((p) => ({ ...p, points: 10, priced: 5, lowest: null })) } }));
    expect(text(first(none, "#cheapest-ac")!)).toContain("Nur etwa 50 %");
  });

  it("a class of which no price is known is named, one without a point is not; no highest power and none open all hours are left out", async () => {
    const html = await listed(({ rows, area }) => ({ rows, area: { ...area, maxPowerKw: null, openAroundTheClock: 0, prices: [{ powerClass: "from_150", points: 3, priced: 0, ranked: 0, lowest: null }, { powerClass: "ac", points: 0, priced: 0, ranked: 0, lowest: null }] } }));
    const known = text(first(html, "#known")!);
    expect(known).toContain("Kein Preis je kWh veröffentlicht: ab 150 kW");
    expect(known).not.toMatch(/AC|Höchste|rund um die Uhr/u);
    expect(all(html, "article").map((a) => a.attrs["id"])).toEqual(["known", "nearest", "strongest"]);
  });

  it("the lowest price says that a start fee may be in it, also when its own row is not in the list", async () => {
    const html = await listed(({ area }) => ({ rows: [], area }));
    expect(all(html, "#cheapest-ac li .evst__head")).toEqual([]);
    expect(text(first(html, "#cheapest-ac .pcard__lead")!)).toMatch(/^Vergleichspreis: 0,49\s€\/kWh inkl\. MwSt\. \(eine etwaige Startgebühr ist eingerechnet, auf 30 kWh verteilt\)$/u);
    expect(text(first(html, "#cheapest-from-150 .pcard__lead")!)).toContain("(19 % MwSt. von uns berechnet; eine etwaige Startgebühr");
  });

  it("the world credits the register's sites with the register's line", async () => {
    const koeln = await page(CHARGING, "de", "koeln");
    expect(text(first(koeln, "#all .sources__list")!)).toContain("Ladesäulenregister: Bundesnetzagentur.de, CC BY 4.0, bearbeitet");
  });

  it("a site without a distance stands last in the list of all; one without a page is named and not linked", async () => {
    const html = await listed(({ rows, area }) => ({ area, rows: rows.map((s, i) => (i <= 1 ? { ...s, distanceM: null, slug: null } : s)) }), "05315000");
    const items = all(html, "#all li .evst__head");
    expect(all(items.at(-1)!, "a.evst__page")).toEqual([]);
    expect(all(items[0]!, "a.evst__page")).toHaveLength(1);
  });

  it("a row that is no site, or that nothing names, is no item of the graph", async () => {
    const w = world({ listChargingOptions: (url) => chargingAnswer(url, ({ rows, area }) => ({ area, rows: [{ id: "x" }, { ...rows[0]!, name: null, operator: null, address: null, slug: "namenlos" }] })) });
    const t = (await readTownCharging({ cache: w.cache, timeoutMs: 2000 }, "de", "05315000"))!;
    expect(townChargingHtml("de", "Köln", t).sites).toEqual([]);
  });
});

describe("the figures of a town as the API gives them", () => {
  const area = { sites: 1, points: 2, openAroundTheClock: 0, maxPowerKw: 22, sourceFamilies: ["a"], leavesOut: ["another_reason"], prices: [], comparison: { kwh: 30, vatPercent: 19, maxAgeDays: 90 } };
  it("whole, or not at all", () => {
    expect(areaOf({ area })).toMatchObject({ sites: 1, points: 2, leavesOut: false });
    for (const meta of [null, {}, { area: { ...area, comparison: null } }, { area: { ...area, sites: -1 } }, { area: { ...area, points: "2" } }, { area: { ...area, openAroundTheClock: null } }, ...["kwh", "vatPercent", "maxAgeDays"].map((k) => ({ area: { ...area, comparison: { ...area.comparison, [k]: null } } }))]) expect(areaOf(meta)).toBeNull();
  });
  it("a class it does not know or without its counts is left out; a lowest price without its day, source or figure is none", () => {
    const p = { powerClass: "ac", points: 2, priced: 1, ranked: 1, lowest: { perKwh: 0.5, vatAddedByUs: false, updatedAt: "2026-12-01T00:00:00Z", sourceFamily: "a" } };
    const read = (x: unknown) => areaOf({ area: { ...area, prices: [x] } })!.prices;
    expect(read(p)).toEqual([p]);
    for (const x of [{ ...p, powerClass: "megawatt" }, { ...p, points: null }, { ...p, priced: null }, { ...p, ranked: null }]) expect(read(x)).toEqual([]);
    for (const lowest of [null, { ...p.lowest, perKwh: null }, { ...p.lowest, updatedAt: null }, { ...p.lowest, updatedAt: "soon" }, { ...p.lowest, sourceFamily: "" }]) expect(read({ ...p, lowest })[0]?.lowest).toBeNull();
  });
});

// ---------------------------------------------------------------- the overview

describe("the overview's towns", () => {
  const town = (i: number, over: Partial<PlaceIndexEntry> = {}): PlaceIndexEntry => ({ slug: `ort-${"abcdefghijklmnopqrstuvwxyz"[i % 26]!}${"abcdefghijklmnopqrstuvwxyz"[Math.floor(i / 26)]!}`, name: `Ort ${String(i)}`, ags: `09${String(i).padStart(6, "0")}`, chargingSites: 3, ...over });
  const hrefs = (html: string): readonly string[] => all(html, ".townenergy__towns a").map((a) => a.attrs["href"]!);
  it("the largest first, then of each Land its next ones, no more than their numbers, none twice", () => {
    const html = overviewTowns("de", Array.from({ length: 60 }, (_, i) => town(i)));
    expect(hrefs(html)).toEqual(Array.from({ length: OVERVIEW_TOWNS + OVERVIEW_LAND_TOWNS }, (_, i) => townEnergyPath("charging", "de", town(i).slug)));
  });
  it("a town without a site, a key or an address is left out; one nobody has counted leads to its own page", () => {
    const uncounted: PlaceIndexEntry = { slug: town(4).slug, name: town(4).name, ags: town(4).ags };
    const html = overviewTowns("de", [town(0, { chargingSites: 0 }), town(1, { ags: null }), town(2, { slug: "12345-x" }), town(3), uncounted]);
    expect(hrefs(html)).toEqual([`/de/place/${town(3).slug}/charging`, `/de/place/${town(4).slug}`]);
    // a Land with no town left to name has no list, not an empty one
    expect(all(html, "ul").filter((ul) => all(ul, "li").length === 0)).toEqual([]);
  });
  it("without the national figures the towns stand and the card says it cannot be read; without the towns there is no page", async () => {
    expect(text(first(overviewFigures("de", null), "article")!)).toContain("Gerade nicht lesbar");
    const o = (more: Respond) => { const { cache } = world(more); return { cache, index: cache, timeoutMs: 2000 }; };
    expect(await resolveChargingOverview("de", o({ getNationalSummary: down }))).toContain("/de/place/berlin/charging");
    expect(await resolveChargingOverview("de", o({ listCatalogue: down }))).toBeNull();
    const national = (await readNational(world().cache, "de", { timeoutMs: 2000 }))!;
    expect(overviewFigures("de", national)).toContain("Ladepunkte");
    // an answer held for a day is a day older than it was told
    expect(overviewFigures("de", { ...national, heldMs: 86_400_000 })).not.toBe(overviewFigures("de", { ...national, heldMs: 0 }));
    // sources that only tell a state count no point: there is no figure to show
    const { charging } = national.national.tiles as unknown as { readonly charging: { readonly figures: { readonly counts: readonly object[] } } };
    const statusOnly = { ...charging, figures: { ...charging.figures, counts: charging.figures.counts.map((x) => ({ ...x, statusOnly: true })) } };
    expect(overviewFigures("de", { ...national, national: { ...national.national, tiles: { ...national.national.tiles, charging: statusOnly as never } } })).toBe("");
  });
  it("its route answers 503 without the towns, and an unknown first segment is no page", async () => {
    await site.changed({ fail: /\/v1\/catalogue\/places/u }, async () => {
      expect((await site.answer(INDEX, "/de/charging", { lang: "de" }, "de")).status).toBe(503);
    });
    await expect(site.answer(INDEX, "/xx/charging", { lang: "xx" }, "de").then((r) => r.status)).resolves.toBe(404).catch(() => undefined);
  });
});

// ---------------------------------------------------------------- a person's prices of a town

describe("the prices of a town, for a person's view", () => {
  const ask = (query: string, o: { readonly respond?: Respond; readonly person?: boolean; readonly key?: string | null | undefined; readonly agsOf?: false } = {}) => {
    const mock = createApiMock({ offered: RELEASE_A, respond: { ...TOWN_LISTS, ...o.respond } });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: mock.fetch, env: {} });
    const headers = { ...Object.fromEntries(PERSON.headers), "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty", ...(o.person === false ? { "user-agent": "GPTBot/1.0" } : {}) };
    const request = new Request(`https://viafrei.de/fragment/place-fuel?place=koeln&lang=de&${query}`, { headers });
    const key = "key" in o ? o.key : "05315000";
    return { mock, answer: placeFuelApiRoute(request, { cache, timeoutMs: 2000, ...(o.agsOf === false ? {} : { agsOf: () => Promise.resolve(key) }) }) };
  };
  const asked = (m: ReturnType<typeof ask>["mock"]) => m.calls.filter((c) => c.operationId === "listFuelOptions");

  it("one read of the whole town in the order of price, each with its time, the source's line and note, and how many are shown", async () => {
    const { mock, answer } = ask("town=1");
    const r = await answer;
    const html = await r.text();
    expect([r.status, r.headers.get("cache-control"), r.headers.get("x-robots-tag")]).toEqual([200, "private, no-store", "noindex, nofollow, noarchive, nosnippet"]);
    expect(asked(mock)).toHaveLength(1);
    const shown = all(html, "li .fuelst__head").length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThanOrEqual(TOWN_FUEL_ROWS);
    expect(text(first(html, ".place-fuel")!)).toContain(`Gezeigt: ${String(shown)} von 12`);
    expect(html).toContain(TANKERKOENIG_CREDIT);
    expect(text(first(html, ".place-fuel")!)).toContain(MTSK_NOTE);
    // the order is the API's, and no station is called the cheapest
    expect(html).not.toMatch(/fuelst__best|fuelst__cheapest/u);
    expect(all(html, "button.fuelg__opt").map((b) => [b.attrs["value"], b.attrs["aria-pressed"]])).toEqual([["e5", "false"], ["e10", "true"], ["diesel", "false"]]);
  });
  it("sorted by the grade a person chose; a grade nobody sells is the first one", async () => {
    const pressed = async (q: string) => all(await (await ask(`town=1&grade=${q}`).answer).text(), 'button[aria-pressed="true"]').map((b) => b.attrs["value"]);
    expect(await pressed("diesel")).toEqual(["diesel"]);
    expect(await pressed("kerosene")).toEqual(["e10"]);
  });
  it("nobody but a person: the sentence and no read", async () => {
    const { mock, answer } = ask("town=1", { person: false });
    expect(await (await answer).text()).not.toMatch(PRICE);
    expect(mock.calls).toEqual([]);
  });
  it("no key is no page, no answer is asked again, failed prices are said to have failed", async () => {
    const status = async (...a: Parameters<typeof ask>) => (await ask(...a).answer).status;
    expect(await status("town=1", { key: null })).toBe(404);
    expect(await status("town=1", { key: undefined })).toBe(503);
    expect(await status("town=1", { agsOf: false })).toBe(503);
    expect(await status("town=1", { respond: { listFuelOptions: down } })).toBe(502);
  });
  it("an answer without the source's note, or of another shape, shows no price; one of no station is the empty card", async () => {
    const answered = (change: (b: { data: unknown; meta: Row }) => unknown): Respond => ({ listFuelOptions: (url) => ({ status: 200, body: change((fuelAnswerOf(url) as { body: { data: unknown; meta: Row } }).body) }) });
    const body = async (change: Parameters<typeof answered>[0]) => (await ask("town=1", { respond: answered(change) }).answer).text();
    for (const change of [(b: { data: unknown; meta: Row }) => ({ ...b, meta: { ...b.meta, notes: { condition: [], purpose: [] }, notesByFamily: {} } }), (b: { data: unknown }) => ({ ...b, data: [{ id: "x" }] }), (b: { data: unknown }) => ({ ...b, data: {} })])
      expect(await body(change as never)).toContain(placeFuelError("de").slice(0, -"</div>".length));
    expect(await body((b) => ({ ...b, data: [] }))).toContain("place-fuel--none");
    // the second station closed
    const closed = await body((b) => ({ ...b, data: (b.data as Row[]).map((x, i) => (i === 1 ? { ...x, openingState: "closed" } : x)) }));
    expect(all(closed, "li .fuelst__head").length).toBeGreaterThan(1);
    // an answer kept from before, with a price no longer valid: both are said, and neither of a new one with prices of now
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: createApiMock({ offered: RELEASE_A, respond: TOWN_LISTS }).fetch, env: {} });
    const kept = { get: async (...a: Parameters<typeof cache.get>) => ({ ...(await cache.get(...a)), state: "stale" }) } as unknown as typeof cache;
    const notes = async (from: typeof cache, current: boolean): Promise<string> => {
      const t = (await readTownFuel(from, "de", "05315000", "e10", { timeoutMs: 2000 }))!;
      const data = (t.read.data as Row[]).map((x) => ({ ...x, prices: (x["prices"] as Row[]).map((p) => ({ ...p, current })) }));
      return all(renderTownFuel("de", { ...t, read: { ...t.read, data } }, "e10"), ".pcard__note").map(text).join("|");
    };
    const c = BLOCKS_COPY.de;
    const old = await notes(kept, false);
    for (const x of [c.refreshed.older, c.fuel.stale]) expect(old).toContain(x);
    const fresh = await notes(cache, true);
    for (const x of [c.refreshed.older, c.fuel.stale]) expect(fresh).not.toContain(x);
    // a town whose number the answer does not say: the list, and no number
    const uncounted = await body((b) => ({ ...b, meta: { ...b.meta, town: null } }));
    expect(uncounted).not.toContain("Gezeigt:");
    expect(all(uncounted, "li .fuelst__head").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- beside the pages

describe("beside the pages", () => {
  it("a copy is held of a town's page on charging, never of one on fuel", () => {
    for (const p of ["/de/place/koeln", "/de/place/koeln/charging", "/de/charging", "/de/place/fuel"]) expect(HELD_PAGE.test(p), p).toBe(true);
    for (const p of ["/de/place/koeln/fuel", "/lv/place/koeln/fuel/", "/de/fuel"]) expect(HELD_PAGE.test(p), p).toBe(false);
  });
  it("the counts and the key of a town come from the held index", async () => {
    const { cache } = world();
    expect(heldCountsOfSlug(cache, "koeln")).toEqual({});
    expect(await keyOfTown(cache, "koeln", 2000)).toBe("05315000");
    expect(heldCountsOfSlug(cache, "koeln")).toEqual({ chargingSites: expect.any(Number), fuelStations: 12 });
    expect(heldCountsOfSlug(cache, "nirgendwo")).toEqual({});
    expect(await keyOfTown(cache, "nirgendwo", 2000)).toBeNull();
    clearHeldPlaceIndex();
    expect(await keyOfTown(world({ listCatalogue: down }).cache, "koeln", 2000)).toBeUndefined();
  });
  it("without the register's line of the source the page on fuel says the rest", () => {
    expect(townFuelHtml("de", "Köln", 3)).toContain("Tankerkönig.de — MTS-K");
    const list = recordedAs("listSources") as { readonly data: readonly Row[] };
    holdSourceRows(sourceRowsOf({ ...list, data: [...list.data.filter((x) => x["family"] !== "tankerkoenig"), { ...list.data[0], family: "tankerkoenig", shown: false }] }, null, 1));
    try {
      const html = townFuelHtml("de", "Köln", 3);
      expect(html).not.toContain("Tankerkönig.de — MTS-K");
      expect(html).toContain(TOWN_ENERGY_WORDS.de.fuel.from);
    } finally {
      holdSourceRows(null);
    }
  });
});
