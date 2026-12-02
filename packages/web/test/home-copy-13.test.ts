/**
 * The home tiles' words in all 22 languages (viafrei-web#13): every catalogue holds the German one's keys, each
 * string non-empty and with exactly the German string's placeholders.
 */
import { describe, expect, it } from "vitest";
import { HOME_COPY, tt } from "../src/home/copy.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";

const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
const de = HOME_COPY.de;

describe("the home copy", () => {
  it("has a catalogue for every live language", () => {
    expect(Object.keys(HOME_COPY).sort()).toEqual([...LIVE_LANGS].sort());
    expect(LIVE_LANGS.length).toBe(22);
  });

  it.each([...LIVE_LANGS])("%s holds every tile key with the German placeholders, none empty", (lang: Lang) => {
    const c = HOME_COPY[lang];
    expect(Object.keys(c.tiles).sort()).toEqual(Object.keys(de.tiles).sort());
    for (const [k, v] of Object.entries(de.tiles)) {
      const own = (c.tiles as Readonly<Record<string, string>>)[k] ?? "";
      expect(own.trim(), `${lang} ${k}`).not.toBe("");
      expect(holes(own), `${lang} ${k}`).toEqual(holes(v));
    }
    expect(Object.keys(c.cityNames).sort()).toEqual(Object.keys(de.cityNames).sort());
    expect(c.motorwayBadge).toContain("{road}");
    if (lang !== "de") {
      expect(c.fuelWords, lang).not.toBeNull();
      // German writes its own grade words (its fuelWords is null); every other catalogue holds English's units and grades, none empty
      const enFuel = HOME_COPY.en.fuelWords;
      expect(Object.keys(c.fuelWords?.units ?? {}).sort(), `${lang} fuelWords.units`).toEqual(Object.keys(enFuel?.units ?? {}).sort());
      expect(Object.keys(c.fuelWords?.grades ?? {}).sort(), `${lang} fuelWords.grades`).toEqual(Object.keys(enFuel?.grades ?? {}).sort());
      expect(Object.keys(enFuel?.grades ?? {}).length).toBeGreaterThan(0);
      for (const v of [...Object.values(c.fuelWords?.units ?? {}), ...Object.values(c.fuelWords?.grades ?? {})]) expect(v.trim(), lang).not.toBe("");
      expect(Object.keys(c.roadworks ?? {}).length, lang).toBe(Object.keys(HOME_COPY.en.roadworks ?? {}).length);
    }
  });

  it("refuses a hole left unfilled", () => {
    expect(() => tt("en", "tile.ago", {})).toThrow();
    expect(tt("en", "tile.withheld")).toBe("not available");
  });
});
