/**
 * A departure's travel mode and its reading from the API's answer (`src/features/station/travel-mode.ts`, viafrei-web#13): the
 * route type first, the line and the category where the type says no more; a rail replacement bus before all.
 */
import { describe, expect, it } from "vitest";
import { departureOf } from "../src/features/station/departures.js";
import { isReplacementBus, type TravelMode, type TravelModeInput, travelModeOf } from "../src/features/station/travel-mode.js";

const r = (routeType: number | null, line: string | null = null, category: string | null = null): TravelModeInput => ({ routeType, line, category });

describe("a rail replacement bus", () => {
  it.each<[TravelModeInput, boolean]>([
    [r(714), true],
    [r(null, "Bus 1", "SEV"), true],
    [r(null, "1", " ev "), true],
    [r(3, "Bus SEV RE5"), true],
    [r(null, "Schienenersatzverkehr"), true],
    [r(null, "EV 3"), true],
    [r(3, "RE 5"), true],
    [r(700, "S1"), true],
    // a row known to be something else is not made a bus by a word in its line
    [r(2, "SEV"), false],
    [r(null, "Ersatz", "RE"), false],
    [r(3, "SEVEN"), false],
    [r(3, "42"), false],
    [r(null, "RE 5"), false],
  ])("%o → %s", (input, want) => {
    expect(isReplacementBus(input)).toBe(want);
  });
});

describe("a departure's travel mode", () => {
  it.each<[TravelModeInput, TravelMode]>([
    [r(714), "sev"],
    [r(1), "subway"],
    [r(402), "subway"],
    [r(0), "tram"],
    [r(900), "tram"],
    [r(3), "bus"],
    [r(101), "long"],
    [r(105), "long"],
    [r(109), "sbahn"],
    [r(2, "ICE 599"), "long"],
    [r(103, "IC 2023"), "long"],
    [r(106, "IC 2023"), "regional"],
    [r(2, "S 1"), "sbahn"],
    [r(2, "RE 5"), "regional"],
    [r(1500), "regional"],
    // no route type: the category, then the line's name
    [r(null, "42", "BUS"), "bus"],
    [r(null, "1", "S"), "sbahn"],
    [r(null, "S3"), "sbahn"],
    [r(null, "599", "ICE"), "long"],
    [r(null, "ICE 599"), "long"],
    [r(null, "1", "U"), "subway"],
    [r(null, "U 6"), "subway"],
    [r(null, "M10", "STR"), "tram"],
    [r(null, "M10", "tram"), "tram"],
    [r(null, "RB 23"), "regional"],
    [r(null, null, null), "regional"],
  ])("%o → %s", (input, want) => {
    expect(travelModeOf(input)).toBe(want);
  });
});

describe("a departure read from the answer", () => {
  it("a row without a planned time, or not a row, is none", () => {
    for (const x of [null, "x", [], {}, { plannedAt: "" }, { plannedAt: "yesterday" }, { plannedAt: 5 }]) expect(departureOf(x), JSON.stringify(x)).toBeNull();
  });

  it("a row's fields, trimmed; a delay only as a whole number; the live and forecast flags only when true", () => {
    const d = departureOf({ plannedAt: "2026-03-30T08:00:00Z", delayMin: 2.5, cancelled: "yes", realtime: true, noForecast: true, line: " RE 5 ", destination: " Köln ", platform: "  ", routeType: 2, category: "RE" });
    expect(d).toMatchObject({ aimed: new Date("2026-03-30T08:00:00Z"), delayMin: null, cancelled: false, live: true, noForecast: true, line: "RE 5", destination: "Köln", platform: null });
    expect(departureOf({ plannedAt: "2026-03-30T08:00:00Z", delayMin: 3, cancelled: true })).toMatchObject({ delayMin: 3, cancelled: true, live: false, noForecast: false, line: null });
  });
});
