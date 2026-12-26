/**
 * Web 0.11.7's stations card parts the API site lost, restored: the region lead (the share of late trips in the
 * place's city, Kreis or Land, its window and skipped-stops notes, its credits and the card's "Achtung" pill), each
 * stop's map links on its line, and the crossings card's "im Verlauf" link and map links. The stops are the recorded
 * Cologne boards; the punctuality answers are the contract example with a figure of each kind put in.
 */
import { describe, expect, it } from "vitest";
import { all, first, text, type El } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { crossingsCard } from "../src/features/motorway/crossings.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { DISRUPTION_ATTENTION_PCT, placePunctualityOf, punctualityAreasOf, PUNCTUALITY_MIN_TRIPS } from "../src/blocks/place-punctuality.js";
import { exampleOf, snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-03-30T00:00:00Z");
type Env = { data: unknown; meta: BlockRead["meta"] };
const blockOf = (e: { data: unknown; meta: unknown }): BlockRead => ({ data: e.data, meta: { ...(e.meta as BlockRead["meta"]), notesByFamily: {} }, heldMs: 0, stale: false });

/** The realtime family's credit (SYNTHETIC wording, its own family so the card's foot credits it once). */
const RT = { family: "delfi_rt_tu", domain: "transit", publisher: "DELFI e.V.", text: "Echtzeitdaten: DELFI e.V. (Testzeile)", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/", shareAlike: true, shareAlikeOffer: "https://viafrei.de/impressum", termsUrl: null, sourceUrl: null };

/** The contract example of `listTransitDisruptions`, its punctuality the given figure, credited by `RT`. */
function disruptions(p: Record<string, unknown> | null): BlockRead {
  const e = structuredClone(exampleOf<Env>("listTransitDisruptions"));
  return blockOf({ data: { ...(e.data as object), punctuality: p }, meta: { ...e.meta, attribution: [RT] } });
}
const figure = (o: Record<string, unknown>): Record<string, unknown> => ({ level: "land", code: "05", name: "Nordrhein-Westfalen", windowMin: 30, observed: 7864, late: 708, lateOverMin: 5, tripsSkippingStops: 232, untimed: 0, medianWorstDelaySeconds: 64, stopsReporting: 900, observedAt: null, sourceFamily: "delfi_rt_tu", previous: null, ...o });

/** The recorded Cologne boards, every departure running (the recording cancels one: a card asking for attention of its own). */
const stops = (cancelled = false): BlockRead => {
  const e = structuredClone(snapshotOf<Env>("listStopBoards")!);
  for (const st of (e.data as { stops: { departures: Record<string, unknown>[] }[] }).stops) for (const d of st.departures) d["cancelled"] = cancelled && d["cancelled"] === true;
  return blockOf(e);
};
const RECORDED_CANCELS = (snapshotOf<Env>("listStopBoards")!.data as { stops: { departures: { cancelled?: boolean }[] }[] }).stops.some((st) => st.departures.some((d) => d.cancelled === true));
const reads = (o: Partial<PlaceCardReads> = {}): PlaceCardReads => ({ roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: stops(), speed: null, ...o });
const stationsOf = (r: PlaceCardReads, lang: "de" | "en" = "de"): string => {
  const html = renderPlaceCards(lang, r, { label: "Köln", slug: "koeln", now: NOW });
  const at = html.lastIndexOf('<article', html.indexOf('id="pcard-stations"'));
  return html.slice(at, html.indexOf("</article>", at) + "</article>".length);
};
const el = (html: string | El, sel: string): El => {
  const e = first(html, sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};
/** The OpenStreetMap links under an element (the map link's first half, "Karte"). */
const osmLinks = (e: string | El): readonly El[] => all(e, "a").filter((a) => (a.attrs["href"] ?? "").startsWith("https://www.openstreetmap.org/"));
const P = BLOCKS_COPY.de.place.stations.punct;

describe("the stations card's region lead (0.11.7's punctuality line)", () => {
  it("reads the place's Kreis and Land from its eight-digit key, and nothing for any other", () => {
    expect(punctualityAreasOf("05315000")).toEqual({ kreis: "05315", land: "05" });
    expect(punctualityAreasOf("0531500")).toBeNull();
    expect(punctualityAreasOf(null)).toBeNull();
  });

  it("states the Land's share with the window and skipped-stops notes and credits its answer, no pill under the attention share", () => {
    const html = stationsOf(reads({ punctKreis: disruptions(null), punctLand: disruptions(figure({})) }));
    expect(text(el(html, "p.pcard__lead"))).toBe(fill(P.share, { late: 708, observed: 7864, pct: 9, area: "Nordrhein-Westfalen" }));
    expect(all(html, "p.pcard__note").map(text)).toEqual(expect.arrayContaining([P.window, fill(P.skipped, { n: 232 })]));
    expect(html).toContain(RT.text);
    expect(all(html, "header span.pcard__badge")).toEqual([]);
    expect(el(html, "article").attrs["class"]).toContain("pcard--info");
  });

  it("asks for attention, with 0.11.7's pill, from the attention share", () => {
    const late = Math.ceil((7864 * DISRUPTION_ATTENTION_PCT) / 100);
    const html = stationsOf(reads({ punctKreis: disruptions(null), punctLand: disruptions(figure({ late })) }));
    expect(el(html, "article").attrs["class"]).toContain("pcard--attention");
    expect(text(el(html, "header span.pcard__badge"))).toBe(BLOCKS_COPY.de.place.badgeAttention);
  });

  it("asks for attention, as 0.11.7 did, when a shown departure is cancelled whatever the share", () => {
    expect(RECORDED_CANCELS).toBe(true);
    const html = stationsOf(reads({ stops: stops(true), punctKreis: disruptions(null), punctLand: disruptions(figure({})) }));
    expect(el(html, "article").attrs["class"]).toContain("pcard--attention");
    expect(text(el(html, "header span.pcard__badge"))).toBe(BLOCKS_COPY.de.place.badgeAttention);
  });

  it("speaks for the city when its row counts enough trips, and falls back to the Land when it does not", () => {
    const city = (observed: number): BlockRead => disruptions(figure({ level: "city", code: "05315", name: "Köln", observed, late: Math.round(observed / 10) }));
    expect(text(el(stationsOf(reads({ punctKreis: city(300), punctLand: disruptions(figure({})) })), "p.pcard__lead"))).toBe(fill(P.share, { late: 30, observed: 300, pct: 10, area: "Köln" }));
    const thin = placePunctualityOf(city(PUNCTUALITY_MIN_TRIPS - 1), disruptions(figure({})));
    expect(thin.kind === "figure" ? thin.scope : thin.kind).toBe("land");
  });

  it("withholds a share drawn from under half the reported trips, and never asks for attention for it", () => {
    const html = stationsOf(reads({ punctKreis: disruptions(null), punctLand: disruptions(figure({ observed: 153, late: 100, untimed: 579 })) }));
    expect(text(el(html, "p.pcard__lead"))).toBe(fill(P.withheld, { area: "Nordrhein-Westfalen" }));
    expect(el(html, "article").attrs["class"]).toContain("pcard--info");
  });

  it("says it cannot name the share when the Land read failed, and says nothing when none was asked", () => {
    expect(stationsOf(reads({ punctKreis: null, punctLand: null }))).toContain(P.error);
    const none = stationsOf(reads());
    expect(none).not.toContain(P.window);
    expect(none).not.toContain(P.error);
  });

  it("is written in the page's language", () => {
    const html = stationsOf(reads({ punctKreis: disruptions(null), punctLand: disruptions(figure({})) }), "en");
    expect(all(html, "p.pcard__note").map(text)).toContain(BLOCKS_COPY.en.place.stations.punct.window);
  });

  it("names the window and the late threshold the answer counted with, in every language; 0.11.7's own wording when it names neither", () => {
    for (const lang of ["de", "en"] as const) {
      const c = BLOCKS_COPY[lang].place.stations.punct;
      const notes = (f: Record<string, unknown>): string[] => all(stationsOf(reads({ punctKreis: disruptions(null), punctLand: disruptions(figure(f)) }), lang), "p.pcard__note").map(text);
      const sixty = fill(c.windowOf, { min: 60, late: 3 });
      expect(sixty).toContain("60");
      expect(notes({ windowMin: 60, lateOverMin: 3 })).toContain(sixty);
      expect(notes({ windowMin: 60, lateOverMin: 3 })).not.toContain(c.window);
      expect(notes({ windowMin: null, lateOverMin: null })).toContain(c.window);
      expect(notes({ windowMin: 60, lateOverMin: undefined })).toContain(c.window);
    }
    // the fallback is the filled wording at 0.11.7's 30 and 5 minutes, in each of the 22 languages
    for (const [lang, copy] of Object.entries(BLOCKS_COPY)) {
      const c = copy.place.stations.punct;
      expect(c.windowOf, lang).toContain("{min}");
      expect(c.windowOf, lang).toContain("{late}");
      expect(fill(c.windowOf, { min: 30, late: 5 }), lang).toBe(c.window);
    }
  });
});

describe("each stop's map links (0.11.7's stop line)", () => {
  it("ends every stop's line with its map link at the stop's own point", () => {
    const html = stationsOf(reads());
    const subs = all(html, "span.pcard__sub");
    expect(subs.length).toBeGreaterThan(0);
    for (const sub of subs) expect(osmLinks(sub).map(text)).toEqual([BLOCKS_COPY.de.entries.map]);
  });
});

describe("the crossings card's row links (0.11.7's crossing row)", () => {
  const crossing = (lat: number | null) => ({ junction: { id: "k1", number: "26", name: "Köln-Ost", kind: "interchange", state: null, lat, lon: lat === null ? null : 7.05 }, km: 12, roads: [{ road: "A4", lamp: "green" }] });
  const read = (lat: number | null): BlockRead => blockOf({ data: [crossing(lat)], meta: { ...(exampleOf<Env>("listMotorwayCrossings").meta as object), related: [] } });
  const junctions = [{ id: "k1", number: "26", name: "Köln-Ost", kind: "interchange", state: null, lat: 50.95, lon: 7.05 }];

  it("links the junction's row in the route and its point on the map", () => {
    const row = el(crossingsCard("de", "A3", read(50.95), NOW, false, junctions), "li#mwc-k1");
    expect(text(el(row, 'a[href="#mw-j-k1"]'))).toBe(BLOCKS_COPY.de.mw.crossings.row);
    expect(osmLinks(row).length).toBe(1);
  });

  it("says a junction has no coordinates, and links no route row the page does not list", () => {
    const row = el(crossingsCard("de", "A3", read(null), NOW, false, []), "li#mwc-k1");
    expect(all(row, 'a[href="#mw-j-k1"]')).toEqual([]);
    expect(text(el(row, "span.motorway__nocoord"))).toBe("keine Koordinaten");
  });
});
