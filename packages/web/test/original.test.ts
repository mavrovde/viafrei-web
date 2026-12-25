import { describe, expect, it } from "vitest";
import { pageWords, showsOriginal } from "../src/i18n/original.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const done = (language: string, text: string | null) => ({ language, state: "done" as const, text });

describe("original or translation (i18n/original.ts)", () => {
  it("only the German page prints the publishers' words as they are", () => {
    expect(LIVE_LANGS.filter(showsOriginal)).toEqual(["de"]);
  });
  it("the German page prints the original, whatever translation came with it", () => {
    expect(pageWords("de", "Vollsperrung", done("de", "etwas anderes"))).toEqual({ by: "publisher", text: "Vollsperrung" });
    expect(pageWords("de", "Vollsperrung", null)).toEqual({ by: "publisher", text: "Vollsperrung" });
  });
  it("another page prints the translation into its own language, and never the original", () => {
    expect(pageWords("pl", "Vollsperrung", done("pl", " Droga zamknięta "))).toEqual({ by: "translation", text: "Droga zamknięta" });
    expect(pageWords("pl", "Vollsperrung", done("en", "Road closed"))).toEqual({ by: "none", pending: false });
    for (const text of [null, "", "  "]) expect(pageWords("pl", "Vollsperrung", done("pl", text))).toEqual({ by: "none", pending: false });
  });
  it("without one it says whether one is being made", () => {
    expect(pageWords("pl", "Vollsperrung", { language: "pl", state: "pending", text: null })).toEqual({ by: "none", pending: true });
    expect(pageWords("pl", "Vollsperrung", { language: "pl", state: "none", text: null })).toEqual({ by: "none", pending: false });
    expect(pageWords("pl", "Vollsperrung", undefined)).toEqual({ by: "none", pending: false });
  });
});
