/**
 * The search texts of every motorway and place page fill a result in every language (#1310 B2: a German description of at
 * least 120 characters, any other of at least 110, none over 155), and French sets a no-break space before its colon
 * (#753), so the colon never starts a line and no ordinary space stands before it.
 */
import { describe, expect, it } from "vitest";
import { fullDescription, HEAD_DESCRIPTION_FULL, HEAD_DESCRIPTION_MAX, HEAD_DESCRIPTION_MIN, HEAD_TITLE_MAX, motorwayHead, placeDescription } from "../src/blocks/heads.js";
import { MOTORWAY_REGISTER } from "../src/site/motorways.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const least = (lang: string): number => (lang === "de" ? 120 : 110);
/** The place names the site links first, short and long. */
const PLACES = ["Köln", "Ulm", "Berlin", "Hamburg", "München", "Frankfurt am Main", "Leipzig", "Mönchengladbach"];

describe("the description of a motorway and of a place fills a search result", () => {
  it("every motorway of the register, in every language", () => {
    const roads = MOTORWAY_REGISTER;
    expect(roads.length).toBeGreaterThan(100);
    for (const lang of LIVE_LANGS)
      for (const road of roads) {
        const { title, description } = motorwayHead(lang, road);
        expect(description.length, `${lang} ${road}: ${description}`).toBeGreaterThanOrEqual(least(lang));
        expect(description.length, `${lang} ${road}: ${description}`).toBeLessThanOrEqual(HEAD_DESCRIPTION_MAX);
        expect(title.length, `${lang} ${road}: ${title}`).toBeLessThanOrEqual(HEAD_TITLE_MAX);
      }
  });

  it("the places of the cities' list, in every language", () => {
    for (const lang of LIVE_LANGS)
      for (const p of PLACES) {
        const d = placeDescription(lang, p);
        expect(d.length, `${lang} ${p}: ${d}`).toBeGreaterThanOrEqual(least(lang));
        expect(d.length, `${lang} ${p}: ${d}`).toBeLessThanOrEqual(HEAD_DESCRIPTION_MAX);
      }
  });

  it("takes the first form that fills the result, else the longest within the bounds", () => {
    const of = (n: number): string => `${"a".repeat(n - 1)}.`;
    expect(fullDescription([of(HEAD_DESCRIPTION_MAX + 1), of(HEAD_DESCRIPTION_FULL), of(HEAD_DESCRIPTION_MAX)])).toBe(of(HEAD_DESCRIPTION_FULL));
    expect(fullDescription([of(HEAD_DESCRIPTION_MIN), of(HEAD_DESCRIPTION_FULL - 1)])).toBe(of(HEAD_DESCRIPTION_FULL - 1));
    expect(fullDescription([of(HEAD_DESCRIPTION_MAX + 1), of(HEAD_DESCRIPTION_MAX + 9)])).toBe(of(HEAD_DESCRIPTION_MAX + 1));
  });
});

it("French: no ordinary space before a colon in any search text", () => {
  const texts: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") texts.push(v);
    else if (typeof v === "object" && v !== null) Object.values(v).forEach(walk);
  };
  walk(BLOCKS_COPY.fr.heads);
  expect(texts.length).toBeGreaterThan(20);
  for (const road of MOTORWAY_REGISTER) texts.push(motorwayHead("fr", road).title, motorwayHead("fr", road).description);
  for (const x of texts) expect(x).not.toContain(" :");
  expect(texts.some((x) => x.includes(" :"))).toBe(true);
});
