/**
 * The stand-in world's station board choices and Köln charging pages answer as viafrei-api does (SYNTHETIC rows):
 * - the board's step-free count (`BoardChoices.stepFree`, the API's `ChoicesOf`): the rows at a track the register calls
 *   step-free whose lifts work or that no lift names (Köln Hbf: track 6, its two elevators working); null for a station
 *   without a register; the `step_free` filter keeps those rows alone
 * - every planted Köln charging site carries its page slug (`ChargingSite.slug`, filled for the site's key), the slug
 *   v0.11.7's keyed rule gave it, and `getChargingSite` answers that site by it, so the place card's names link pages
 *   that exist
 */
import { describe, expect, it } from "vitest";
import { chargingOptions, plantedCharging } from "../e2e/api-world-energy.js";
import { stationDepartures } from "../e2e/api-world-station.js";

type Board = { readonly window: { readonly matched: number; readonly choices: { readonly stepFree: number | null } | null }; readonly departures: readonly { readonly platform: string | null }[] };
const board = (id: string, q: string): Board => stationDepartures(id, new URLSearchParams(q), { windowed: true }) as unknown as Board;

describe("the world's station board choices", () => {
  it("counts Köln Hbf's departures from its step-free track 6 (two in the hour) as the step-free choice", () => {
    const b = board("koeln-hbf", "limit=15&choices=true");
    expect(b.window.choices?.stepFree).toBe(2);
    // the count is the rows the step-free filter keeps
    const sf = board("koeln-hbf", "limit=15&choices=true&step_free=true");
    expect(sf.window.matched).toBe(2);
    expect(sf.departures.map((d) => d.platform)).toEqual(["6", "6"]);
    expect(sf.window.choices?.stepFree).toBe(2);
  });
  it("gives no step-free choice for a station without a register, and none without choices asked", () => {
    expect(board("koeln-neumarkt", "limit=15&choices=true").window.choices?.stepFree).toBeNull();
    expect(board("koeln-hbf", "limit=15").window.choices).toBeNull();
  });
  it("keeps no row under the issues filter: the plan holds no disruption", () => {
    expect(board("koeln-hbf", "limit=15&choices=true&issues=true").window.matched).toBe(0);
  });
});

describe("the world's Köln charging pages", () => {
  it("gives every planted site its page slug, and answers each slug with that site", () => {
    const c = chargingOptions(new URLSearchParams("at=50.93333,6.95&radius_m=20000&limit=100"));
    const rows = (c?.rows ?? []) as readonly Readonly<Record<string, unknown>>[];
    expect(rows.length).toBe(9);
    expect(rows.find((x) => x["name"] === "Ladepark Köln-Deutz")?.["slug"]).toBe("rheinenergie-koeln-deutz-muelheimer-str-yddehaviuu");
    for (const x of rows) {
      expect(typeof x["slug"], String(x["name"])).toBe("string");
      expect(plantedCharging(x["slug"] as string, "de")?.["name"]).toBe(x["name"]);
    }
    expect(new Set(rows.map((x) => x["slug"])).size).toBe(rows.length);
    // one site states when its data was published, the others do not: the browser runs show both
    expect(rows.filter((x) => x["sourceVersion"] !== null).map((x) => x["name"])).toEqual(["Ladepark Köln-Deutz"]);
    expect(plantedCharging("no-such-page", "de")).toBeUndefined();
  });
});
