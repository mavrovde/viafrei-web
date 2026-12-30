/** No translator touches a proper name in a heading: each stands marked, on every road and in every language (viafrei-web#358). */
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { motorwayHead, motorwayNames } from "../src/blocks/heads.js";
import { MOTORWAY_ENDS } from "../src/blocks/motorway-ends.js";
import { withNames } from "../src/shared/with-names.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const marked = (html: string): string[] => all(html, 'span[translate="no"]').map(text);

describe("the names in a text", () => {
  it("are marked where they stand as a word, the longer one first, the rest is escaped", () => {
    expect(withNames("A7 (Bad Hersfeld – Hersfeld) <jetzt>", ["Hersfeld", " Bad Hersfeld "])).toBe('A7 (<span translate="no">Bad Hersfeld</span> – <span translate="no">Hersfeld</span>) &lt;jetzt&gt;');
    expect(marked(withNames("Hofheim, Hof, Althof", ["Hof"]))).toEqual(["Hof"]);
    expect(marked(withNames("Weil (Rhein) & Co. bei Weil", ["Weil (Rhein) & Co."]))).toEqual(["Weil (Rhein) & Co."]);
  });
  it("none known, none marked", () => expect([withNames("a & b", []), withNames("a & b", [" "])]).toEqual(["a &amp; b", "a &amp; b"]));
});

describe("a motorway's heading", () => {
  it("has both ends marked wherever it names them", () => {
    let named = 0;
    for (const [road, ends] of Object.entries(MOTORWAY_ENDS)) for (const lang of LIVE_LANGS) {
      const { title } = motorwayHead(lang, road);
      if (!title.includes("(")) continue;
      named++;
      expect(marked(withNames(title, motorwayNames(road, null))), `${lang} ${road}: ${title}`).toEqual(ends);
    }
    expect(named).toBeGreaterThan(20);
  });
  it("has the exit's name marked, with its type mark and without", () => {
    expect(motorwayNames("A5", null)).toEqual([]);
    expect(marked(withNames("A5 Exit 12 Kassel-Nord", motorwayNames("A5", "AS Kassel-Nord")))).toEqual(["Kassel-Nord"]);
    expect(marked(withNames("A5 Rasthof Süd", motorwayNames("A5", "Rasthof Süd")))).toEqual(["Rasthof Süd"]);
  });
});

it("a heading keeps its words", () => expect(text(first(`<h1>${withNames("A7 (Ellund – Füssen) code ora:", ["Ellund", "Füssen"])}</h1>`, "h1")!)).toBe("A7 (Ellund – Füssen) code ora:"));
