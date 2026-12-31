/**
 * #1182 part 2: the fuel index (`/<lang>/fuel`) opens with the visitor's place, then the cities, then the board.
 *
 * The place's prices are person-gated (#1065 PF1/PF2, #1076 S1–S5, the MTS-K "auf Useraktion"): the planted digest's
 * cards DO carry prices and a station, and none of it may reach the document — only the fuel card's frame, whose
 * figures `placeFuelScript()` asks for when the slot is in view. A crawler, Do-Not-Track or GPC request is asked for
 * no place and gets no slot. The digest is a stub; nothing here reaches a provider.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fuelCitiesHtml, fuelHereHtml } from "../src/lib/fuel-index.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { POPULAR_PLACES, placePath, popularSlug } from "../src/site/places.js";

/** A price figure as any card prints one: "1,749 €", "1.749 €", "1,74 €/l". */
const PRICE = /\d[,.]\d{2,3}\s*(?:€|&euro;|EUR)/u;


describe("#1182 fuel index: the visitor's place, person-gated", () => {

  it("the place link matches the script's own pattern for every language", () => {
    for (const lang of LIVE_LANGS) {
      const href = /<a class="place__page" href="([^"]+)"/u.exec(fuelHereHtml(lang, { label: "Alsdorf", slug: "alsdorf" }))?.[1] ?? "";
      expect(href, lang).toMatch(/^\/([a-z]{2})\/place\/([a-z0-9-]+)$/u);
    }
  });


});

describe("#1182 fuel index: the cities", () => {
  it("every big city's page on fuel, by its own name, and no figure; its own page while no station is counted there", () => {
    for (const lang of LIVE_LANGS) {
      const html = fuelCitiesHtml(lang, (slug) => slug !== "koeln");
      for (const p of POPULAR_PLACES) expect(html, lang).toContain(`href="${placePath(lang, popularSlug(p))}${p.name === "Köln" ? "" : "/fuel"}"`);
      expect(html, lang).not.toMatch(PRICE);
    }
  });
});

describe("#1182 fuel index: the page", () => {
  const src = readFileSync(fileURLToPath(new URL("../src/layouts/FuelPage.astro", import.meta.url)), "utf8");
  it("the place first, then the cities, then the board; the fuel script only with a slot; never cached for another visitor", () => {
    const here = src.indexOf("fuelHereHtml(lang, here)");
    const cities = src.indexOf("fuelCitiesHtml(lang,");
    // the board's section, `id="board"`, is built by `fuelBoardSectionHtml` since the ruling of 2026-11-08 (B2)
    const board = src.indexOf("fuelBoardSectionHtml(lang,");
    expect(here).toBeGreaterThan(0);
    expect(cities).toBeGreaterThan(here);
    expect(board).toBeGreaterThan(cities);
    expect(src).toContain("PLACE_FUEL_FRAGMENT_ON && here !== null");
    expect(src).toContain("{fuelScript && <script is:inline set:html={placeFuelScript()} />}");
    expect(src).toContain('headers.set("Cache-Control", "private, no-store")');
    expect(src).toContain('headers.set("Vary", "Accept-Language, X-Forwarded-For")');
    // C5 stays: no cached copy of the board outlives its prices
    expect(src).toContain('robots="noarchive"');
  });
});
