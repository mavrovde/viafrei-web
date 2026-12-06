/**
 * #564 duplicate-heading cleanup (owner redesign, 2026-12-06): a place page's own H1 already names the place
 * (`PageHead`), so `dropPlaceTitle` removes the fragment's own "Für: <Ort>" heading and its self-link before the
 * fragment reaches `PlaceBlock` there — the home keeps both (`PlacePage.astro` calls it, `Home.astro` does not).
 */
import { describe, expect, it } from "vitest";
import { dropPlaceTitle } from "../src/lib/place-head.js";

const CARDS = '<article class="pcard" id="pcard-fuel"></article>';

describe("dropPlaceTitle", () => {
  it("drops the heading and the self-link that follows it, keeping the cards after them", () => {
    const html = `<h2 class="place__title" id="place-title">Für: <span translate="no">Berlin</span></h2><p class="place__share"><a class="place__page" href="/de/place/berlin">Seite dieses Ortes</a></p>${CARDS}`;
    expect(dropPlaceTitle(html)).toBe(CARDS);
  });
  it("drops the heading alone when the fragment carries no self-link", () => {
    const html = `<h2 class="place__title" id="place-title">Für: <span translate="no">Berlin</span></h2>${CARDS}`;
    expect(dropPlaceTitle(html)).toBe(CARDS);
  });
  it("leaves a fragment with neither unchanged", () => {
    expect(dropPlaceTitle(CARDS)).toBe(CARDS);
  });
  it("drops only the first heading, were there ever two (defensive: the digest prints one)", () => {
    const html = `<h2 class="place__title">Für: Berlin</h2><p class="place__share"><a href="/de/place/berlin">Seite</a></p>${CARDS}<h2 class="place__title">Für: Köln</h2>`;
    expect(dropPlaceTitle(html)).toBe(`${CARDS}<h2 class="place__title">Für: Köln</h2>`);
  });
});
