/**
 * The next pages of the parking card's lists (`features/place/parking-more.ts`): every row once, in the answer's order, and
 * an end that says how many there were — from an answer that counts its car parks, and from today's. SYNTHETIC rows.
 */
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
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
  const html = await parkingStep({ list: "mapped", at: AT, from: 5, after: null, lang: "de", ...ask }, { cache, timeoutMs: 100, now: () => NOW });
  return { html, asked };
};
const names = (html: string | null, word: string): string[] => [...(html ?? "").matchAll(new RegExp(`${word} \\w+`, "gu"))].map((m) => m[0]);
const next = (html: string | null) => {
  const url = /data-more="([^"]+)"/u.exec(html ?? "")?.[1]?.replace(/&amp;/gu, "&");
  return url === undefined ? null : parkingAskOf(new URL(url, "https://viafrei.de").searchParams);
};

describe("OpenStreetMap's car parks", () => {
  it("goes on after the card's own rows, each with its rule, and asks for the page after by the answer's cursor", async () => {
    const { html, asked } = await step({}, says([], rows(8, mapped), { total: 30, limit: 8, hasMore: true, nextCursor: "c2" }));
    expect(names(html, "Hof")).toEqual(["Hof F", "Hof G", "Hof H"]);
    expect(html?.split("nur für Kunden").length).toBeGreaterThan(3);
    expect(next(html)).toMatchObject({ list: "mapped", from: 0, after: "c2" });
    expect(asked[0]?.params).not.toHaveProperty("osm_cursor");
  });
  it("sends the cursor it was given, and writes the last page without a further line", async () => {
    const { html, asked } = await step({ from: 0, after: "c2" }, says([], rows(2, mapped), { total: 10, limit: 8, hasMore: false, nextCursor: null }));
    expect([names(html, "Hof"), next(html), asked[0]?.params["osm_cursor"]]).toEqual([["Hof A", "Hof B"], null, "c2"]);
  });
  it("says the end where nothing more came, with the number the answer counts", async () => {
    expect((await step({}, says([], rows(5, mapped), { total: 5, limit: 8, hasMore: false, nextCursor: null }))).html).toContain(c.pager.listEnd.replace("{n}", "5"));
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

describe("the publishers' sites", () => {
  it("goes on by twenty, then says how many there were", async () => {
    const all = says(rows(30, site), []);
    const first = await step({ list: "sites", from: 3 }, all);
    expect(names(first.html, "Platz")).toHaveLength(20);
    expect(next(first.html)).toMatchObject({ list: "sites", from: 23, after: null });
    const last = await step({ list: "sites", from: 23 }, all);
    expect(names(last.html, "Platz")).toHaveLength(7);
    expect(last.html).toContain(c.pager.listEnd.replace("{n}", "30"));
    expect(last.html).toContain("stadt");
  });
  it("says that there are more where the API's longest list is full", async () => {
    const { html } = await step({ list: "sites", from: 90 }, says(rows(100, site), []));
    expect(html).toContain(c.place.parking.nearest.replace("{n}", "100"));
    expect(next(html)).toBeNull();
  });
});

describe("a request that is none", () => {
  const ask = (o: Record<string, string>) => parkingAskOf(new URLSearchParams({ card: "parking", list: "mapped", lang: "de", at: "50.87,6.16", from: "5", ...o }));
  it.each([{ card: "fuel" }, { list: "all" }, { lang: "xx" }, { at: "50" }, { from: "-1" }, { from: "1000" }, { after: "a b" }, { after: "" }, { list: "sites", after: "c2" }])("%j", (o) => {
    expect(ask({})).not.toBeNull();
    expect(ask(o as Record<string, string>)).toBeNull();
  });
});
