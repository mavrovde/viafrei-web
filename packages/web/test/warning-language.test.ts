/**
 * An official warning in the reader's language: the DWD's own English text on the English pages, what
 * it warns of in the page's words on the others, on the motorway, place and Land pages and around a position. SYNTHETIC rows.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { weatherCard as motorwayWeather } from "../src/blocks/motorway-page.js";
import { renderPlaceCards } from "../src/blocks/place-cards.js";
import { weatherCard as stateWeather } from "../src/blocks/state-page.js";
import { hazardWord } from "../src/blocks/weather-words.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-12-24T07:00:00Z");
const ENGLISH = { headline: "Official WARNING of HEAVY RAIN", description: "There is a risk of persistent rain.", instruction: null, sourceFamily: "dwd_warnings_en", unaltered: true };
const WARNING = { headline: "Amtliche WARNUNG vor DAUERREGEN", description: "Es tritt Dauerregen auf.", event: "DAUERREGEN", hazard: "rain", level: 2, levelName: "Markantes Wetter", inForce: true, validity: { from: "2026-12-24T01:00:00Z", until: "2026-12-24T20:00:00Z" }, sourceFamily: "dwd_warnings", english: ENGLISH };
type Row = Record<string, unknown>;
const read = (op: string, data: Row): BlockRead => {
  const s = snapshotOf<{ data: Row; meta: BlockRead["meta"] }>(op)!;
  return { data: { ...s.data, ...data }, meta: { ...s.meta, notesByFamily: {} }, heldMs: 0, stale: false };
};
const motorway = (lang: Lang, w: Row = WARNING): string => motorwayWeather(lang, { ...read("getWeatherRisk", {}), data: { warnings: [{ warning: w, stretch: null, location: null }] } }, NOW);
const place = (lang: Lang, w: Row = WARNING): string => renderPlaceCards(lang, { roads: null, weather: read("getWeatherRisk", { lamp: "amber", warnings: [w], roadForecast: [] }), parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null }, { label: "Köln", slug: "koeln", now: NOW });

describe("an official warning in the reader's language", () => {
  it("English: the DWD's own English headline and text, no German", () => {
    const html = motorway("en");
    expect(text(first(html, "li .pcard__official")!)).toBe(ENGLISH.headline);
    expect(all(html, ".pcard__official").every((e) => e.attrs["lang"] === "en")).toBe(true);
    expect(html).toContain(ENGLISH.description);
    expect(html).not.toMatch(/DAUERREGEN|Dauerregen/u);
    expect(place("en")).toContain(ENGLISH.headline);
  });
  it("German: the DWD's German text alone", () => {
    const html = motorway("de");
    expect(html).toContain(WARNING.headline);
    expect(html).not.toContain(ENGLISH.headline);
  });
  it("every other language, and English without the DWD's own text: what it warns of in the page's words, the German behind the fold", () => {
    const altered = { ...WARNING, english: { ...ENGLISH, unaltered: false } };
    for (const [lang, w] of [...LIVE_LANGS.filter((l) => l !== "de" && l !== "en").map((l) => [l, WARNING] as const), ["en", altered] as const, ["en", { ...WARNING, english: null }] as const]) {
      const word = BLOCKS_COPY[lang].hazards.rain;
      const html = motorway(lang, w);
      expect(text(first(html, "li strong")!), lang).toBe(word);
      expect(html.replace(/<details[\s\S]*?<\/details>/gu, ""), lang).not.toContain("DAUERREGEN");
      expect(html, lang).toContain(WARNING.headline);
      expect(html, lang).not.toContain(ENGLISH.headline);
      expect(place(lang, w), lang).toContain(word);
      expect(stateWeather(lang, "05", read("listStateWeatherWarnings", { events: [{ event: "DAUERREGEN", level: 2, notices: 1, cells: 3, until: null }] }), NOW), lang).toContain(word);
    }
  });
  it("reads the DWD's event names; a name it does not know has no word", () => {
    const en = BLOCKS_COPY.en.hazards;
    const of: Readonly<Record<string, string | null>> = { "SCHWERES GEWITTER mit ORKANBÖEN und HEFTIGEM STARKREGEN": en.thunderstorm, GLATTEIS: en.ice, GLÄTTE: en.ice, SCHNEEVERWEHUNG: en.snow, STURMBÖEN: en.wind, NEBEL: en.fog, "STRENGER FROST": en.frost, HITZE: en.heat, "UV-INDEX": en.uv, "STARKES TAUWETTER": en.flood, "ergiebiger Dauerregen": en.rain, SONSTIGES: null };
    for (const [event, word] of Object.entries(of)) expect(hazardWord("en", null, event), event).toBe(word);
    expect(hazardWord("en", "other", "FROST")).toBe(en.frost);
    expect(hazardWord("en", "constructor")).toBeNull();
  });
});
