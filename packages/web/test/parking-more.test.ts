/**
 * The next pages of the parking card's lists (`features/place/parking-more.ts`): every row once, in the answer's order, and
 * an end that says how many there were — from an answer that counts its car parks, and from today's. SYNTHETIC rows.
 */
import { first } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { PARKING } from "../src/features/place/parking.js";
import { parkingStep } from "../src/features/place/parking-more.js";
import { type ParkingAsk, parkingAskOf } from "../src/features/place/parking-next.js";
import { cacheOf, type Row, type Said } from "./fixtures/fuel-decisions.js";
import { answer, credit } from "./fixtures/motorway-decisions.js";

const NOW = new Date("2026-12-30T12:00:00Z");
const AT = { lat: 50.87, lon: 6.16 };
const c = BLOCKS_COPY.de;
const mapped = (n: number): Row => ({ id: `way/${String(n)}`, name: `Hof ${String.fromCharCode(64 + n)}`, distanceM: n * 10, location: { lat: AT.lat + n / 100, lon: AT.lon }, whoMayPark: ["customers"], forVehicles: null, ruleStatedBy: ["access"] });
const site = (n: number): Row => ({ id: `s${String(n)}`, kind: "lot", name: `Platz ${String(n)}`, distanceM: n, location: { lat: AT.lat, lon: AT.lon + n / 100 }, sourceFamily: "stadt", occupancy: null });
const rows = (n: number, of: (i: number) => Row): Row[] => Array.from({ length: n }, (_, i) => of(i + 1));
const says = (sites: readonly Row[], osm: readonly Row[], page?: Row): Said => answer(sites, [credit("osm"), credit("stadt")], { meta: { around: { osmCarParks: osm, ...(page === undefined ? {} : { osmPage: page }) } } });
const step = async (ask: Partial<ParkingAsk>, said: Said) => {
  const { cache, asked } = cacheOf(() => said);
  const html = await parkingStep({ list: "mapped", at: AT, from: 5, ride: 0, after: null, lang: "de", ...ask }, { cache, timeoutMs: 100, now: () => NOW });
  return { html, asked };
};
const names = (html: string | null, word: string): string[] => [...(html ?? "").matchAll(new RegExp(`${word} \\w+`, "gu"))].map((m) => m[0]);
const next = (html: string | null) => {
  const url = /data-more="([^"]+)"/u.exec(html ?? "")?.[1]?.replace(/&amp;/gu, "&");
  return url === undefined ? null : parkingAskOf(new URL(url, "https://viafrei.de").searchParams);
};

describe("OpenStreetMap's car parks", () => {
  it("goes on after the card's own rows, each with its rule, and asks for the page after by the answer's cursor", async () => {
    const { html, asked } = await step({}, says([], rows(8, mapped), { total: 30, limit: 8, hasMore: true, nextCursor: "20" }));
    expect(names(html, "Hof")).toEqual(["Hof F", "Hof G", "Hof H"]);
    expect(html?.split("nur für Kunden").length).toBeGreaterThan(3);
    expect(next(html)).toMatchObject({ list: "mapped", from: 0, after: "20" });
    expect(asked[0]?.params).not.toHaveProperty("osm_cursor");
  });
  it("sends the cursor it was given, and writes the last page without a further line", async () => {
    const { html, asked } = await step({ from: 0, after: "20" }, says([], rows(2, mapped), { total: 10, limit: 8, hasMore: false, nextCursor: null }));
    expect([names(html, "Hof"), next(html), asked[0]?.params["osm_cursor"]]).toEqual([["Hof A", "Hof B"], null, "20"]);
  });
  it("says the end without a number, for the answer counts those told twice too", async () => {
    const { html } = await step({}, says([], rows(5, mapped), { total: 7, limit: 8, hasMore: false, nextCursor: null }));
    expect(html).toBe(`<p class="pcard__note pager__end">${c.place.parking.end}</p>`);
    expect(c.place.parking.end).toBe("Ende der Liste");
  });
  it("today's answer, when it is full, may leave some out, and says so", async () => {
    const full = await step({}, says([], rows(20, mapped)));
    expect(full.html).toContain(c.place.parking.nearest.replace("{n}", "20"));
    expect((await step({}, says([], rows(19, mapped)))).html).toContain(c.place.parking.end);
  });
  it("today's answer has one page: its later rows, and no cursor", async () => {
    const { html } = await step({}, says([], rows(7, mapped)));
    expect([names(html, "Hof"), next(html)]).toEqual([["Hof F", "Hof G"], null]);
  });
  it("an answer without the list, and a failed read, are none", async () => {
    expect((await step({}, answer([], []))).html).toBeNull();
    expect((await step({}, "error")).html).toBeNull();
    expect((await step({}, answer({}, []))).html).toBeNull();
  });
});

const ride = (n: number, m: number): Row => ({ ...site(n), kind: "park_and_ride", name: `Bahnhof ${String(n)}`, distanceM: m, location: { lat: AT.lat + n / 100, lon: AT.lon }, sourceFamily: "park_nrw_pr" });
const near = (list: readonly Row[]): readonly Row[] => [...list].sort((a, b) => (a["distanceM"] as number) - (b["distanceM"] as number));
/** Every page of the lists as a reader opens them: the card's own rows, then each step's; the API answers the nearest `limit`. */
async function readThrough(all: readonly Row[]): Promise<{ readonly pages: readonly string[]; readonly asked: readonly Row[] }> {
  const { cache, asked } = cacheOf((_, params) => says(near(all).slice(0, params["limit"] as number), []));
  const parking = says(near(all).slice(0, 20), []) as unknown as BlockRead;
  const view = PARKING.view({ parking, nearby: null, bays: null, at: AT } as never, { lang: "de", now: NOW, fold: false } as never)!;
  const pages = [view.body];
  for (let ask = next(view.body); ask !== null && pages.length < 20; ask = next(pages.at(-1)!)) pages.push((await parkingStep(ask, { cache, timeoutMs: 100, now: () => NOW })) ?? "");
  return { pages, asked: asked.map((a) => a.params) };
}
const listed = (pages: readonly string[]): string[] => pages.flatMap((p) => [...p.matchAll(/(?:Platz|Bahnhof) \d+/gu)].map((m) => m[0]));

describe("the publishers' sites and the share-alike park-and-ride rows", () => {
  it.each([
    ["the park-and-ride rows beyond the card's answer", 25, 5, 100],
    ["mixed with them", 30, 28, 0],
    ["only the park-and-ride rows", 0, 45, 0],
    ["only sites", 47, 0, 0],
    ["a last page of both", 23, 20, 7],
  ])("%s: each stands exactly once over the card and all its steps", async (_, sites, rides, beyond) => {
    const all = [...rows(sites, site), ...rows(rides, (n) => ride(n, n + beyond))];
    const { pages, asked } = await readThrough(all);
    expect(listed(pages).sort()).toEqual(all.map((x) => x["name"]).sort());
    expect(next(pages.at(-1)!)).toBeNull();
    expect(pages.at(-1)).toContain(c.pager.listEnd.replace("{n}", String(all.length)));
    // each page that shows one says whose they are and under which licence
    for (const p of pages.filter((x) => x.includes("Bahnhof "))) expect(p).toContain("P+R NRW");
    // the later rows say what the first ones do
    for (const a of asked) expect(a).toMatchObject({ limit: 100, include: "nearest_charging,forecast" });
  });
  it("a row of the database that is a listed site stands once, as the site", async () => {
    const twin = { ...ride(1, 200), name: "Platz 22", location: site(22)["location"] };
    const { pages } = await readThrough([...rows(25, site), twin]);
    expect(listed(pages).filter((x) => x === "Platz 22")).toHaveLength(1);
  });
  it("says that there may be more where the API's longest list is full", async () => {
    const { html } = await step({ list: "sites", from: 90 }, says(rows(100, site), []));
    expect(html).toContain(c.place.parking.nearest.replace("{n}", "100"));
    expect(next(html)).toBeNull();
  });
  it("goes on after the API's longest list by its cursor, as the first question was asked, and ends without a number", async () => {
    const paged = (sites: readonly Row[], page: Row): Said => answer(sites, [credit("stadt")], { meta: { page } });
    const full = await step({ list: "sites", from: 90 }, paged(rows(100, site), { limit: 100, hasMore: true, nextCursor: "100" }));
    expect(next(full.html)).toMatchObject({ list: "sites", from: 0, ride: 0, after: "100" });
    expect(full.asked[0]?.params).not.toHaveProperty("cursor");
    const last = await step(next(full.html)!, paged(rows(3, site), { limit: 100, hasMore: false, nextCursor: null }));
    expect([names(last.html, "Platz"), next(last.html), last.asked[0]?.params["cursor"], last.asked[0]?.params["osm_cursor"]]).toEqual([["Platz 1", "Platz 2", "Platz 3"], null, "100", undefined]);
    expect(last.html).toContain(c.place.parking.end);
  });
  it("without a script the line leads to the rows on the town's own page, elsewhere to that page", () => {
    const at = (slug: { readonly slug?: string; readonly pageSlug?: string }) => {
      const parking = says(rows(20, site), []) as unknown as BlockRead;
      return first(PARKING.view({ parking, nearby: null, bays: null, at: AT } as never, { lang: "de", now: NOW, fold: false, ...slug } as never)!.body, "details.pager a")?.attrs["href"];
    };
    expect(at({ slug: "alsdorf" })).toMatch(/^\/fragment\/more\?card=parking/u);
    expect(at({ pageSlug: "alsdorf" })).toBe("/de/place/alsdorf#pcard-parking");
  });
});

describe("a request that is none", () => {
  const ask = (o: Record<string, string>) => parkingAskOf(new URLSearchParams({ card: "parking", list: "mapped", lang: "de", at: "50.87,6.16", from: "5", ...o }));
  it.each([{ card: "fuel" }, { list: "all" }, { lang: "xx" }, { at: "50" }, { from: "-1" }, { from: "1000" }, { after: "a b" }, { after: "" }, { after: "c2" }, { after: "12345" }, { ride: "x" }])("%j", (o) => {
    expect(ask({})).not.toBeNull();
    expect(ask(o as Record<string, string>)).toBeNull();
  });
});
