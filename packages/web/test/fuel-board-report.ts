/**
 * The fuel board's fixture and the pinned digest's report for an answer (`fuel-board-parity.test.ts`): the report is
 * built from the answer, field by field, as `analysis/digest.ts` builds it from its rows (`buildFuel`,
 * `buildFuelBoard`): the cheapest price's station is the answer's name and town, its sample the answer's
 * `sampleStations`, its window the answer's `windowSeconds` back from the answer's instant to the newest cheapest price.
 */
import { readFileSync } from "node:fs";
import { fuelAttribution, FUEL_BOARD_PER_LAND as DIGEST_PER_LAND, type renderFuelBoard, seen } from "@viafrei/digest";
import { FUEL_STALE_AFTER_S, fuelBoardOf, type FuelBoard } from "../src/blocks/fuel-board.js";

export const FIXTURE = JSON.parse(readFileSync(new URL("./fixtures/fuel-board.json", import.meta.url), "utf8")) as Record<string, unknown>;
export const board = (envelope: unknown = FIXTURE): FuelBoard => {
  const b = fuelBoardOf(envelope);
  if (b === null) throw new Error("the fixture's board does not hold");
  return b;
};

const LABELS = { diesel: "Diesel", e10: "Super E10", e5: "Super E5" } as const;

/** The digest's report for this answer, as its reads would have built it. */
export function reportOf(b: FuelBoard): Parameters<typeof renderFuelBoard>[0] {
  const now = new Date(Date.parse(b.meta.generatedAt));
  const at = (x: string): Date => new Date(Date.parse(x));
  const town = (t: { readonly ags: string; readonly name: string } | null) => (t === null ? null : { ags: t.ags, name: t.name });
  const grades = b.summary?.grades ?? [];
  const newest = grades.flatMap((g) => (g.cheapest === null ? [] : [at(g.cheapest.observedAt)])).reduce<Date | null>((x, d) => (x === null || d > x ? d : x), null);
  const products = (["diesel", "e10", "e5"] as const).flatMap((code) => {
    const g = grades.find((x) => x.grade === code);
    if (g === undefined) return [];
    const c = g.cheapest;
    const cheapest =
      c === null ? null : { price: c.price, station: c.stationName, brand: null, street: null, houseNo: null, postcode: null, city: c.town?.name ?? null, town: town(c.town), seen: seen(at(c.observedAt), now, FUEL_STALE_AFTER_S) };
    const median = g.median === null || b.summary === null ? null : { price: g.median, stationCount: b.summary.sampleStations, windowFrom: new Date(now.getTime() - b.summary.windowSeconds * 1000), windowTo: newest };
    return [{ code, label: LABELS[code], unit: "EUR/l", cheapest, median, lastSeen: cheapest?.seen ?? seen(null, now, FUEL_STALE_AFTER_S) }];
  });
  const gazetteer = b.meta.attribution.find((a) => a.family === "bkg_gvisys");
  const lands = b.lands.map((l) => ({
    ags: l.ags,
    name: l.name,
    nameEn: l.nameEn,
    held: l.heldCount,
    stations: l.stations.map((s) => ({
      brand: s.brand,
      name: s.name,
      street: s.street,
      houseNo: s.houseNo,
      postcode: s.postcode,
      city: s.city,
      prices: Object.fromEntries(Object.entries(s.prices).filter(([, p]) => p !== null)),
      seen: seen(at(s.observedAt), now, FUEL_STALE_AFTER_S),
      current: s.current,
      town: town(s.town),
    })),
  }));
  return {
    at: now,
    fuel: { unavailable: false, products, attribution: fuelAttribution(), windowSeconds: b.windowSeconds },
    fuelBoard: {
      unavailable: false,
      lands,
      held: lands.reduce((n, l) => n + l.held, 0),
      unplaced: b.unplacedCount,
      perLand: DIGEST_PER_LAND,
      windowSeconds: b.windowSeconds,
      heldSeconds: b.heldSeconds,
      gazetteerAttribution: gazetteer === undefined ? null : { licenceId: "bkg_gvisys", text: gazetteer.text, url: gazetteer.sourceUrl, purposeLimited: false },
    },
  } as unknown as Parameters<typeof renderFuelBoard>[0];
}

