/**
 * The language check (`e2e/language-purity.ts`) on a register line that names its year of retrieval: a recorded answer
 * keeps the year it was read in, whatever year the check runs in, and only the licence's own words pass with it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { judge } from "../e2e/language-purity.js";

const LINE = "LKW-Parken: © Lkw-Parken BAB Deutschland {Jahr} — GeoNutzV, Daten verändert";
const on = (text: string): string[] => judge("en", { pageLang: "en", texts: [], names: [], otherLang: [{ lang: "de", text }] }, [LINE]).map((f) => f.why);
const GERMAN = ["German-marked text that is not licence text"];

afterEach(() => vi.useRealTimers());

describe("a credit line with the year its answer was read in", () => {
  for (const now of ["2026-12-31T12:00:00Z", "2027-01-01T12:00:00Z", "2028-01-01T12:00:00Z"]) {
    it(`is licence text on ${now.slice(0, 10)}, with this year or an earlier one`, () => {
      vi.useFakeTimers({ now: new Date(now) });
      expect(on(LINE.replace("{Jahr}", "2026"))).toEqual([]);
      expect(on(LINE.replace("{Jahr}", now.slice(0, 4)))).toEqual([]);
      // no year to come, none before the first recording, no token, no word beside it
      for (const no of ["2029", "2025"]) expect(on(LINE.replace("{Jahr}", no)), no).toEqual(GERMAN);
      expect(on(LINE)).toEqual(GERMAN);
      expect(on(`${LINE.replace("{Jahr}", "2026")} Vollsperrung`)).toEqual(GERMAN);
    });
  }
});
