/**
 * A new source needs no release of the site (owner 2026-12-23): on every page and card kind, a source nobody has heard
 * of is shown, credited and printed with its licence notes as the source it stands in for. `KNOWN` names what the site
 * still knows by name, with the reason; an entry that is no longer needed fails too.
 *
 * The suite is three files (sources-by-facts-<k>.test.ts) that run side by side, about 45 s each on the runner: as one
 * file it took 138 s, longer than any other shard of the unit tests.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { CITY_SLUG } from "../e2e/api-world-city.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { INVENTED, INVENTED_NOTE, noted, renamed, renderWith, type Render } from "./invented-source.js";
import { statePageOf } from "./state-page-of.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { fetchMotorwayTopFromApi } from "../src/blocks/motorway-top.js";
import { fetchStationTopFromApi } from "../src/features/station/top.js";
import { fuelBoardFromApi } from "../src/features/fuel-board/read.js";
import { fetchTilesFromApi } from "../src/home/from-api.js";

const NOW = new Date("2026-12-22T09:00:00Z");
let api: Awaited<ReturnType<typeof startApiStandIn>>;
const start = async (): Promise<void> => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  api = await startApiStandIn({ city: { mode: "answer", clock: NOW.getTime() }, sid: { mode: "figures", place: true } });
};
const stop = async (): Promise<void> => {
  vi.useRealTimers();
  await api.close();
};
const now = (): Date => NOW;
const place = (slug: string): Render => async (cache) => {
  const a = await resolvePlacePageFromApi("de", slug, { cache, now });
  return a?.state === "current" ? a.place.html : "";
};
const motorway = (road: string): Render => async (cache) => {
  const a = await resolveMotorwayPage("de", road, undefined, new URLSearchParams(), { cache, catalogue: cache });
  return a.state === "current" ? a.html + (a.area?.kind === "ok" ? a.area.html : "") : "";
};
const PAGES: Readonly<Record<string, Render>> = {
  "big city": place("koeln"),
  city: place(CITY_SLUG),
  "city state": place("berlin"),
  "motorway with cameras": motorway("a7"),
  motorway: motorway("a3"),
  Land: async (cache) => JSON.stringify(await statePageOf("de", "nordrhein-westfalen", { cache, now })),
  station: async (cache) => JSON.stringify(await resolveStationPageFromApi("de", "koeln-hbf", { cache, now })),
  "motorways top": async (cache) => JSON.stringify(await fetchMotorwayTopFromApi("de", cache)),
  "stations top": async (cache) => JSON.stringify(await fetchStationTopFromApi("de", cache)),
  "fuel board": async (cache) => (await fuelBoardFromApi(cache, "de")) ?? "",
  "home tiles": async (cache) => JSON.stringify(await fetchTilesFromApi("de", { cache, timeoutMs: 5000, fuel: true } as never)),
};
/** What the site still knows by name, per source: the pages it is seen on, and why. */
const KNOWN: Readonly<Record<string, { readonly pages: readonly string[]; readonly why: string }>> = {
  bnetza_lsr: { pages: ["big city", "city", "city state", "motorway with cameras", "motorway", "station"], why: "the official charging register: its label is said of it alone until ChargingSite.fromRegister" },
  osm: { pages: ["big city", "city", "city state", "motorway with cameras", "motorway", "station"], why: "the map licence's own blocks and offer of the derived database" },
  delfi_static: { pages: ["big city", "station"], why: "the national timetable, the base of the departure board" },
  kvb_aufzugsstoerung: { pages: ["big city", "station"], why: "one operator's own label of its units until StationFacility.label" },
  vbb_haltestellenzugaenge: { pages: ["big city", "station"], why: "a survey with a short name of its own; another is named by its credit line" },
  autobahn: { pages: ["city state", "Land", "motorways top"], why: "the national sweep: its card, lamp and top rows until RoadSituation.scope and lampFamilies; the longest delay, which it alone states today: another source that starts to state delays would be credited to the Autobahn GmbH, until the API names the source of the figure" },
  bast_lcl: { pages: ["motorway with cameras", "motorway", "station"], why: "the junction register, base of the road's line" },
  bkg_gvisys: { pages: ["motorway with cameras", "motorway", "Land", "fuel board"], why: "the municipality register, base of every town's name" },
  dwd_warnings: { pages: ["city", "motorway with cameras", "motorway", "Land"], why: "legal duty: this one provider prescribes the words of the credit under a changed warning" },
  destatis_gv: { pages: ["Land"], why: "one of the two registers of a Land's facts; with another in its place every line of the answer is credited" },
  park_trucklounge_static: { pages: ["motorway with cameras", "motorway"], why: "a share-alike database with words of its own; another takes the general block" },
  park_nrw_pr: { pages: ["motorway with cameras", "motorway"], why: "a share-alike database with words of its own; another takes the general block" },
  tankerkoenig: { pages: ["fuel board"], why: "legal duty: the price card is bound to this one source by its terms" },
  park_christophorus_static: { pages: ["home tiles"], why: "no knowledge of the site: equal rows stand in the order of their ids" },
  park_thiersheim_static: { pages: ["home tiles"], why: "no knowledge of the site: equal rows stand in the order of their ids" },
};

const said = (html: string): number => html.split(INVENTED_NOTE).length - 1;

/** The pages of each file, by their measured seconds. */
const PARTS: readonly (readonly string[])[] = [
  ["motorway with cameras", "motorway", "motorways top", "stations top", "fuel board"],
  ["Land", "station", "home tiles"],
  ["big city", "city", "city state"],
];

/** Part `part` (1 to 3) of the suite. */
export function sourcesSuite(part: number): void {
  describe("a source nobody has heard of", () => {
    beforeAll(start);
    afterAll(stop);
    it.each(PARTS[part - 1]!.map((page) => [page, PAGES[page]!] as const))("%s shows it as the source it stands in for", { timeout: 120_000 }, async (page, render) => {
      const base = await renderWith(api.url, render);
      expect(base.html.length).toBeGreaterThan(500);
      const differs: string[] = [];
      const noteLost: string[] = [];
      for (const f of base.families) {
        const x = await renderWith(api.url, render, (b) => renamed(b, f, INVENTED));
        if (x.html.replaceAll(INVENTED, f) !== base.html) differs.push(f);
        const before = await renderWith(api.url, render, (b) => noted(b, f, INVENTED_NOTE));
        const after = await renderWith(api.url, render, (b) => noted(renamed(b, f, INVENTED), INVENTED, INVENTED_NOTE));
        if (said(after.html) < said(before.html)) noteLost.push(f);
      }
      const known = Object.entries(KNOWN).filter(([, k]) => k.pages.includes(page)).map(([f]) => f);
      expect([...differs].sort()).toEqual([...known].sort());
      expect(noteLost.filter((f) => !known.includes(f))).toEqual([]);
    });
    it("is cut into parts that hold every page once", () => {
      expect(PARTS.flat().sort()).toEqual(Object.keys(PAGES).sort());
    });
    it("gives a reason for each source the site knows by name", () => {
      for (const k of Object.values(KNOWN)) expect(k.why.length).toBeGreaterThan(20);
    });
  });
}
