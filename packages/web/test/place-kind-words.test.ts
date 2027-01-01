/** Every kind of place has a word a person would say, in every language: its own, else its group's; never a key of the data. */
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { kindWord, needWord } from "../src/features/facts/kind.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { PLACE_KINDS } from "./fixtures/place-kinds.js";

const de = (kind: string | null, category: string | null = null): string => kindWord("de", kind, category);
const keyOf = (kind: string): string => kind.split("=")[0]!;
/** Words that say nothing of the kind, and things whose own word nobody would look for. */
const BY_GROUP = [
  "amenity=nameplate", "amenity=revolving_chair", "amenity=revolving_lounger", "amenity=waste_basket;vending_machine",
  "healthcare=yes", "historic=heritage", "historic=razed:watermill", "historic=yes", "leisure=sport", "office=yes", "shop=repair", "shop=yes", "tourism=yes",
];
/** A kind that is what a group is called by. */
const SAME_AS_GROUP = ["amenity=healthcare", "amenity=workshop", "office=healthcare"];
/** Two kinds that are one to a visitor. */
const ONE: readonly (readonly string[])[] = [
  ["amenity=locker", "amenity=luggage_locker"], ["amenity=farm_irrigation_tap", "amenity=water", "amenity=water_point"], ["amenity=vending", "amenity=vending_machine"],
  ["shop=telecommunication", "shop=mobile_phone"], ["shop=country_store", "shop=general"], ["tourism=charlet", "tourism=chalet"], ["leisure=bathing_place", "leisure=swimming_area"], ["leisure=recreation_ground", "leisure=common"],
  ["office=financial", "office=financial_advisor"], ["office=charity", "office=ngo"], ["office=geodesist", "office=surveyor"], ["office=club", "office=association"], ["office=engineering", "office=engineer"],
  ["railway=light_rail_underground", "railway=subway"],
];
const firstOf = (kind: string): string => ONE.find((xs) => xs.includes(kind))?.[0] ?? kind;

describe.each(LIVE_LANGS)("the words of the kinds, %s", (lang) => {
  const c = BLOCKS_COPY[lang].facts.kind;
  const groups = new Set<string>([c.place, ...Object.values(c.group)]);
  const word = (kind: string): string => kindWord(lang, kind, null);

  it("each kind has its own; the few that say nothing have their group's; none is just a place", () => {
    expect(PLACE_KINDS.filter((k) => word(k) === c.place)).toEqual([]);
    expect(PLACE_KINDS.filter((k) => groups.has(word(k)) && !BY_GROUP.includes(k) && !SAME_AS_GROUP.includes(k))).toEqual([]);
  });
  it("no two kinds of one group have the same word", () => {
    const seen = new Map<string, string>();
    const twice = PLACE_KINDS.filter((k) => !BY_GROUP.includes(k)).flatMap((k) => {
      const at = `${keyOf(k)}: ${word(k).toLowerCase()}`;
      const was = seen.get(at);
      seen.set(at, was ?? k);
      return was === undefined || firstOf(was) === firstOf(k) ? [] : [`${was} and ${k}: ${word(k)}`];
    });
    expect(twice).toEqual([]);
  });
  it("begins with a capital, and no key of the data is shown", () => {
    const all = [...PLACE_KINDS.map(word), ...Object.values(c.group)];
    expect(all.filter((w) => /^\p{Ll}/u.test(w) || /[_=;{}]/u.test(w) || w.trim() !== w || w === "")).toEqual([]);
  });
  it("written in the letters of its language", () => {
    const cyrillic = ["bg", "ru", "sr", "uk"].includes(lang);
    const other = cyrillic || lang === "el" ? /^[^\p{Script=Cyrillic}\p{Script=Greek}]+$/u : /[\p{Script=Cyrillic}\p{Script=Greek}]/u;
    expect(PLACE_KINDS.map(word).filter((w) => other.test(w) && !["Hackerspace", "Hostel"].includes(w))).toEqual([]);
  });
});

describe("the word of a kind", () => {
  it("by its key and value, whichever way the answer writes them", () => {
    expect([de("cinema", "amenity"), de("amenity=cinema"), de("cinema"), de("Cinema ", "amenity"), de("library"), de("veterinary"), de("townhall")]).toEqual(["Kino", "Kino", "Kino", "Kino", "Bücherei", "Tierarzt", "Rathaus"]);
  });
  it("one value under two keys is two kinds", () => {
    expect([de("shop=fuel"), de("amenity=fuel"), de("shop=gas"), de("industrial=gas"), de("office=security"), de("shop=security")]).toEqual(["Brennstoffhandel", "Tankstelle", "Gasflaschenverkauf", "Gasanlage", "Sicherheitsdienst", "Sicherheitstechnik"]);
    expect([de("fuel"), de("charging_station"), de("parking"), de("fuel", "shop")]).toEqual(["Tankstelle", "Ladesäule", "Parkplatz", "Brennstoffhandel"]);
  });
  it("of several values the first with a word", () => {
    expect([de("shop=hairdresser;beauty"), de("shop=anime;books")]).toEqual(["Friseur", "Buchhandlung"]);
  });
  it("an unknown one has its group's word, one without a group is a place", () => {
    const of = ["shop=anime", "shop=ski_repair", "office=x", "healthcare=x", "leisure=x", "tourism=x", "historic=x", "industrial=x", "building=x", "amenity=x", "natural=x", "x=y", "x"];
    expect(of.map((k) => de(k))).toEqual(["Geschäft", "Werkstatt", "Büro", "Gesundheitseinrichtung", "Freizeitanlage", "Touristisches Ziel", "Historischer Ort", "Industriebetrieb", "Gebäude", "Einrichtung", "Naturziel", "Ort", "Ort"]);
    expect([de("constructor"), de("group=shop"), de("place=x"), de("amenity=constructor"), de(null), de(null, "shop")]).toEqual(["Ort", "Ort", "Ort", "Einrichtung", "Ort", "Geschäft"]);
  });
  it("a need is one under each of its keys, and nothing else is", () => {
    expect([needWord("de", "healthcare=doctor"), needWord("de", "amenity=doctors"), needWord("de", "building=supermarket"), needWord("de", "amenity=cinema"), needWord("de", "parking"), needWord("de", null)]).toEqual(["Arztpraxis", "Arztpraxis", "Supermarkt", null, null, null]);
  });
});
