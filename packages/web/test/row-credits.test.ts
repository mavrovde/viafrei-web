/**
 * A card credits every source its rows state, each once: the site's own, and the source of its live status, its bays,
 * its occupancy report or its copies where that is another. Found on production on 2026-12-23: a charging site's status
 * stood on a place card without the credit of the feed that reports it. The answers are the recorded ones with
 * synthetic families put on their rows.
 */
import { all, first, text, type El } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { creditedFamilies, familiesOfRow, withRows, type BlockRead } from "../src/blocks/common.js";
import { fastChargingOf } from "../src/features/motorway/charging.js";
import { parkingCard, truckSpaceOf } from "../src/features/motorway/parking.js";
import { creditLinesFor } from "../src/shared/answer-credits.js";
import { askExamples } from "../src/features/motorway/ask-examples.js";
import { askHtml } from "../src/features/motorway/ask.js";
import { familiesIn } from "../src/blocks/motorway-first.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { parkingChargingCard } from "../src/features/station/parking-charging.js";
import { metaOf } from "../src/shared/answer-meta.js";
import { chargingAsk, parkingAsk } from "../src/lib/place-asks.js";
import { snapshotOf } from "./api-mock.js";

type Env = { data: Record<string, unknown>[]; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const NOW = new Date(snap("listChargingOptions").meta.generatedAt);
const credit = (family: string, domain: string, line = `Zeile ${family}`, shareAlike = false) => ({
  family, domain, publisher: `P ${family}`, text: line, licence: "CC0 1.0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", shareAlike, shareAlikeOffer: null, termsUrl: null, sourceUrl: null,
});
const readOf = (e: Env, data: readonly Record<string, unknown>[], attribution: readonly ReturnType<typeof credit>[]): BlockRead => {
  const meta = metaOf({ ...e.meta, attribution, freshness: [] });
  if (meta === null) throw new Error("the answer's meta does not parse");
  return { data, meta, heldMs: 0, stale: false };
};
const NONE: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const card = (id: "charging" | "parking" | "lorry", r: BlockRead): El | string => first(renderPlaceCards("de", { ...NONE, [id]: r }, { label: "Köln", slug: "koeln", now: NOW }), `#pcard-${id}`) ?? "";
const lines = (html: El | string): string[] => all(html, "p.credit").map((x) => text(x).split(" · ")[0]!.trim());

const without = (x: Record<string, unknown>, ...keys: readonly string[]): Record<string, unknown> => Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k)));

/** Two charging sites 100 m and 200 m away: the first with a status, the second without. */
const sites = (over: readonly Record<string, unknown>[]) => {
  const e = snap("listChargingOptions");
  return over.map((o, i) => {
    const x = e.data[i]!;
    const points = (x["chargePoints"] as Record<string, unknown>[]).slice(0, 1).map((p) => ({ ...p, availability: i === 0 ? { state: "available", observedAt: e.meta.generatedAt } : null }));
    return { ...without(x, "alsoFamilies"), id: `s${String(i)}`, distanceM: 100 * (i + 1), chargePoints: points, bay: null, ...o };
  });
};
const charging = (over: readonly Record<string, unknown>[], attribution: readonly ReturnType<typeof credit>[]) => readOf(snap("listChargingOptions"), sites(over), attribution);

/** Two car parks with a count, the first's from another source than its list. */
const parks = (over: readonly Record<string, unknown>[], attribution: readonly ReturnType<typeof credit>[]) => {
  const e = snap("listParkingOptions");
  const x = without(e.data[0]!, "alsoSourceFamilies", "forecast", "nearestCharging", "nearbyAmenities");
  return readOf(e, over.map((o, i) => ({ ...x, id: `p${String(i)}`, name: `Parkhaus ${String(i)}`, kind: "garage", distanceM: 100 * (i + 1), termsRequired: false, ...o })), attribution);
};
const count = (sourceFamily?: string) => ({ free: 5, total: 50, percent: null, state: "free", observedAt: NOW.toISOString(), ...(sourceFamily === undefined ? {} : { sourceFamily }) });

describe("a row's sources", () => {
  it("are its own, its status's, its copies' and its report's, each once", () => {
    expect(familiesOfRow({ sourceFamily: "a", alsoFamilies: ["b", "a"], alsoFrom: ["c"], alsoSourceFamilies: ["d", 1], occupancy: { sourceFamily: "e" } })).toEqual(["a", "b", "c", "d", "e"]);
    expect(familiesOfRow({ sourceFamily: "a", occupancy: null })).toEqual(["a"]);
  });

  it("some rows of an answer keep the lines of their own sources, not of the rows left out", () => {
    const r = charging([{ sourceFamily: "s1", alsoFamilies: ["d1"] }, { sourceFamily: "s2", alsoFamilies: ["d2"] }], ["s1", "d1", "s2", "d2"].map((f) => credit(f, "energy")));
    expect(withRows(r, [(r.data as Record<string, unknown>[])[0]!]).meta.attribution.map((a) => a.family)).toEqual(["s1", "d1"]);
  });

  it("a live part whose source is not named owes the answer's lines of its domain that no row names, never a share-alike one", () => {
    const r = charging([{ sourceFamily: "s1" }, { sourceFamily: "s2" }], [credit("s1", "energy"), credit("s2", "energy"), credit("d1", "energy"), credit("osm", "places"), credit("sa", "parking", "SA", true)]);
    const [withStatus, plain] = r.data as Record<string, unknown>[];
    expect([...creditedFamilies(r, [withStatus])]).toEqual(["s1", "d1"]);
    expect([...creditedFamilies(r, [plain])]).toEqual(["s2"]);
  });
});

describe("the place page's charging card", () => {
  const four = ["s1", "d1", "s2", "d2"].map((f) => credit(f, "energy"));

  it("credits the source of a site's status beside the site's own", () => {
    expect(lines(card("charging", charging([{ sourceFamily: "s1", alsoFamilies: ["d1"] }, { sourceFamily: "s2", alsoFamilies: [] }], four)))).toEqual(["Zeile s1", "Zeile d1", "Zeile s2"]);
  });

  it("credits it from an answer that does not name it on the row (viafrei-api up to 2.22)", () => {
    expect(lines(card("charging", charging([{ sourceFamily: "s1" }, { sourceFamily: "s2" }], four.slice(0, 3))))).toEqual(["Zeile s1", "Zeile d1", "Zeile s2"]);
  });

  it("prints a line two feeds share once", () => {
    const one = [credit("s1", "energy", "Eine Zeile"), credit("d1", "energy", "Eine Zeile")];
    expect(lines(card("charging", charging([{ sourceFamily: "s1", alsoFamilies: ["d1"] }], one)))).toEqual(["Eine Zeile"]);
  });
});

describe("the parking cards", () => {
  it("credit the live count's source beside the car park list's", () => {
    const four = ["p1", "o1", "p2", "o2"].map((f) => credit(f, "parking"));
    const r = parks([{ sourceFamily: "p1", alsoSourceFamilies: ["twin"], occupancy: count("o1") }, { sourceFamily: "p2", alsoSourceFamilies: [], occupancy: null }], [...four, credit("twin", "parking")]);
    expect(lines(card("parking", r))).toEqual(["Zeile p1", "Zeile o1", "Zeile p2", "Zeile twin"]);
    expect(lines(parkingChargingCard("de", r, null, NOW))).toEqual(["Zeile p1", "Zeile o1", "Zeile p2", "Zeile twin"]);
  });
});

describe("the live answer beside a card's question", () => {
  it("credits the source of the free charge points it states", () => {
    const r = charging([{ sourceFamily: "s1", alsoFamilies: ["d1"], address: { street: "Musterweg", number: "1", postcode: "50667", city: "Köln" }, summary: { maxPowerKw: 150 }, place: { status: { free: 2, occupied: 1, total: 3, stale: false } } }], [credit("s1", "energy"), credit("d1", "energy"), credit("other", "energy")]);
    const p = chargingAsk(r)?.projection;
    expect(p?.values).toMatchObject({ free: 2, total: 3 });
    expect(p?.sources).toEqual(["s1", "d1"]);
    expect(p?.attribution).toBe("Zeile s1 · Zeile d1");
  });

  it("credits the source of the free spaces it states", () => {
    const p = parkingAsk(parks([{ sourceFamily: "p1", alsoSourceFamilies: [], occupancy: count("o1") }], [credit("p1", "parking"), credit("o1", "parking"), credit("other", "parking")]), null)?.projection;
    expect(p?.values).toMatchObject({ free: 5, total: 50 });
    expect(p?.sources).toEqual(["p1", "o1"]);
    expect(p?.attribution).toBe("Zeile p1 · Zeile o1");
  });
});

describe("Trucklounge's readings, a feed with an ODbL line of its own", () => {
  const LINES = [credit("park_trucklounge_static", "parking", "Lkw-Parken", true), credit("park_trucklounge_dyn", "parking", "Lkw-Parken (Belegung)", true), credit("other", "parking")];
  const site = (occupancy: unknown) => ({ sourceFamily: "park_trucklounge_static", alsoSourceFamilies: [], kind: "truck_parking", name: "Truckpark Beispielfeld", capacityTruck: 60, occupancy });
  const BOTH = ["Lkw-Parken", "Lkw-Parken (Belegung)"];

  it("is credited by name in its block of the motorway page and in the place page's lorry card, whether or not the row names it", () => {
    for (const occupancy of [count("park_trucklounge_dyn"), count()]) {
      const r = parks([site(occupancy)], LINES);
      expect(lines(first(parkingCard("de", "A1", r, null, [], NOW), ".pcard__sa--trucklounge") ?? "")).toEqual(BOTH);
      expect(lines(card("lorry", r))).toEqual(BOTH);
    }
  });

  it("is not credited where no reading is shown", () => {
    const r = parks([site(null)], LINES);
    expect(lines(first(parkingCard("de", "A1", r, null, [], NOW), ".pcard__sa--trucklounge") ?? "")).toEqual(["Lkw-Parken"]);
    expect(lines(card("lorry", r))).toEqual(["Lkw-Parken"]);
  });
});

describe("the motorway page's example answer", () => {
  it("credits the source of the free lorry spaces it states", () => {
    const parking = parks([{ sourceFamily: "p1", alsoSourceFamilies: [], kind: "truck_parking", occupancy: count("o1") }], [credit("p1", "parking"), credit("o1", "parking"), credit("other", "parking")]);
    const cond = { ...parking, data: {}, stale: true };
    const qa = askExamples("de", { road: "A1", cond, list: null, counts: { closures: 0, jams: 0, roadworks: 0 } as never, reports: [], planned: null, junctions: null, truck: truckSpaceOf(parking, []), parking }, NOW);
    expect(qa.map((x) => x.by)).toContain("Zeile p1 · Zeile o1");
  });

  it("credits the source of every fast charger it counts, none of a slower site", () => {
    const from = charging([], ["s1", "s2", "s3"].map((f) => credit(f, "energy")));
    const site = (sourceFamily: string, maxPowerKw: number) => ({ siteId: sourceFamily, name: `Ladepark ${sourceFamily}`, sourceFamily, maxPowerKw });
    const read = { ...from, data: { sites: [site("s1", 150), site("s2", 300), site("s3", 22)] } };
    const qa = askExamples("de", { road: "A1", cond: { ...from, data: {}, stale: true }, list: null, counts: { closures: 0, jams: 0, roadworks: 0 } as never, reports: [], planned: null, junctions: null, fast: fastChargingOf(read), charging: read }, NOW);
    expect(qa.map((x) => x.by)).toContain("Zeile s1 · Zeile s2");
  });
});

describe("the motorway page's example of fast chargers", () => {
  const block = (families: readonly string[]): string => {
    const from = charging([], families.map((f) => ({ ...credit(f, "energy", `Ladepunkte: Betreiber ${f} via Mobilithek, CC0 1.0`), publisher: `Betreiber ${f}` })));
    const read = { ...from, data: { sites: families.map((f) => ({ siteId: f, name: `Ladepark ${f}`, sourceFamily: f, maxPowerKw: 300 })) } };
    return askHtml("de", { road: "A1", cond: { ...from, data: {}, stale: true }, list: null, counts: { closures: 0, jams: 0, roadworks: 0 } as never, reports: [], planned: null, junctions: null, fast: fastChargingOf(read), charging: read }, NOW);
  };

  it("names one or two sources whole in its source line", () => {
    for (const families of [["a"], ["a", "b"]]) {
      const html = block(families);
      expect(text(first(html, "p.motorway__src")!)).toBe(`Quelle: ${families.map((f) => `Ladepunkte: Betreiber ${f} via Mobilithek, CC0 1.0`).join(" · ")}`);
      expect(all(html, "details.sources")).toHaveLength(0);
    }
  });

  it("names more by their publishers in view, each whole line behind the cards' fold", () => {
    const html = block(["a", "b", "c"]);
    expect(text(first(html, "div.motorway__src .sources__line")!)).toBe("Daten: Betreiber a, Betreiber b, Betreiber c");
    expect(lines(first(html, "div.motorway__src details.sources")!)).toEqual(["a", "b", "c"].map((f) => `Ladepunkte: Betreiber ${f} via Mobilithek, CC0 1.0`));
    expect(all(html, ".credit")).toHaveLength(3);
  });
});

describe("the station page's charging half", () => {
  it("credits a site's status too, and rows of the filtered read from that read", () => {
    const own = charging([{ sourceFamily: "s1", alsoFamilies: ["d1"] }], [credit("s1", "energy"), credit("d1", "energy")]);
    expect(lines(parkingChargingCard("de", null, own, NOW))).toEqual(["Zeile s1", "Zeile d1"]);
    // a circle of 100 sites is not whole: a choice is answered by the API's filtered read
    const row = (own.data as Record<string, unknown>[])[0]!;
    const circle = { ...own, data: Array.from({ length: 100 }, (_, i) => ({ ...row, id: `c${String(i)}` })) };
    const filtered = charging([{ sourceFamily: "s9", alsoFamilies: ["d9"] }], [credit("s9", "energy"), credit("d9", "energy")]);
    const html = parkingChargingCard("de", null, circle, NOW, { operators: [], bands: [], plugs: [], freeNow: true }, filtered);
    expect(lines(html)).toEqual(["Zeile s9", "Zeile d9"]);
  });
});

describe("the motorway page", () => {
  it("counts a forecast's and a copy's source among those its rows name", () => {
    expect([...familiesIn({ stations: [{ sourceFamily: "a", forecastFamily: "f" }], sites: [{ sourceFamily: "p", alsoSourceFamilies: ["t"], occupancy: { sourceFamily: "o" } }] })]).toEqual(["a", "f", "p", "t", "o"]);
  });

  it("prints a line two feeds share once under a layer", () => {
    const r = charging([], [credit("a", "parking", "Eine Zeile"), credit("b", "parking", "Eine Zeile"), credit("c", "parking")]);
    expect(lines(creditLinesFor("de", r, new Set(["a", "b", "c"])))).toEqual(["Eine Zeile", "Zeile c"]);
  });
});
