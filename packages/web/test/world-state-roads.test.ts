/**
 * The browser suites' world answers each Land's road conditions and Germany's national reading as their own (the
 * visual baselines' states index and News long closures), and the quiet A61 has nothing along it (the quiet line).
 * Before: the mock's one recording (North Rhine-Westphalia) answered every Land and `state=de`, so the index showed
 * NRW's figures under all sixteen and the News page found no closure with a stated end; and the A61 read the
 * contract example's A101 detours, towns and border crossing.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn, type ApiStandIn } from "../e2e/api-stand-in.js";
import { NOW } from "../e2e/fixture-world.js";
import { NATIONAL_LONG_CLOSURES, RECORDED_STATE } from "../e2e/api-world-states.js";
import { siteApiCache } from "../src/home/from-api.js";
import { newsTrafficFromApi } from "../src/blocks/news-traffic.js";
import { resolveStateIndex } from "../src/features/state/resolve.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { sitemapApiCache } from "../src/lib/sitemap-api.js";
import { iconSprite } from "../src/lib/motorway-icons.js";
import { all } from "@viafrei/design/testing";

let api: ApiStandIn;
beforeAll(async () => {
  api = await startApiStandIn();
});
afterAll(async () => {
  await api.close();
});

type Body = { readonly data: Readonly<Record<string, unknown>> };
const get = async (path: string): Promise<Body> => (await (await fetch(api.url + path)).json()) as Body;

describe("the world's Land road conditions", () => {
  it("answers each Land as its own: the recorded one as recorded, another with nothing reported", async () => {
    const nrw = await get(`/v1/states/${RECORDED_STATE}/road-conditions?road_class=motorway&limit=1`);
    const by = await get("/v1/states/09/road-conditions?road_class=motorway&limit=1");
    expect(nrw.data["state"]).toBe(RECORDED_STATE);
    expect((nrw.data["roads"] as unknown[]).length).toBeGreaterThan(0);
    expect(by.data).toMatchObject({ state: "09", lamp: "green", lampReason: null, roads: [], situations: [], counts: [] });
  });

  it("the states index shows the recorded Land's figures under it alone", async () => {
    const a = await resolveStateIndex("de", { cache: siteApiCache(api.url), now: () => NOW });
    expect(a.kind).toBe("page");
    const html = a.kind === "page" ? a.html : "";
    const counts = [...html.matchAll(/<span class="stateindex__counts">([^<]*)<\/span>/gu)].map((m) => m[1]);
    expect(counts).toHaveLength(16);
    expect(new Set(counts).size).toBe(2);
    expect(counts.filter((c) => c !== counts[1])).toHaveLength(1);
    expect(counts[Number(RECORDED_STATE) - 1]).toMatch(/Vollsperrungen: \d/u);
    expect(html.match(/stateindex__row--red/gu)).toHaveLength(1);
  });
});

describe("the world's national reading (state=de)", () => {
  it("keeps the long closures the filter asks for, with their stated ends", async () => {
    const de = await get("/v1/states/de/road-conditions?kinds=closure&min_duration_h=24&limit=50");
    expect(de.data["state"]).toBe("de");
    expect((de.data["situations"] as { id: string }[]).map((s) => s.id)).toEqual(NATIONAL_LONG_CLOSURES.map((s) => s["id"]));
    expect(de.data["roads"]).toEqual([
      { road: "A20", closures: 1, jams: 0, warnings: 0, roadworks: 0 },
      { road: "A49", closures: 1, jams: 0, warnings: 0, roadworks: 0 },
    ]);
    const longer = await get("/v1/states/de/road-conditions?kinds=closure&min_duration_h=96&limit=50");
    expect((longer.data["situations"] as { road: string }[]).map((s) => s.road)).toEqual(["A49"]);
  });

  it("the News page lists both long closures", async () => {
    const html = await newsTrafficFromApi("de", { cache: siteApiCache(api.url), now: () => NOW });
    expect(html).toContain("Brückenarbeiten (synthetisch)");
    expect(html).toContain("Fahrbahnerhaltung zwischen AS Beispiel-Nord");
    expect(html).not.toContain("news-traffic--none");
  });
});

describe("the world's catalogue", () => {
  it("names stations, places, junctions and Länder, and every other kind by its slug alone, as the API does", async () => {
    const named = async (kind: string): Promise<readonly (string | null)[]> => ((await get(`/v1/catalogue/${kind}`)).data["items"] as { readonly name: string | null }[]).map((x) => x.name);
    expect((await named("states")).slice(0, 2)).toEqual(["Schleswig-Holstein", "Hamburg"]);
    expect(await named("places")).toContain("Köln");
    expect(await named("stations")).toContain("Köln Hbf");
    // the location-code list gives some junctions no name
    const exits = await named("exits");
    expect([exits.length > 2, exits.filter((n) => n === null).length]).toEqual([true, 1]);
    for (const kind of ["charging", "fuel", "roads", "stops"]) {
      const names = await named(kind);
      expect([kind, names.length > 0, names.every((n) => n === null)]).toEqual([kind, true, true]);
    }
  });
});

describe("the world's quiet A61", () => {
  it("has nothing along it: every asked part read and empty, no town", async () => {
    const along = await get("/v1/motorways/A61/along");
    for (const part of ["messages", "bridges", "detours", "borders"]) expect(along.data[part], part).toMatchObject({ outcome: "empty", items: [] });
    expect(along.data["borders"]).toMatchObject({ borderLand: true });
    const places = (await (await fetch(`${api.url}/v1/motorways/A61/places`)).json()) as { data: unknown[] };
    expect(places.data).toEqual([]);
  });

  it("the A61's page says all ten topics are quiet: prod 0.11.7's nine, and no weather warning", async () => {
    const a = await resolveMotorwayPage("de", "a61", undefined, new URLSearchParams(), { cache: siteApiCache(api.url), catalogue: sitemapApiCache(api.url) });
    expect(a.state).toBe("current");
    const html = a.state === "current" ? a.html : "";
    const quiet = html.slice(html.indexOf('id="mw-quiet"'));
    const chips = [...quiet.matchAll(/class="mwk-chip__t"[^>]*>([^<]*)</gu)].map((m) => m[1]);
    expect(chips).toEqual(["Sperrungen", "Staus", "Wetterwarnungen (DWD)", "Baustellen", "Geplante Sperrungen und Baustellen", "Umleitungen", "Polizei- und Landesmeldungen", "Städte an der Route", "Brücken", "Grenzübergänge"]);
  });

  it("each card of the A61's grid and its reference block leads its head with its kind's icon, as 0.11.7's cardHtml did", async () => {
    const a = await resolveMotorwayPage("de", "a61", undefined, new URLSearchParams(), { cache: siteApiCache(api.url), catalogue: sitemapApiCache(api.url) });
    const html = a.state === "current" ? a.html : "";
    const heads = [...html.matchAll(/<section class="pcard mwk[^"]*" id="mwk-([a-z]+)"[^>]*><header class="pcard__head mwk__head">([\s\S]*?)<h3 /gu)];
    expect(heads.length).toBeGreaterThan(0);
    for (const [, kind = "", lead = ""] of heads) {
      expect(lead, kind).toBe(`<svg class="mwi" aria-hidden="true" focusable="false"><use href="#mwi-${kind}"/></svg>`);
      expect(all(iconSprite(html), `symbol#mwi-${kind}`), kind).toHaveLength(1);
    }
  });

  it("each quiet chip leads with its kind's icon, as 0.11.7's chipHtml wrote it, and the page's sprite draws it", async () => {
    const a = await resolveMotorwayPage("de", "a61", undefined, new URLSearchParams(), { cache: siteApiCache(api.url), catalogue: sitemapApiCache(api.url) });
    const html = a.state === "current" ? a.html : "";
    const chips = [...html.matchAll(/<details class="mwk mwk-chip[^"]*" id="mwk-([a-z]+)"[^>]*><summary class="mwk-chip__s">([\s\S]*?)<span class="mwk-chip__t"/gu)];
    expect(chips.length).toBe(10);
    for (const [, kind = "", lead = ""] of chips) {
      expect(lead, kind).toBe(`<svg class="mwi" aria-hidden="true" focusable="false"><use href="#mwi-${kind}"/></svg>`);
      expect(all(iconSprite(html), `symbol#mwi-${kind}`), kind).toHaveLength(1);
    }
  });
});
