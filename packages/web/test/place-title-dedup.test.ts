/**
 * #564 duplicate-heading cleanup (owner redesign, 2026-12-06): a place page's own H1 already names the place
 * (`PageHead`), so `dropPlaceTitle` removes the fragment's own "Für: <Ort>" heading before the fragment reaches
 * `PlaceBlock` there — the home keeps it (`PlacePage.astro` calls it, `Home.astro` does not). The cards' section is
 * then labelled by the H1, and the self-link stays in the markup, hidden: the fuel card's script finds the place by it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dropPlaceTitle } from "../src/lib/place-head.js";

const CARDS = '<article class="pcard" id="pcard-fuel"></article>';
const OPEN = '<section class="place" id="place-cards" aria-labelledby="place-title">';
const TITLE = '<h2 class="place__title" id="place-title">Für: <span translate="no">Berlin</span></h2>';
const SHARE = '<p class="place__share"><a class="place__page" href="/de/place/berlin">Seite dieses Ortes</a></p>';

describe("dropPlaceTitle", () => {
  it("drops the heading, labels the section by the H1 and hides the self-link the fuel script reads", () => {
    const out = dropPlaceTitle(`${OPEN}${TITLE}${SHARE}${CARDS}</section>`, "place-name");
    expect(out).toBe(`<section class="place" id="place-cards" aria-labelledby="place-name"><p class="place__share" hidden><a class="place__page" href="/de/place/berlin">Seite dieses Ortes</a></p>${CARDS}</section>`);
    // nothing points at the heading that is gone; the fuel script's `a.place__page` is still there (lib/place-fuel.ts)
    expect(out).not.toContain("place-title");
    expect(out).toMatch(/<a class="place__page" href="\/de\/place\/berlin">/u);
  });
  it("drops the heading alone when the fragment carries no self-link", () => {
    expect(dropPlaceTitle(`${OPEN}${TITLE}${CARDS}</section>`, "place-name")).toBe(`<section class="place" id="place-cards" aria-labelledby="place-name">${CARDS}</section>`);
  });
  it("leaves a fragment without the heading unchanged — the label and the link included", () => {
    const html = `${OPEN}${SHARE}${CARDS}</section>`;
    expect(dropPlaceTitle(html, "place-name")).toBe(html);
    expect(dropPlaceTitle(CARDS, "place-name")).toBe(CARDS);
  });
  it("the place page gives its H1 the id it labels the cards by; the home drops nothing", () => {
    const page = readFileSync(new URL("../src/layouts/PlacePage.astro", import.meta.url), "utf8").replace(/\s+/gu, " ");
    expect(page).toContain('const PLACE_H1_ID = "place-name";');
    expect(page).toContain("h1Id={PLACE_H1_ID}");
    expect(page).toContain("dropPlaceTitle(lifted.html, PLACE_H1_ID)");
    expect(readFileSync(new URL("../src/layouts/Home.astro", import.meta.url), "utf8")).not.toContain("dropPlaceTitle");
  });
});
