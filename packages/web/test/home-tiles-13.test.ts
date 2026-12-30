/**
 * The home's tiles from viafrei-api's answers (viafrei-web#13): the charging, lorry, car-park and lifts tiles and three
 * facts derived from the RECORDED production answer of GET /v1/germany (`fixtures/api-snapshots/`), the others from
 * the proposed GET /v1/germany/now's example (`fixtures/api-proposed.json`, synthetic): every tile in its ok shape and
 * in each outcome that shows nothing, its credits from `meta.attribution`, and every one of the 22 languages.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { asGermanyNow, isPart, readNow, type GermanyNow, type NowTiles, type Outcome, type PartBase } from "../src/home/germany-now.js";
import { metaOf, type Attribution } from "../src/shared/answer-meta.js";
import { stateOf } from "../src/home/tiles/part.js";
import type { RenderContext } from "../src/shared/render-context.js";
import { rankedLands } from "../src/home/tiles/punctuality-lands.js";
import { HOME_TILES, TRANSIT_ARRIVING, renderTile } from "../src/home/tiles/render.js";
import { NOW_NEEDS, fetchTilesFromApi, fuelNationalOf, pageFromApi, siteApiCache } from "../src/home/from-api.js";
import { clearHomeKept } from "../src/lib/home-kept.js";
import { asMotorwayReports, asNational, readNational, type MotorwaysRead, type National } from "../src/home/national.js";
import { esc } from "@viafrei/design";
import { EMBEDDED_TILES, FACTS } from "../src/lib/tiles.js";
import { type Lang } from "../src/site/pages.js";
import { stationPath } from "../src/site/stations.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf } from "./api-mock.js";

const base = (): GermanyNow => {
  const now = asGermanyNow(exampleOf("getGermanyNow", "example"));
  if (now === null) throw new Error("the tile example does not read");
  return now;
};
const nationalOf = (): National => {
  const n = asNational(snapshotOf("getNationalSummary"));
  if (n === null) throw new Error("the recorded /v1/germany answer does not read");
  return n;
};
/** The national parts in the frame the tile helpers take. */
const natNow = (): GermanyNow => {
  const n = nationalOf();
  return { data: { tiles: n.tiles }, meta: n.meta };
};
const motorwaysOf = (): MotorwaysRead => {
  const r = asMotorwayReports(snapshotOf("listMotorways"));
  if (r === null) throw new Error("the recorded /v1/motorways answer does not read");
  return { ...r, heldMs: 0 };
};
const NATIONAL_IDS = ["charging", "lorry", "carparks", "lifts"] as const;
const ctx = (now: GermanyNow, lang: Lang = "en", heldS = 0): RenderContext => ({ lang, meta: now.meta, heldS });
const withTiles = (now: GermanyNow, tiles: Partial<Record<keyof NowTiles, unknown>>): GermanyNow => ({ ...now, data: { ...now.data, tiles: { ...now.data.tiles, ...tiles } as NowTiles } });
const tile = (now: GermanyNow, id: (typeof HOME_TILES)[number] | "transit", lang: Lang = "en", heldS = 0) => renderTile(id, now.data.tiles ?? {}, ctx(now, lang, heldS));
const attr = (family: string, o: Partial<Attribution> = {}): Attribution => ({ family, domain: "roads", publisher: "P", text: `Credit of ${family}`, licence: "CC BY 4.0", licenceUrl: "https://licence.test/by", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: `https://source.test/${family}`, ...o });
const seen = (ageS: number, staleAfterS = 900) => ({ at: new Date(Date.parse("2026-03-30T00:00:00Z") - ageS * 1000).toISOString(), ageS, staleAfterS, stale: ageS > staleAfterS });
const quiet = (outcome: Outcome): PartBase => ({ outcome, cadenceSeconds: 60, seen: { at: null, ageS: null, staleAfterS: 900, stale: true }, sources: [], missingSources: [] }) as unknown as PartBase;

describe("each home tile in its ok shape: the recorded /v1/germany and the proposed operation's example", () => {
  const now = base();
  const nat = natNow();
  const ok = [
    ...NOW_NEEDS.filter((id) => now.data.tiles?.[id]?.outcome === "ok").map((id) => [id, now] as const),
    ...NATIONAL_IDS.filter((id) => nat.data.tiles?.[id]?.outcome === "ok").map((id) => [id, nat] as const),
  ];

  it("both hold ok parts to render (the example's other parts are the outcomes below)", () => {
    expect(ok.map(([id]) => id).sort()).toEqual(["carparks", "charging", "lifts", "lorry", "punctuality", "reports", "station"]);
  });

  it.each(ok)("%s renders its figure with the credit line and licence link of each source it credits", (id, from) => {
    const part = from.data.tiles?.[id] as PartBase;
    const r = tile(from, id);
    expect(r).not.toBeNull();
    expect(["ok", "stale"]).toContain(r?.state);
    expect(r?.credits.length, id).toBeGreaterThan(0);
    for (const fam of r?.credits ?? []) {
      expect(part.sources, `${id} credits ${fam}, one of its sources`).toContain(fam);
      const a = from.meta.attribution.find((x) => x.family === fam);
      expect(a, fam).toBeDefined();
      expect(r?.html, `${id} credits ${fam}`).toContain(String(esc(a?.text ?? "")));
      expect(r?.html).toContain(`href="${String(esc(a?.licenceUrl ?? ""))}"`);
    }
    expect(r?.html).not.toContain("data-outcome");
  });

  it("asks GET /v1/germany/now no fuel: the fuel tile is GET /v1/fuel/national's, its credit and the MTS-K note in it", () => {
    expect(NOW_NEEDS).not.toContain("fuel");
    const page = pageFromApi("de", null, { now, heldMs: 0 }, null, fuelNationalOf(exampleOf("getFuelNational")));
    expect(page.fuel.fetched).toBe("ok");
    expect(page.fuel.html).toMatch(/Tankerk/u);
    expect(page.fuel.html).toMatch(/<p class="credit credit--fuel" lang="de"[^>]*>[\s\S]*?<span class="credit__note">Hinweis zu den Kraftstoffpreisdaten \(MTS-K\)/u);
    expect(page.fuel.html).not.toContain("data-vf-fill");
    // the Clarity stop marker (#717 C-4); the example's credit rows (`meta.credits`, the contract requires them) name a
    // licence address for each of its two lines, so each line carries its licence text: the prices' CC BY 4.0, the
    // gazetteer's dl-de/by-2-0
    expect(page.fuel.html).toMatch(/^<section class="tile is-ok vf-noclarity" id="tile-fuel"/u);
    expect([...page.fuel.html.matchAll(/<a class="credit__licence" href="([^"]+)"/gu)].map((m) => m[1])).toEqual(["https://creativecommons.org/licenses/by/4.0/", "https://www.govdata.de/dl-de/by-2-0"]);
    // owner 2026-10-05: beside a line whose credit row (`meta.credits`, by its text) names a licence address, the licence text
    const ex = exampleOf<{ data: unknown; meta: { attribution: readonly string[] } & Record<string, unknown> }>("getFuelNational");
    const credited = { ...ex, meta: { ...ex.meta, credits: [{ text: ex.meta.attribution[0], licenceUrl: "https://creativecommons.org/licenses/by/4.0/" }, { text: "another line", licenceUrl: "https://example.org/x" }] } };
    const licensed = pageFromApi("de", null, { now, heldMs: 0 }, null, fuelNationalOf(credited)).fuel.html;
    const licence = all(licensed, "a.credit__licence").filter((e) => e.attrs["href"] === "https://creativecommons.org/licenses/by/4.0/");
    expect(licence.map((e) => ({ rel: e.attrs["rel"], lang: e.attrs["lang"], text: text(e) }))).toEqual([{ rel: "license noopener noreferrer", lang: "de", text: "Lizenztext" }]);
    expect(licensed.match(/credit__licence/gu)).toHaveLength(1);
    // no answer: the honest "not readable right now", no figure
    const none = pageFromApi("de", null, { now, heldMs: 0 }, null, null);
    expect(none.fuel.fetched).toBe("error");
    expect(none.fuel.html).not.toMatch(/€\/l/u);
  });

  it("web 0.12.13 prod (a 500 on the language home, `x.trim is not a function`): a cheapest station's brand, name, town or city that is not a string is left out, never trimmed", () => {
    const ex = exampleOf<{ data: { grades: readonly { cheapest: Record<string, unknown> }[] } & Record<string, unknown>; meta: Record<string, unknown> }>("getFuelNational");
    expect(ex.data.grades.length).toBeGreaterThanOrEqual(3);
    const odd = [
      { brand: 42, name: "Station Nord", town: { x: 1 }, city: "Köln" },
      { brand: null, name: ["A"], town: 7, city: false },
      { brand: "  ", name: "Tankstelle Süd", town: "", city: "Bonn" },
    ];
    // by the tile's row order (e5, e10, diesel), whatever order the answer lists them in (the API's: diesel, e10, e5)
    const row = (g: unknown): number => ["e5", "e10", "diesel"].indexOf(String((g as { grade?: unknown }).grade));
    const grades = ex.data.grades.map((g) => ({ ...g, cheapest: { ...g.cheapest, ...(odd[row(g)] ?? odd[2]) } }));
    const fuel = pageFromApi("en", null, { now, heldMs: 0 }, null, fuelNationalOf({ ...ex, data: { ...ex.data, grades } })).fuel;
    expect(fuel.fetched).toBe("ok");
    const rows = all(fuel.html, "li.fuel-nat__row").map((e) => text(e));
    expect(rows).toHaveLength(ex.data.grades.length);
    // the first string of each pair: the name past a brand that is a number, the city past a town that is an object
    expect(rows[0]).toContain("Station Nord, Köln");
    expect(rows[0]).not.toMatch(/42|object/u);
    // no string at all: the row is printed without its station's place
    expect(rows[1]).not.toMatch(/\(|false|\b7\b/u);
    // a blank string is no name either: the next one
    expect(rows[2]).toContain("(Tankstelle Süd, Bonn)");
  });

  it("prints every note on each credit line when the answer does not split them by family", () => {
    const unsplit: GermanyNow = { ...now, meta: { ...now.meta, notesByFamily: {} } };
    expect(tile(unsplit, "station")?.html).toContain(now.meta.notes.purpose[0] ?? "-");
  });

  it("links the main station by the slug the answer names, never by a guess", () => {
    expect(tile(now, "station")?.html).toContain(`href="${stationPath("en", "berlin-hbf")}"`);
  });

  it("ages every figure by the time the cache held the answer, and turns stale past its threshold", () => {
    const fresh = tile(now, "station");
    const held = tile(now, "station", "en", 3 * 3600);
    expect(fresh?.state).toBe("ok");
    expect(held?.state).toBe("stale");
    expect(held?.html).not.toEqual(fresh?.html);
  });
});

describe("each outcome renders its own state, never a figure", () => {
  const now = base();
  const outcomes = ["empty", "unavailable", "timeout", "withheld"] as const;
  const words: Record<(typeof outcomes)[number], RegExp> = { empty: /no current entries|nothing/iu, unavailable: /unavailable|could not/iu, timeout: /did not answer in time/u, withheld: /^(?:(?!unavailable).)*not available/su };

  it.each(HOME_TILES.filter((id) => id !== "fuel").flatMap((id) => outcomes.map((o) => [id, o] as const)))("%s %s", (id, outcome) => {
    const r = tile(withTiles(now, { [id]: quiet(outcome) }), id);
    expect(r?.state).toBe(stateOf(outcome, false));
    expect(r?.outcome).toBe(outcome);
    expect(r?.html).toContain(`data-outcome="${outcome}"`);
    if (outcome !== "empty") expect(r?.html).toMatch(words[outcome]);
    expect(r?.html).not.toMatch(/class="tile__num[^"]*">[\d]/u);
    expect(r?.credits).toEqual([]);
  });

  it("the fuel tile is withheld whatever the part says: national fuel is withheld for good, never a figure (viafrei-api#345)", () => {
    const withheld = tile(withTiles(now, { fuel: quiet("withheld") }), "fuel");
    for (const part of [...outcomes.map(quiet), undefined]) {
      const r = renderTile("fuel", part === undefined ? {} : { fuel: part }, ctx(now));
      expect(r?.outcome, JSON.stringify(part)).toBe("withheld");
      expect(r?.html).toBe(withheld?.html);
      expect(r?.html).toMatch(words.withheld);
      expect(r?.credits).toEqual([]);
    }
    // an answer carrying national figures all the same (an "ok" part) is still the withheld tile
    const ok = { ...quiet("empty"), outcome: "ok", figures: { windowS: 900, grades: [{ code: "e10", unit: "EUR/l", cheapest: null, median: { priceEur: 1.709, stations: 9, from: null, to: null } }] } };
    const r = renderTile("fuel", { fuel: ok as unknown as NonNullable<Parameters<typeof renderTile>[1]["fuel"]> }, ctx(now));
    expect(r?.html).toBe(withheld?.html);
    expect(r?.html).not.toMatch(/1[,.]709/u);
  });

  it("an ok part whose source has no attribution shows nothing (no figure without its source)", () => {
    const nat = natNow();
    const lost: GermanyNow = { ...nat, meta: { ...nat.meta, attribution: nat.meta.attribution.filter((a) => a.family !== "db_fasta") } };
    const r = tile(lost, "lifts");
    expect(r?.state).toBe("error");
    expect(r?.html).not.toMatch(/tile__num num">\d/u);
  });

  it("an absent part is unavailable, never an invented figure", () => {
    const r = renderTile("lifts", {}, ctx(now));
    expect(r?.outcome).toBe("unavailable");
  });

  it("the transit slot states arriving and nothing else; no slot without that state", () => {
    expect(renderTile("transit", { transit: TRANSIT_ARRIVING }, ctx(now))?.html).toMatch(/is-empty/u);
    expect(renderTile("transit", {}, ctx(now))).toBeNull();
  });
});

describe("the places tiles", () => {
  const now = base();
  const many = withTiles(
    { ...now, meta: { ...now.meta, attribution: [...now.meta.attribution, attr("b_src"), attr("c_src", { shareAlike: true })] } },
    {
      charging: {
        outcome: "ok",
        cadenceSeconds: 60,
        seen: seen(60),
        sources: ["afir_alpha", "b_src", "c_src"],
        missingSources: [],
        figures: {
          counts: [
            { sourceFamily: "b_src", sites: 900, units: null, seen: seen(60), statusOnly: false },
            { sourceFamily: "afir_alpha", sites: 100, units: 5000, seen: seen(60), statusOnly: false },
            { sourceFamily: "c_src", sites: 10, units: 12, seen: seen(5000, 900), statusOnly: false },
          ],
        },
      },
    },
  );

  it("leads with the largest source, never a sum, one credited row per source, the adapter licence beside share-alike", () => {
    const html = tile(many, "charging")?.html ?? "";
    expect(html).toMatch(/tile__num[^>]*>5,000</u);
    expect(html).not.toContain("5,912");
    for (const f of ["afir_alpha", "b_src", "c_src"]) expect(html).toContain(`https://source.test/${f}`.replace("https://source.test/afir_alpha", now.meta.attribution.find((a) => a.family === "afir_alpha")?.sourceUrl ?? ""));
    expect(html).toContain("srcrow--stale");
    expect(html).toContain("creativecommons.org/licenses/by-sa/4.0/");
  });

  it("is not shown when every source publishes states only", () => {
    const status = withTiles(many, { charging: { ...(many.data.tiles?.charging as object), figures: { counts: [{ sourceFamily: "b_src", sites: 9, units: null, seen: seen(60), statusOnly: true }] } } });
    expect(tile(status, "charging")).toBeNull();
  });
});

describe("the reports outside German", () => {
  const now = base();
  it("states a structured place in the page's words, and only the publisher's German on the German page", () => {
    const en = tile(now, "reports", "en")?.html ?? "";
    const de = tile(now, "reports", "de")?.html ?? "";
    expect(en).toMatch(/Allershausen/u);
    expect(de).toContain("Vollsperrung");
    expect(en).not.toContain("Vollsperrung");
  });

  it("says so when a German free-text place is left out", () => {
    const report = now.data.tiles?.reports?.figures?.items[0];
    if (report === undefined) throw new Error("no report in the example");
    const free = withTiles(now, { reports: { ...(now.data.tiles?.reports as object), figures: { items: [{ ...report, what: "Fahrbahnverengung wegen Bauarbeiten am Wochenende", place: { kind: "note", text: "zwischen hier und dort, beide Richtungen", name: null, metres: null, why: null } }] } } });
    expect(tile(free, "reports", "en")?.html).toContain("tile__sub");
  });
});

describe("the jams tile", () => {
  const now = base();
  const bw = attr("mobilithek_traffic_bw");
  const jams = (lang: Lang) =>
    tile(
      withTiles(
        { ...now, meta: { ...now.meta, attribution: [...now.meta.attribution, bw, attr("roads_beta")], notesByFamily: { ...now.meta.notesByFamily, mobilithek_traffic_bw: { condition: ["Meldungen der Landesmeldestelle Baden-Württemberg (RVWD)"], purpose: [] } } } },
        {
          jams: {
            outcome: "ok",
            cadenceSeconds: 60,
            seen: seen(60),
            sources: ["mobilithek_traffic_bw", "roads_beta"],
            missingSources: [],
            figures: {
              current: true,
              radiusKm: 15,
              rvwd: true,
              cities: [
                { key: "berlin", placeId: "11000000", count: 0 },
                { key: "stuttgart", placeId: "08111000", count: 2 },
              ],
              longest: [
                { origin: "police", city: "stuttgart", distanceM: 4000, roads: ["A8"], where: "A8 Karlsruhe Richtung München", direction: "München", text: null, queueKm: 4.5, delaySeconds: 900, since: null, jamType: null, sourceFamily: "mobilithek_traffic_bw", alsoSourceFamilies: [] },
                { origin: "autobahn", city: "stuttgart", distanceM: 6000, roads: ["A81"], where: "A81 · Heilbronn -> Singen", direction: null, text: null, queueKm: 2, delaySeconds: null, since: null, jamType: null, sourceFamily: "roads_beta", alsoSourceFamilies: [] },
              ],
            },
          },
        },
      ),
      "jams",
      lang,
    );

  it("counts per city, links each city's page, the RVWD line on the German page only", () => {
    const de = jams("de");
    const en = jams("en");
    expect(de?.state).toBe("ok");
    expect(de?.html).toContain("A8 Karlsruhe Richtung München");
    expect(en?.html).not.toContain("Karlsruhe");
    expect(en?.html).toContain("Singen");
    expect(en?.html).toMatch(/href="[^"]*stuttgart"/u);
  });

  it("prints the RVWD condition in the page's language on a third language", () => {
    expect(jams("tr")?.html).toMatch(/credit__note" lang="tr"/u);
  });

  it("an answer that is not current shows nothing and says so", () => {
    const stale = withTiles(now, { jams: { outcome: "ok", cadenceSeconds: 60, seen: seen(60), sources: [], missingSources: [], figures: { current: false, radiusKm: 15, rvwd: false, cities: [], longest: [] } } });
    expect(tile(stale, "jams")?.state).toBe("error");
  });
});


describe("the read through the site cache", () => {
  const mocks: ReturnType<typeof createApiMock>[] = [];
  afterEach(() => {
    for (const m of mocks.splice(0)) m.assertClean();
  });
  const cacheOf = (respond: NonNullable<Parameters<typeof createApiMock>[0]>["respond"] = {}) => {
    const m = createApiMock({ respond });
    mocks.push(m);
    return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
  };

  it("asks the declared operation with declared parameters, German for German and English for every other page while WEB_API_OWN_LANGUAGE is 0", async () => {
    const { m, cache } = cacheOf();
    const r = await readNow(cache, "tr", NOW_NEEDS);
    expect(r?.now.data.tiles?.reports?.outcome).toBe("ok");
    await readNow(cache, "de", NOW_NEEDS);
    expect(m.calls.map((c) => c.url.href.replace(/needs=[^&]*/u, "needs=…"))).toEqual([`${API_BASE}/v1/germany/now?needs=…&lang=en`, `${API_BASE}/v1/germany/now?needs=…&lang=de`]);
  });

  it("reads nothing from an API that does not answer the operation (one before group 1: a 404)", async () => {
    const { cache } = cacheOf({ getGermanyNow: () => ({ status: 404, body: { type: "about:blank", title: "Not Found", status: 404 } }) });
    expect(await readNow(cache, "en", NOW_NEEDS)).toBeNull();
  });

  it("reads the released /v1/germany, without a parameter, and derives its parts", async () => {
    const { m, cache } = cacheOf();
    const r = await readNational(cache, "fr");
    expect(r?.national.tiles.lifts?.outcome).toBe("ok");
    expect(m.calls.map((c) => c.url.href)).toEqual([`${API_BASE}/v1/germany?lang=en`]);
  });
});

describe("the parts derived from the recorded /v1/germany", () => {
  const raw = snapshotOf<{ data: { charging: { sites: number; chargePoints: number; sourceFamily: string }[]; facilities: { state: string; count: number; sourceFamily: string }[]; situations: { count: number }[]; parking: { key: string }[] } }>("getNationalSummary");
  const n = nationalOf();
  if (raw === undefined) throw new Error("no recorded /v1/germany");

  it("counts the lifts and escalators of the largest source alone, every one not working, as the digest did", () => {
    const by = new Map<string, number>();
    for (const x of raw.data.facilities) by.set(x.sourceFamily, (by.get(x.sourceFamily) ?? 0) + x.count);
    const [largest] = [...by].sort((a, b) => b[1] - a[1])[0] ?? ["-"];
    expect(by.size).toBeGreaterThan(1);
    const own = raw.data.facilities.filter((x) => x.sourceFamily === largest);
    const f = n.tiles.lifts?.figures;
    expect(f?.total).toBe(own.reduce((s, x) => s + x.count, 0));
    expect(f?.outOfService).toBe(own.filter((x) => x.state !== "active").reduce((s, x) => s + x.count, 0));
    expect(n.tiles.lifts?.sources).toEqual([largest]);
  });

  it("leaves a charging register out of the count once the API marks it (the proposed register)", () => {
    const top = [...raw.data.charging].sort((a, b) => b.chargePoints - a.chargePoints);
    const marked = snapshotOf<{ data: { charging: Record<string, unknown>[] } }>("getNationalSummary");
    for (const c of marked?.data.charging ?? []) if (c["sourceFamily"] === top[0]?.sourceFamily) c["register"] = true;
    const m = asNational(marked);
    expect(m?.facts.charging?.figures?.figure).toBe(top[1]?.chargePoints);
    expect(m?.tiles.charging?.sources).not.toContain(top[0]?.sourceFamily);
  });

  it("takes the roads fact from the motorway share of every source once the API names it (the proposed onMotorways)", () => {
    expect(n.facts.roads).toBeUndefined();
    const marked = snapshotOf<{ data: { situations: Record<string, unknown>[] } }>("getNationalSummary");
    const rows = marked?.data.situations ?? [];
    rows.forEach((s, i) => (s["onMotorways"] = i % 2 === 0 ? 3 : 0));
    const m = asNational(marked);
    expect(m?.facts.roads?.figures?.figure).toBe(3 * Math.ceil(rows.length / 2));
    expect(m?.facts.roads?.sources).toEqual([...new Set(rows.filter((_, i) => i % 2 === 0).map((s) => String(s["sourceFamily"])))]);
    const page = pageFromApi("en", { national: m as National, heldMs: 0 }, null, motorwaysOf());
    expect(page.facts.find((f) => f.id === "fact-roads")?.html).toContain(`tile__num num">${new Intl.NumberFormat("en-GB").format(3 * Math.ceil(rows.length / 2))}<`);
  });

  it("leads the charging tile and fact with one source's points, never a sum", () => {
    const lead = [...raw.data.charging].sort((a, b) => b.chargePoints - a.chargePoints)[0];
    const html = tile(natNow(), "charging")?.html ?? "";
    expect(html).toContain(`tile__num num">${new Intl.NumberFormat("en-GB").format(lead?.chargePoints ?? -1)}<`);
    expect(n.facts.charging?.figures?.figure).toBe(lead?.chargePoints);
  });

  it("counts a parking source's sites under the sites' unit while the API names no spaces, and then has no lorry fact", () => {
    expect(raw.data.parking.some((p) => p.key === "truck_parking")).toBe(true);
    expect(n.tiles.lorry?.figures?.counts.every((c) => c.units === null)).toBe(true);
    expect(n.facts.lorry).toBeUndefined();
  });

  it("counts the reports on the motorways for the roads fact, not every road's", () => {
    const mw = snapshotOf<{ data: { situations: number }[] }>("listMotorways");
    const r = asMotorwayReports(snapshotOf("listMotorways"));
    expect(r?.roads.figures?.figure).toBe(mw?.data.reduce((s, x) => s + x.situations, 0));
    expect(r?.roads.figures?.figure).toBeLessThan(raw.data.situations.reduce((s, x) => s + x.count, 0));
  });
});

describe("the home's page from the two reads", () => {
  const now = base();
  const nat = nationalOf();

  it("renders every embedded tile, the facts each answer carries, and no transit slot (never live, as today)", () => {
    const page = pageFromApi("en", { national: nat, heldMs: 0 }, { now, heldMs: 0 }, motorwaysOf(), fuelNationalOf(exampleOf("getFuelNational")));
    for (const id of EMBEDDED_TILES) expect(page[id].fetched, id).toBe("ok");
    expect(page.facts.map((f) => f.id)).toEqual(["fact-roads", "fact-punctuality", "fact-charging"]);
    expect(page.facts.find((f) => f.id === "fact-punctuality")?.html).toContain("13 %");
    expect(page.pending.transit).toBeNull();
  });

  it("each read stands alone: tiles of the missing one are error tiles, its facts left out", () => {
    const noNow = pageFromApi("en", { national: nat, heldMs: 0 }, null, null);
    expect(noNow.lifts.fetched).toBe("ok");
    expect(noNow.reports.fetched).toBe("error");
    expect(noNow.facts.map((f) => f.id)).toEqual(["fact-charging"]);
    const page = pageFromApi("en", null, null, null);
    for (const id of EMBEDDED_TILES) {
      if (id === "fuel") continue;
      expect(page[id].fetched, id).toBe("error");
      expect(page[id].html).toContain("is-error");
    }
    expect(page.fuel.fetched).toBe("error");
    expect(page.fuel.html).toContain('data-outcome="unavailable"');
    expect(page.facts).toEqual([]);
    expect(page.pending.transit).toBeNull();
  });

  it("renders a fact that shows nothing with its state and its sentence, and no credit", () => {
    const quietNow = withTiles(now, { punctuality: quiet("timeout") });
    const r = pageFromApi("en", { national: nat, heldMs: 0 }, { now: quietNow, heldMs: 0 }, null).facts.find((f) => f.id === "fact-punctuality");
    expect(r?.html).toContain('data-outcome="timeout"');
    expect(r?.html).toContain('tile__num num">—');
    expect(r?.html).not.toContain("credit");
  });
});

describe("the home from the API through the site cache, a missing answer from the kept copy", () => {
  const mocks: ReturnType<typeof createApiMock>[] = [];
  afterEach(() => {
    for (const m of mocks.splice(0)) m.assertClean();
    clearHomeKept();
  });
  const cacheOf = (failing: boolean) => {
    const fail = () => ({ status: 503, body: { type: "about:blank", title: "Service Unavailable", status: 503 } });
    const m = createApiMock({
      offered: ["getFuelNational"],
      respond: failing ? { getGermanyNow: fail, getNationalSummary: fail, listMotorways: fail, getFuelNational: fail } : { getGermanyNow: () => ({ status: 200, body: exampleOf("getGermanyNow", "example") }) },
    });
    mocks.push(m);
    return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
  };

  it("reads the three answers at once and renders the page pageFromApi renders from them", async () => {
    clearHomeKept();
    const { m, cache } = cacheOf(false);
    const page = await fetchTilesFromApi("en", { cache, timeoutMs: 2_000 });
    expect(m.calls.map((c) => c.operationId).sort()).toEqual(["getFuelNational", "getGermanyNow", "getNationalSummary", "listMotorways"]);
    for (const id of EMBEDDED_TILES) expect(page[id].fetched, id).toBe("ok");
    // the fuel tile is GET /v1/fuel/national's (Release A): its grades, the Tankerkönig credit and the MTS-K note
    expect(page.fuel).toMatchObject({ fetched: "ok", cadenceSeconds: null, credits: ["tankerkoenig"] });
    expect(all(page.fuel.html, "span.credit__note").some((e) => text(e).startsWith("Hinweis zu den Kraftstoffpreisdaten (MTS-K)"))).toBe(true);
    expect(page.fuel.html).toContain("Tankerkönig");
    // #992: every fact in strip order; the lorry fact the recorded answers do not carry is its error result
    expect(page.facts.map((f) => [f.id, f.fetched])).toEqual([["fact-roads", "ok"], ["fact-punctuality", "ok"], ["fact-charging", "ok"], ["fact-lorry", "error"]]);
    expect(page.pending.transit).toBeNull();
    const direct = pageFromApi("en", { national: nationalOf(), heldMs: 0 }, { now: base(), heldMs: 0 }, motorwaysOf());
    expect(page.lifts.html).toBe(direct.lifts.html);
  });

  it("when no answer arrives: each tile and fact the home kept, the others their error result", async () => {
    clearHomeKept();
    const good = await fetchTilesFromApi("en", { cache: cacheOf(false).cache, timeoutMs: 2_000 });
    const down = await fetchTilesFromApi("en", { cache: cacheOf(true).cache, timeoutMs: 2_000 });
    // the national fuel figures are never kept: no answer is the tile's honest "not readable right now"
    expect(down.fuel).toMatchObject({ fetched: "error" });
    expect(down.fuel.html).toContain('data-outcome="unavailable"');
    for (const id of EMBEDDED_TILES.filter((x) => x !== "fuel")) {
      // a live tile was kept and stands in; a tile that was not live was never kept: its error tile
      if (good[id].cadenceSeconds !== null && /is-(?:ok|stale)/u.test(good[id].html)) {
        expect(down[id], id).toMatchObject({ fetched: "ok", kept: true, html: good[id].html });
      } else {
        expect(down[id].fetched, id).toBe("error");
        expect(down[id].html, id).toContain("is-error");
      }
    }
    expect(down.lifts.kept).toBe(true);
    // every fact in strip order (#992): one that answered was kept and stands in, the others are their error result
    expect(down.facts.map((f) => f.id)).toEqual(good.facts.map((f) => f.id));
    for (const [i, f] of down.facts.entries()) expect(f.fetched === "ok" ? f.kept : f.fetched, f.id).toBe(good.facts[i]!.fetched === "ok" ? true : "error");
    // with nothing kept, a page without any answer: every tile its error tile, every fact its error result
    clearHomeKept();
    const bare = await fetchTilesFromApi("en", { cache: cacheOf(true).cache, timeoutMs: 2_000 });
    for (const id of EMBEDDED_TILES) expect(bare[id].fetched, id).toBe("error");
    expect(bare.facts.map((f) => [f.id, f.fetched])).toEqual(FACTS.map((id) => [`fact-${id}`, "error"]));
  });

  it("one site cache per API origin for the life of the process", () => {
    const a = siteApiCache("https://api-a.test");
    expect(siteApiCache("https://api-a.test")).toBe(a);
    const b = siteApiCache("https://api-b.test");
    expect(b).not.toBe(a);
    expect(siteApiCache("https://api-b.test")).toBe(b);
  });
});

describe("the punctuality fact: the punctuality tile's lead Land", () => {
  const now = base();
  const lands = (now.data.tiles?.punctuality as unknown as { figures: { lands: Record<string, unknown>[] } }).figures.lands;
  const factOf = (punctuality: unknown) => pageFromApi("en", null, { now: withTiles(now, { punctuality }), heldMs: 0 }, null).facts.find((f) => f.id === "fact-punctuality");

  it("leads with the most observed trips among the Länder not withheld (the owner rule), never the largest late share", () => {
    const p = structuredClone(now.data.tiles?.punctuality) as unknown as { figures: { lands: Record<string, unknown>[] } };
    const a = { ...lands[0], code: "09", sharePct: 60, observed: 10, withheld: null };
    const b = { ...lands[0], code: "05", sharePct: 20, observed: 99, withheld: null };
    const w = { ...lands[0], code: "11", sharePct: 90, observed: 500, withheld: "untimed" };
    p.figures.lands = [a, b, w];
    expect(factOf(p)?.html).toContain("20 %");
    expect(factOf(p)?.html).toMatch(/Nordrhein-Westfalen|North Rhine-Westphalia/u);
  });

  it("a tie on observed trips goes to the lower Land code; the tile ranks the same way", () => {
    const p = structuredClone(now.data.tiles?.punctuality) as unknown as { figures: { lands: Record<string, unknown>[] } };
    const nrw = { ...lands[0], code: "05", sharePct: 50, observed: 99, withheld: null };
    const nds = { ...lands[0], code: "03", sharePct: 10, observed: 99, withheld: null };
    const by = { ...lands[0], code: "09", sharePct: 70, observed: 98, withheld: null };
    p.figures.lands = [by, nrw, nds];
    expect(factOf(p)?.html).toContain("10 %");
    expect(factOf(p)?.html).toMatch(/Niedersachsen|Lower Saxony/u);
    expect(rankedLands(p.figures.lands as unknown as Parameters<typeof rankedLands>[0]).map((l) => l.code)).toEqual(["03", "05", "09"]);
  });

  it("no Land with a share: the fact says empty, no figure; a part not ok: its own outcome; ok without figures: unavailable", () => {
    const p = structuredClone(now.data.tiles?.punctuality) as unknown as { figures: { lands: Record<string, unknown>[] } };
    p.figures.lands = lands.map((l) => ({ ...l, observed: 0 }));
    expect(factOf(p)?.html).toContain('data-outcome="empty"');
    expect(factOf(quiet("timeout"))?.html).toContain('data-outcome="timeout"');
    const bare = { ...quiet("timeout"), outcome: "ok" };
    expect(factOf(bare)?.html).toContain('data-outcome="unavailable"');
    expect(factOf(undefined)).toBeUndefined();
  });
});

describe("an answer whose frame does not hold is no answer: the page shows its error state, never half a read", () => {
  const ex = exampleOf("getGermanyNow", "example") as { data: Record<string, unknown>; meta: Record<string, unknown> };
  const meta = ex.meta;
  const nat = snapshotOf("getNationalSummary") as { data: unknown; meta: Record<string, unknown> };
  const mw = snapshotOf("listMotorways") as { data: unknown; meta: Record<string, unknown> };

  it("metaOf: generatedAt a date, every attribution complete, the notes present; the optional parts defaulted", () => {
    expect(metaOf(meta)).not.toBeNull();
    for (const bad of [null, [], { ...meta, generatedAt: 5 }, { ...meta, generatedAt: "not a date" }, { ...meta, attribution: {} }, { ...meta, attribution: [{ family: "x" }] }, { ...meta, attribution: [1] }, { ...meta, attribution: [{ ...(meta["attribution"] as object[])[0], shareAlike: "no" }] }, { ...meta, attribution: [{ ...(meta["attribution"] as object[])[0], sourceUrl: 7 }] }, { ...meta, notes: null }, { ...meta, notes: { condition: [], purpose: [1] } }])
      expect(metaOf(bad), JSON.stringify(bad).slice(0, 80)).toBeNull();
    const bare = metaOf({ generatedAt: "2026-12-01T18:00:00Z", attribution: [], notes: { condition: [], purpose: [] } });
    expect(bare).toEqual({ requestId: "", generatedAt: "2026-12-01T18:00:00Z", language: "", asOf: null, attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} });
  });

  it("asGermanyNow: the data, the meta and the topics block must hold; a part that does not is dropped alone", () => {
    for (const bad of [null, { meta }, { data: [], meta }, { data: ex.data, meta: {} }, { data: {}, meta }, { data: { topics: [] }, meta }]) expect(asGermanyNow(bad)).toBeNull();
    const topics = ex.data["topics"] as Record<string, unknown>;
    const r = asGermanyNow({ ...ex, data: { topics: { ...topics, reports: { ...(topics["reports"] as object), outcome: "fine" } } } });
    expect(r?.data.tiles?.reports).toBeUndefined();
    expect(r?.data.tiles?.station?.outcome).toBe("ok");
  });

  it("isPart: a known outcome, a number cadence, a seen, the sources lists, and figures whenever it says ok", () => {
    const good = { outcome: "empty", cadenceSeconds: 60, seen: { at: null, ageS: null, staleAfterS: 900, stale: false }, sources: [], missingSources: [] };
    expect(isPart(good)).toBe(true);
    expect(isPart({ ...good, outcome: "ok", figures: {} })).toBe(true);
    for (const bad of [null, [], { ...good, outcome: "fine" }, { ...good, cadenceSeconds: "60" }, { ...good, seen: null }, { ...good, seen: { ...good.seen, at: 1 } }, { ...good, seen: { ...good.seen, ageS: "1" } }, { ...good, seen: { ...good.seen, stale: 0 } }, { ...good, sources: [1] }, { ...good, missingSources: null }, { ...good, outcome: "ok" }])
      expect(isPart(bad), JSON.stringify(bad)).toBe(false);
  });

  it("asNational and asMotorwayReports: no data, no meta or a meta that does not hold is no answer", () => {
    for (const bad of [null, { meta: nat.meta }, { data: nat.data }, { data: nat.data, meta: { ...nat.meta, generatedAt: "x" } }]) expect(asNational(bad)).toBeNull();
    for (const bad of [null, { data: mw.data }, { data: mw.data, meta: { ...mw.meta, notes: null } }]) expect(asMotorwayReports(bad)).toBeNull();
    // no motorway with a situation: the roads fact is empty, never a zero figure
    const none = asMotorwayReports({ ...mw, data: [] });
    expect(none?.roads.outcome).toBe("empty");
  });
});


describe("the golden: every home tile and fact, in German and English", () => {
  it("matches the recorded rendering", async () => {
    const lines: string[] = [];
    for (const lang of ["de", "en"] as const) {
      const page = pageFromApi(lang, { national: nationalOf(), heldMs: 0 }, { now: base(), heldMs: 0 }, motorwaysOf(), fuelNationalOf(exampleOf("getFuelNational")));
      for (const id of EMBEDDED_TILES) lines.push(`${lang}\ttile-${id}\t${page[id].html}`);
      lines.push(`${lang}\ttransit\t${page.pending.transit?.html ?? "(none)"}`);
      for (const f of page.facts) lines.push(`${lang}\t${f.id}\t${f.html}`);
    }
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/home-tiles-13.tsv");
  });
});
