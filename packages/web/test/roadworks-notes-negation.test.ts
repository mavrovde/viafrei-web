/**
 * 2.6.63 (review): a roadworks note says "no live delay". Cutting the phrase "no coordinates and no" out of the
 * landroad and saxony notes took the "no" with it in 20 of 22 languages, so the notes claimed a live delay. Every
 * roadworks note carries its language's negation, and the check goes red when one language loses it.
 */
import { describe, expect, it } from "vitest";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const KEYS = ["landroad", "saxony", "bwroad", "roadworks", "citywork"] as const;
/** The deck keys, written out so `t` sees literals (a template string is not a key, and `tsc -b` refuses it). */
const NOTE_KEY = {
  landroad: "connectPage.live.landroad.note",
  saxony: "connectPage.live.saxony.note",
  bwroad: "connectPage.live.bwroad.note",
  roadworks: "connectPage.live.roadworks.note",
  citywork: "connectPage.live.citywork.note",
} as const;
/** The negation word of each language, whole-word where the language has short words. */
const NEG: Record<string, RegExp> = {
  bg: /без/u, cs: /\bbez\b/u, da: /\b(ingen|uden)\b/u, de: /\b(keine|ohne)\b/u, el: /χωρίς/u, en: /\bno\b/u,
  es: /\bsin\b/u, fr: /\bsans\b/u, hr: /\bbez\b/u, hu: /nélkül/u, it: /\b(nessun|senza)\b/u, lt: /\bbe\b/u,
  lv: /\bbez\b/u, nl: /\b(geen|zonder)\b/u, pl: /\bbez\b/u, pt: /\bsem\b/u, ro: /fără/u, ru: /без/u,
  sk: /\bbez\b/u, sr: /без/u, tr: /\byok\b/u, uk: /без/u,
};

/** Every note that has lost its negation, by language. Empty when none has. */
function lost(read: (lang: string, key: string) => string): string[] {
  const out: string[] = [];
  for (const lang of LIVE_LANGS) {
    if (lang === "de" || NEG[lang]) {
      for (const key of KEYS) if (!NEG[lang]!.test(read(lang, key))) out.push(`${lang}: ${key}`);
    }
  }
  return out;
}
const note = (lang: string, key: string): string => t(lang as (typeof LIVE_LANGS)[number], NOTE_KEY[key as (typeof KEYS)[number]]);

describe("every roadworks note keeps its language's negation of the live delay (2.6.63 review)", () => {
  it("has a negation pattern for every live language", () => {
    for (const lang of LIVE_LANGS) expect(NEG[lang], lang).toBeDefined();
  });

  it("says no live delay in every language, on every roadworks card", () => {
    expect(lost(note)).toEqual([]);
  });

  it("goes red when one language loses it (mutant, run inline)", () => {
    const mutated = (lang: string, key: string): string =>
      lang === "de" && key === "landroad" ? note(lang, key).replace(/keine /u, "") : lang === "es" && key === "saxony" ? note(lang, key).replace(/sin /u, "") : note(lang, key);
    expect(lost(mutated)).toEqual(["de: landroad", "es: saxony"]);
  });
});
