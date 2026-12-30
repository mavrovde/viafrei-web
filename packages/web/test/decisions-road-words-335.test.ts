/** The words several cards share: a junction's name, what a warning is of, the facts of roadworks, where a point lies, and which sources say something of their own data. */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { junctionLinkHtml, junctionNameHtml, sectionNameHtml, typedJunction, wholeJunction } from "../src/blocks/junction-name.js";
import { statingFamilies } from "../src/blocks/road-statements.js";
import { englishOf, eventHtml, germanFoldHtml, hazardWord } from "../src/blocks/weather-words.js";
import { whereaboutsOf, whereaboutsReadOf } from "../src/blocks/whereabouts.js";
import { explanationOf, workFactsHtml, workTranslations } from "../src/blocks/work-facts.js";
import type { Situation } from "../src/features/situation/situation.js";
import { answer, each, links, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;

describe("a junction's name", () => {
  it.each<[string, { readonly type: string; readonly name: string } | null]>([
    ["  AS Köln-Mülheim ", { type: "AS", name: "Köln-Mülheim" }],
    ["AD. Hamburg-Ost", { type: "AD", name: "Hamburg-Ost" }],
    ["Köln-Ost   AK", { type: "AK", name: "Köln-Ost" }],
    ["AS", null],
    ["Asbach", null],
  ])("the type word in %s", (full, is) => expect(typedJunction(full)).toEqual(is));

  it.each<[string, { readonly name: string; readonly kind?: string | null }, string]>([
    ["the kind's word before the bare name", { name: " Falkensee ", kind: "junction" }, "AS Falkensee"],
    ["an interchange", { name: "Köln-Ost", kind: "interchange" }, "AK Köln-Ost"],
    ["a triangle", { name: "Potsdam", kind: "triangle" }, "AD Potsdam"],
    ["a name that carries its word", { name: "AK Köln-Ost", kind: "junction" }, "AK Köln-Ost"],
    ["a kind without one", { name: "Köln", kind: "rest_area" }, "Köln"],
    ["no kind", { name: "Köln" }, "Köln"],
    ["none stated", { name: "Köln", kind: null }, "Köln"],
    ["no name", { name: " ", kind: "junction" }, " "],
  ])("named whole: %s", (_, j, whole) => expect(wholeJunction(j)).toBe(whole));

  it("as written on the German page, the type in the page's words on any other", () => {
    expect([junctionNameHtml("de", "AS Kassel"), junctionNameHtml("en", "AS Kassel"), junctionNameHtml("en", "AK Kassel"), junctionNameHtml("en", "AD Kassel"), junctionNameHtml("en", "Kassel")].map(words)).toEqual(["AS Kassel", "Kassel junction", "Kassel interchange", "Kassel interchange", "Kassel"]);
  });
  it("linked by the name alone, the type word beside the link", () => {
    for (const [full, line, name] of [["AK Kassel-West", "Kassel-West interchange", "Kassel-West"], ["Kassel", "Kassel", "Kassel"]] as const) {
      const html = junctionLinkHtml("en", full, "/x?a=1&b=2");
      expect(words(html)).toBe(line);
      expect(links(html)).toEqual([`${name} -> /x?a=1&b=2`]);
      expect([all(html, "a").map((a) => a.attrs["translate"]), all(html, "span")]).toEqual([["no"], []]);
    }
    expect(words(junctionLinkHtml("fr", "AS Kassel", "/x"))).toBe("sortie Kassel");
  });
  it("a section by both its ends; a name with a dash of its own is one name", () => {
    expect(["AK A – AS B", "AK A - AS B", "AS Köln-Ost", "A – B – C"].map((x) => words(sectionNameHtml("en", x)))).toEqual(["A interchange – B junction", "A interchange – B junction", "Köln-Ost junction", "A – B – C"]);
  });
});

describe("what a warning is of", () => {
  it.each<[string, unknown, unknown, string | null]>([
    ["by the answer's own word, before the event's name", "ice", "STURMBÖEN", "Glätte"],
    ["by the event's name where that word is not ours", "toString", "STURMBÖEN", "Wind und Sturm"],
    ["a thunderstorm before the gusts that come with it", null, "GEWITTER mit STURMBÖEN", "Gewitter"],
    ["black ice, no ice in a word", null, "GLATTEIS", "Glätte"],
    ["thaw before the snow it melts", null, "TAUWETTER, SCHNEE", "Hochwasser oder Tauwetter"],
    ["snow", null, "Snowfall", "Schneefall"],
    ["rain", null, "DAUERREGEN", "Starker Regen"],
    ["fog", null, "fog", "Nebel"],
    ["heat", null, "HITZE", "Hitze"],
    ["frost", null, "FROST", "Frost"],
    ["UV", null, "UV-Index", "Hohe UV-Belastung"],
    ["a name that says none", null, "Gewässer", null],
    ["no name", 5, null, null],
  ])("%s", (_, hazard, event, word) => expect(hazardWord("de", hazard, event)).toBe(word));

  it("an event: the DWD's own name, and on another page our word before it", () => {
    expect([eventHtml("de", "FROST"), eventHtml("en", "FROST"), eventHtml("en", "wind gusts"), eventHtml("fr", "wind gusts"), eventHtml("fr", "SONSTIGES"), eventHtml("de", null)].map(words)).toEqual(["FROST", "Frost: FROST (in German)", "wind gusts", "Vent et tempête: wind gusts", "SONSTIGES (en allemand)", ""]);
    expect([eventHtml("fr", "FROST"), eventHtml("fr", "wind gusts")].map((h) => all(h, "span[lang]").map((x) => x.attrs["lang"]))).toEqual([["de"], ["en"]]);
  });

  it("the DWD's English text only where it is its own, and has a headline", () => {
    const e = { unaltered: true, headline: " Frost ", description: "Cold." };
    expect(englishOf({ english: e })).toEqual({ headline: "Frost", description: "Cold.", row: e });
    expect(englishOf({ english: { ...e, description: null } })?.description).toBeNull();
    expect([englishOf({ english: { ...e, unaltered: false } }), englishOf({ english: { ...e, headline: " " } }), englishOf({ english: null }), englishOf({})]).toEqual([null, null, null, null]);
  });
  it("its German text behind a fold that says so beyond the German page; no fold without a text", () => {
    const of = (lang: "de" | "en"): readonly [string[], string[]] => {
      const html = germanFoldHtml(lang, ["Es wird kalt.", null, " ", undefined, "Gefahr."]);
      return [each(html, "summary"), all(html, 'p[lang="de"]').map(text)];
    };
    expect(of("de")).toEqual([["Was der DWD dazu schreibt"], ["Es wird kalt.", "Gefahr."]]);
    expect(of("en")).toEqual([["What the DWD says (in German)"], ["Es wird kalt.", "Gefahr."]]);
    expect([germanFoldHtml("de", []), germanFoldHtml("en", [null, " "])]).toEqual(["", ""]);
  });
});

describe("the facts of roadworks", () => {
  const row = (workFacts: unknown, o: Row = {}): Situation => ({ id: "w", kind: "roadworks", description: null, validity: { from: null, until: null }, ...o, workFacts }) as unknown as Situation;
  const T = { state: "done", language: "en", machine: true, text: "at night" };
  const html = (f: Row, lang: "de" | "en" = "de"): string => workFactsHtml(lang, row(f, { lengthM: 50 }), null, NOON);
  it("the limits stand out, a length does not", () => {
    const f = { remainingWidthM: 3, maxWeightT: 7.5, speedLimitKmh: 30 };
    expect([each(html(f), "strong"), words(html(f))]).toEqual([["Restbreite 3 m", "höchstens 7,5 t", "Tempo 30"], "Restbreite 3 m · höchstens 7,5 t · Tempo 30 · 50 m lang"]);
  });
  it("one end of a stretch is a place, two are a stretch, their names untranslated", () => {
    expect([{ from: "A" }, { to: "B" }, { from: "A", to: "B" }, {}].map((f) => words(html(f, "en")).replace(/^50 m long(?: · )?/u, ""))).toEqual(["at A", "at B", "from A to B", ""]);
    expect(all(html({ from: "A", to: "B" }, "en"), 'span[lang="de"][translate="no"]').map(text)).toEqual(["A", "B"]);
  });
  it("the hours: the translation, a text it only says again unmarked, else marked as German", () => {
    const hours = (o: Row, lang: "de" | "en" = "en"): readonly [string, number] => {
      const h = html({ hoursText: "nachts", ...o }, lang);
      return [words(h).split(": ").at(-1)!, all(h, 'span[lang="de"]').length];
    };
    expect([hours({ hoursTextTranslation: T }), hours({ hoursTextTranslation: { ...T, text: "nachts" } }), hours({}), hours({}, "de")]).toEqual([["at night", 0], ["nachts", 1], ["nachts (in German)", 1], ["nachts", 0]]);
  });
  it("their explanation: not without one, nor where the description says it", () => {
    expect([explanationOf(row({ explanation: " " }, { description: "Neu" })), explanationOf(row({ explanation: "Neu" }, { description: " Neu " })), explanationOf(row(null)), explanationOf(row({ explanation: "Neu" }, { description: "Alt" }))?.description]).toEqual([null, null, null, "Neu"]);
  });
  it("the translations shown under a list: none that only says its original again", () => {
    expect(workTranslations(row({ hoursText: "nachts", hoursTextTranslation: { ...T, text: "nachts" }, explanation: "Neu", explanationTranslation: { ...T, text: "New" } })).map((t) => t.text)).toEqual(["New"]);
    expect(workTranslations(row(null))).toEqual([]);
  });
});

describe("where a point lies", () => {
  const TOWN = { name: " Kassel ", slug: "kassel", sourceFamily: "bkg" };
  const EXIT = { road: "A7", number: "77", name: "Kassel-Nord", distanceM: 900, sourceFamily: "bast" };
  it("its town, its Land and its junction, each only where it is whole", () => {
    expect(whereaboutsOf({ gemeinde: TOWN, state: { code: "06", sourceFamily: "bkg" }, junction: EXIT })).toEqual({ town: { name: "Kassel", slug: "kassel", family: "bkg", inside: false }, land: { code: "06", family: "bkg" }, exit: { road: "A7", number: "77", name: "Kassel-Nord", metres: 900, family: "bast" } });
    expect([null, {}, { gemeinde: { slug: "kassel" }, state: { code: "17" }, junction: { ...EXIT, road: "B7" } }].map(whereaboutsOf)).toEqual(Array.from({ length: 3 }, () => ({ town: null, land: null, exit: null })));
    expect(whereaboutsOf({ gemeinde: { ...TOWN, inside: true } }).town?.inside).toBe(true);
    for (const lost of ["road", "name", "distanceM"]) expect(whereaboutsOf({ junction: { ...EXIT, [lost]: null } }).exit, lost).toBeNull();
  });
  it("a town whose page the site cannot address has no page", () => {
    expect([whereaboutsOf({ gemeinde: { name: "Kassel", slug: "Kassel/Mitte" } }).town, whereaboutsOf({ gemeinde: { name: "Kassel" } }).town]).toEqual([{ name: "Kassel", slug: null, family: null, inside: false }, { name: "Kassel", slug: null, family: null, inside: false }]);
  });

  const W = { gemeinde: TOWN, state: { code: "06" }, junction: EXIT };
  const page = (o: { readonly w?: unknown; readonly credits?: readonly string[]; readonly condition?: readonly string[]; readonly purpose?: readonly string[]; readonly byFamily?: Row } = {}) =>
    whereaboutsReadOf(answer({ whereabouts: "w" in o ? o.w : W }, o.credits ?? ["bkg", "bast"], { meta: { notes: { condition: o.condition ?? [], purpose: o.purpose ?? [] }, notesByFamily: o.byFamily ?? {} } }));
  it("read from the page's own answer, as if asked by itself", () => expect(page()?.data).toEqual(W));
  it.each<[string, Parameters<typeof page>[0], boolean]>([
    ["the answer has none", { w: null }, false],
    ["a source it names has no credit", { credits: ["bkg"] }, false],
    ["no source is credited", { credits: [] }, false],
    ["a condition not told by source", { condition: ["x"] }, false],
    ["a purpose not told by source", { purpose: ["x"] }, false],
    ["one of each", { condition: ["x"], purpose: ["y"] }, false],
    ["notes told by source", { condition: ["x"], byFamily: { bkg: {} } }, true],
  ])("%s: usable %s", (_, o, usable) => expect(page(o) !== null).toBe(usable));
});

describe("the sources that say something of their own data", () => {
  const r = answer([], ["a", "b", "c"], { meta: { statements: [{ family: "c" }, { family: "a" }, { family: "gone" }] } });
  it("those credited, in the credits' order, less those that stand elsewhere", () => {
    expect([statingFamilies(r), statingFamilies(r, (f) => f === "a"), statingFamilies(answer([], ["a"]))]).toEqual([["a", "c"], ["c"], []]);
  });
});
