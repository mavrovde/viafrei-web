/**
 * Which date stands with a static list (viafrei-web, the lists of road context and parking): the publisher's own where the
 * answer states one (`facts.data_of`), else the day we read the list, in words that say so, never as the publisher's
 * date: `publishedSeenAt` moves at every read of an unchanged list. SYNTHETIC rows.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { listDateHtml, readHtml } from "../src/blocks/context-block.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { placeLorry } from "../src/blocks/place-lorry.js";
import { roadContextHtml } from "../src/blocks/road-context.js";
import { calendarDay } from "../src/lib/dates.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";
import { answer, frankfurtContext, hamburgContext, hamburgTraffic, karlsruheContext, type Answer } from "./city-answers.js";
import { cityTrafficHtml } from "../src/blocks/city-traffic.js";

const NOW = new Date("2026-12-25T09:00:00Z");
type Json = Record<string, unknown>;
const blockRead = (a: { readonly data: unknown; readonly meta: unknown }): BlockRead => ({ data: a.data, meta: { notesByFamily: {}, warnings: [], ...(a.meta as object) } as unknown as BlockRead["meta"], heldMs: 0, stale: false });
const cap = (lang: Lang, t: string): string => `${t.charAt(0).toLocaleUpperCase(lang)}${t.slice(1)}`;
const readOn = (lang: Lang, day: string): string => cap(lang, fill(BLOCKS_COPY[lang].place.city.readOn, { t: calendarDay(day, lang) }));
const stand = (lang: Lang, day: string): string => cap(lang, fill(BLOCKS_COPY[lang].place.city.traffic.asOf, { t: calendarDay(day, lang) }));
const notes = (html: string): readonly string[] => all(html, "p.pcard__note").map(text);

describe("the date of a list, and which date it is", () => {
  const row = (seen: string, data_of?: string): Json => ({ publishedSeenAt: seen, facts: data_of === undefined ? null : { data_of } });
  it("is the day of our oldest read, in Berlin, where the publisher states none", () => {
    expect(notes(readHtml("de", ["2026-12-24T23:30:00Z", "2026-12-25T08:00:00Z"]))).toEqual(["Liste gelesen am 25. Dezember 2026"]);
    expect(notes(listDateHtml("en", [row("2026-12-24T10:00:00Z"), row("2026-12-23T10:00:00Z")]))).toEqual(["List read on 23 December 2026"]);
    expect(readHtml("de", [null, "no time"])).toBe("");
    expect(listDateHtml("de", [])).toBe("");
  });
  it("is the publisher's oldest where every row states it, never for a row that states none", () => {
    expect(notes(listDateHtml("de", [row("2026-12-24T10:00:00Z", "2026-05-27"), row("2026-12-24T10:00:00Z", "2024-04-29")]))).toEqual(["Stand 29. April 2024"]);
    expect(notes(listDateHtml("de", [row("2026-12-24T10:00:00Z", "2024-04-29"), row("2026-12-24T10:00:00Z")]))).toEqual(["Liste gelesen am 24. Dezember 2026"]);
    expect(notes(listDateHtml("de", [row("2026-12-24T10:00:00Z", "2024-02-31")])), "no such day").toEqual(["Liste gelesen am 24. Dezember 2026"]);
  });
  it("the day VMZ Bremen's files were read, in the condition of its lorry data: every language's own form, the Berlin day", () => {
    const network = { network: "hb", covered: true, coveredFamilies: ["lorry_hb"], creditedFamilies: [], groups: [], kinds: [], odblDatabases: [], priority: [], readDates: [{ family: "lorry_hb", readAt: "2026-10-17T22:30:00Z" }], restrictions: [] };
    const r = blockRead({ data: { lorry: { networks: [network], longLorryRoads: [], longCreditedFamilies: [], note: null, odblOffer: null } }, meta: { attribution: [], generatedAt: NOW.toISOString() } });
    for (const lang of LIVE_LANGS) {
      const said = fill(BLOCKS_COPY[lang].place.lorry.hbCondition, { date: calendarDay("2026-10-18", lang) });
      expect(text(first(placeLorry(lang, r).html, "p.pcard__note")!), lang).toContain(said);
    }
    expect(text(first(placeLorry("en", r).html, "p.pcard__note")!)).toContain("18 October 2026");
  });
  it("says it apart from a publisher's date in every language", () => {
    for (const lang of LIVE_LANGS) {
      expect(BLOCKS_COPY[lang].place.city.readOn, lang).toContain("{t}");
      expect(readOn(lang, "2026-12-24"), lang).not.toBe(stand(lang, "2026-12-24"));
    }
  });
});

describe("the lists on the roads card", () => {
  it.each([...LIVE_LANGS])("%s: every kind and the cameras say the day we read them", (lang) => {
    for (const a of [karlsruheContext(), hamburgContext(), frankfurtContext()]) {
      const html = roadContextHtml(lang, blockRead(a), NOW);
      const said = notes(html).filter((n) => n.includes("2026") && !n.includes("–"));
      expect(said.length).toBeGreaterThan(0);
      for (const n of said) expect(n).toBe(readOn(lang, "2026-12-23"));
    }
  });
  it("a kind the site has no rule for: the publisher's day on its row, the day of our read under the list", () => {
    const item = { id: "p1", sourceFamily: "city_roads", variant: null, name: "Radfahrstreifen", ref: null, detail: null, facts: { data_of: "2024-04-29" }, location: { lat: 50, lon: 8 }, distanceM: 90, publishedSeenAt: "2026-12-24T05:00:00Z" };
    const a: Answer = answer({ location: item.location, kinds: [{ kind: "cycle_path", name: null, nameLanguage: null, radiusM: 500, total: 1, variants: null, items: [item] }], cameras: { radiusM: 500, total: 0, items: [] } }, ["city_roads"]);
    const html = roadContextHtml("de", blockRead(a), NOW);
    expect(text(first(html, "li")!)).toContain("Stand 29. April 2024");
    expect(notes(html)).toContain("Liste gelesen am 24. Dezember 2026");
  });
  it("a state the publisher measured keeps its own time as such", () => {
    const html = cityTrafficHtml("de", blockRead(hamburgTraffic()), NOW);
    expect(notes(html).some((n) => n.startsWith("Stand "))).toBe(true);
    expect(html).not.toContain("elesen am");
  });
});

describe("coach places and on-street bays on the parking card", () => {
  const entry = (kind: string, own: Json): Json => ({ id: kind, kind, variant: kind === "coach_parking" ? "parking" : null, name: "Musterplatz", detail: null, facts: {}, location: { lat: 50.94, lon: 6.96 }, distanceM: 200, sourceFamily: "city_bays", publishedSeenAt: "2026-12-24T05:00:00Z", kindTotal: 1, partsInside: 1, ...own });
  const page = (lang: Lang, rows: readonly Json[]): string => {
    const s = snapshotOf<{ data: unknown; meta: Json }>("listParkingOptions")!;
    const parking = blockRead({ data: [], meta: { ...s.meta, around: { osmCarParks: null, roadContext: rows, shareAlike: null }, attribution: [...(s.meta["attribution"] as Json[]), { family: "city_bays", domain: "parking", publisher: "Stadt Musterstadt", text: "Daten: Stadt Musterstadt", licence: "CC0 1.0", licenceUrl: "https://example.org/cc0", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null }] } });
    const reads: PlaceCardReads = { roads: null, weather: null, parking, lorry: null, charging: null, nearby: null, stops: null, speed: null };
    return renderPlaceCards(lang, reads, { label: "Köln", slug: "koeln", now: NOW });
  };
  it.each([...LIVE_LANGS])("%s: each list says the day we read it", (lang) => {
    const html = page(lang, [entry("coach_parking", {}), entry("street_parking", {})]);
    expect(notes(html).filter((n) => n === readOn(lang, "2026-12-24"))).toHaveLength(2);
  });
  it("the publisher's date where the list states it", () => {
    const html = page("de", [entry("coach_parking", { facts: { data_of: "2026-05-27" } })]);
    expect(notes(html)).toContain("Stand 27. Mai 2026");
    expect(html).not.toContain("elesen am 24");
  });
});
