/**
 * The fuel board's fixture and the pinned digest's report for an answer (`fuel-board-parity.test.ts`): the report is
 * built from the answer, field by field, as `analysis/digest.ts` builds it from its rows (`buildFuel`,
 * `buildFuelBoard`): the cheapest price's station is the answer's name and town, its sample the answer's
 * `sampleStations`, its window the answer's `sampleFrom` to `sampleTo`, each grade's last seen price its `newestPriceAt`.
 */
import { readFileSync } from "node:fs";
import { fuelBoardOf } from "../src/features/fuel-board/answer.js";
import { FUEL_STALE_AFTER_S } from "../src/features/fuel-board/rules.js";
import type { FuelBoard } from "../src/features/fuel-board/types.js";
import { appReference, type AppAny } from "./app-reference.js";
const { fuelAttribution, FUEL_BOARD_PER_LAND: PLATFORM_PER_LAND, seen } = await appReference(import.meta.url, "@viafrei/digest");

export const FIXTURE = JSON.parse(readFileSync(new URL("./fixtures/fuel-board.json", import.meta.url), "utf8")) as Record<string, unknown>;
export const board = (envelope: unknown = FIXTURE): FuelBoard => {
  const b = fuelBoardOf(envelope);
  if (b === null) throw new Error("the fixture's board does not hold");
  return b;
};

/** The digest's report for this answer, as its reads would have built it. */
export function reportOf(b: FuelBoard): AppAny {
  const now = new Date(Date.parse(b.meta.generatedAt));
  const at = (x: string): Date => new Date(Date.parse(x));
  const town = (t: { readonly ags: string; readonly name: string } | null) => (t === null ? null : { ags: t.ags, name: t.name });
  const grades = b.summary?.grades ?? [];
  const products = (["diesel", "e10", "e5"] as const).flatMap((code) => {
    const g = grades.find((x) => x.grade === code);
    if (g === undefined) return [];
    const c = g.cheapest;
    const cheapest =
      c === null ? null : { price: c.price, station: c.stationName, brand: c.brand, street: c.street, houseNo: c.houseNo, postcode: c.postcode, city: c.city, town: town(c.town), seen: seen(at(c.observedAt), now, FUEL_STALE_AFTER_S) };
    const s = b.summary;
    const median = g.median === null || s === null ? null : { price: g.median, stationCount: s.sampleStations, windowFrom: s.sampleFrom === null ? null : at(s.sampleFrom), windowTo: s.sampleTo === null ? null : at(s.sampleTo) };
    return [{ code, label: g.label, unit: g.unit, cheapest, median, lastSeen: seen(g.newestPriceAt === null ? null : at(g.newestPriceAt), now, FUEL_STALE_AFTER_S) }];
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
      perLand: PLATFORM_PER_LAND,
      windowSeconds: b.windowSeconds,
      heldSeconds: b.heldSeconds,
      gazetteerAttribution: gazetteer === undefined ? null : { licenceId: "bkg_gvisys", text: gazetteer.text, url: gazetteer.sourceUrl, purposeLimited: false },
    },
  } as unknown as AppAny;
}

