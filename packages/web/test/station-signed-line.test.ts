/**
 * The station page's board names a line as its sign reads (prod 0.11.7, the main app's `lineHtml`, owner 2026-10-26):
 * the mode word before a tram, U-Bahn or bus name that does not already say it ("Straßenbahn 16", "Bus 3A"); a train,
 * a replacement bus and a "U2" keep their line. The place card's board keeps the bare name. Before: every board showed
 * the bare "16".
 */
import { describe, expect, it } from "vitest";
import type { Departure } from "../src/features/station/departures.js";
import { departuresTable } from "../src/features/station/departures-table.js";
import { signedLine } from "../src/features/station/line-badge.js";
import type { TravelMode } from "../src/features/station/travel-mode.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const NOW = new Date("2026-10-03T08:00:00.000Z");
const dep = (line: string, travel: TravelMode): Departure => ({ aimed: new Date(NOW.getTime() + 6 * 60_000), delayMin: null, cancelled: false, live: false, noForecast: false, line, destination: "Bonn-Bad Godesberg", platform: "11", travel });
const badges = (html: string): string[] => [...html.matchAll(/<span class="pcard__badgetext" translate="no">([^<]*)<\/span>/gu)].map((m) => m[1] ?? "");

describe("signedLine", () => {
  it("puts the mode word before a tram, U-Bahn or bus name", () => {
    expect(signedLine("de", "16", "tram")).toBe("Straßenbahn 16");
    expect(signedLine("de", "3A", "bus")).toBe("Bus 3A");
    expect(signedLine("de", "M4", "subway")).toBe("U-Bahn M4");
    expect(signedLine("en", " 16 ", "tram")).toBe(`${BLOCKS_COPY.en.place.stations.mode.tram} 16`);
  });
  it("keeps a train's, a replacement bus's and a U-numbered line as given", () => {
    for (const [line, mode] of [["RE5", "regional"], ["ICE 594", "long"], ["S11", "sbahn"], ["RE8", "sev"], ["U2", "subway"], ["U 5", "tram"]] as const) expect(signedLine("de", line, mode)).toBe(line);
  });
  it("keeps a name that already starts with its mode's word, the sign's or the page's", () => {
    for (const [line, mode] of [["Bus 3A", "bus"], ["BUS 132", "bus"], ["Tram 16", "tram"], ["STR 16", "tram"], ["Straßenbahn 1", "tram"], ["U-Bahn 5", "subway"]] as const) expect(signedLine("de", line, mode)).toBe(line);
    expect(signedLine("en", `${BLOCKS_COPY.en.place.stations.mode.tram} 7`, "tram")).toBe(`${BLOCKS_COPY.en.place.stations.mode.tram} 7`);
    // a word that only begins the name is not its mode's word
    expect(signedLine("de", "Busshuttle", "bus")).toBe("Bus Busshuttle");
    expect(signedLine("de", "Strand 3", "tram")).toBe("Straßenbahn Strand 3");
  });
  it("has the mode word in every language", () => {
    for (const lang of LIVE_LANGS) {
      const w = BLOCKS_COPY[lang].place.stations.mode;
      for (const m of ["tram", "subway", "bus"] as const) expect(w[m], `${lang} ${m}`).toMatch(/\S/u);
      expect(signedLine(lang, "16", "tram")).toBe(`${w.tram} 16`);
    }
  });
});

describe("the board's line column", () => {
  const rows = [dep("16", "tram"), dep("RE5", "regional")];
  it("the station page's board (signed) reads the sign", () => {
    expect(badges(departuresTable("de", rows, NOW, null, { signed: true }))).toEqual(["Straßenbahn 16", "RE5"]);
  });
  it("the place card's board keeps the bare name", () => {
    expect(badges(departuresTable("de", rows, NOW))).toEqual(["16", "RE5"]);
  });
});
