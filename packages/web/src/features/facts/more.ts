/**
 * The facts of a kind (`moreFacts`): an open list of names, each with a word or some words of the source, or a number. A
 * name or a word the site has no words for is left out: it is neither "not stated" nor shown as a code.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { TAGS } from "../../lib/dates.js";
import { displayNames, numberFormat } from "../../lib/intl-formats.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { conditionHtml, saidHtml, timesText } from "./condition.js";
import { ruleText } from "./rule.js";

export type MoreFacts = Readonly<Record<string, string | number>>;
type Words = Readonly<Record<string, string>>;

const FLAGS = ["yes", "only", "limited", "no"] as const;
type Flag = (typeof FLAGS)[number];
/** What a fact says: yes or no, which the fold groups, or a value of its own as markup. Null: nothing the site has words for. */
type Said = { readonly flag: Flag } | { readonly html: string } | null;

/** Words the site says with another one's, by the fact: only where that says nothing untrue of the narrower one. */
const SAME: Readonly<Record<string, Words>> = {
  parking: { street_side: "roadside", lane: "roadside", half_on_kerb: "roadside", on_kerb: "roadside", shoulder: "roadside", garage_boxes: "garages" },
  surface: { "concrete:plates": "concrete", paving_stones: "paving", sett: "paving", cobblestone: "paving", fine_gravel: "gravel", pebblestone: "gravel", compacted: "unpaved", ground: "unpaved", dirt: "unpaved", sand: "unpaved", clay: "unpaved" },
  cuisine: { coffee_shop: "coffee", italian_pizza: "pizza", local: "regional", fish_and_chips: "fish", steak_house: "steak", wings: "chicken", ramen: "noodle", friture: "fried_food", hot_dog: "sausage", grill: "barbecue" },
  speciality: { dental_oral_maxillo_facial_surgery: "oral_surgery", stomatology: "dentist" },
  sport: { "10pin": "bowling", "9pin": "ninepins", beachvolleyball: "volleyball", climbing_adventure: "climbing" },
  denomination: { evangelical_lutheran: "lutheran", russian_orthodox: "orthodox", greek_orthodox: "orthodox" },
  social_facility_for: { refugees: "refugee", children: "child", youth: "juvenile" },
  internet_access: { service: "yes" },
  park_ride: { bus: "yes", train: "yes", tram: "yes", subway: "yes" },
  toilets_wheelchair: { designated: "yes" },
  smoking: { isolated: "separated" },
};
/** The kitchens of a country, by its code: the platform has the country's name in every language. */
const COUNTRY: Words = {
  italian: "IT", german: "DE", greek: "GR", turkish: "TR", chinese: "CN", indian: "IN", vietnamese: "VN", american: "US", thai: "TH", spanish: "ES", japanese: "JP", french: "FR", mexican: "MX", korean: "KR", croatian: "HR", portuguese: "PT",
  syrian: "SY", afghan: "AF", persian: "IR", iranian: "IR", georgian: "GE", polish: "PL", brazilian: "BR", lebanese: "LB", sri_lankan: "LK", ethiopian: "ET", eritrean: "ER", indonesian: "ID", moroccan: "MA", argentinian: "AR", austrian: "AT", swiss: "CH",
  danish: "DK", russian: "RU", ukrainian: "UA", serbian: "RS", bosnian: "BA", hungarian: "HU", romanian: "RO", bulgarian: "BG", pakistani: "PK", peruvian: "PE", cuban: "CU", british: "GB", irish: "IE", tunisian: "TN", nepalese: "NP", egyptian: "EG", albanian: "AL",
};
/** Fuels whose names are the same everywhere. */
const FUEL_NAMES: Words = { octane_95: "95", octane_98: "98", octane_100: "100", e10: "E10", e5: "E5", e85: "E85", lpg: "LPG", cng: "CNG", lng: "LNG", adblue: "AdBlue" };
const NUMBERS: ReadonlySet<string> = new Set(["capacity_women", "capacity_parent", "capacity_charging", "capacity_motorcycle", "stars", "rooms", "beds"]);
/** Names and figures of the source's own, one or several. */
const TEXTS: ReadonlySet<string> = new Set(["level", "network"]);
/** The facts whose value is an access word: the vehicles a place states itself open or closed to. */
const VEHICLES: ReadonlySet<string> = new Set(["hgv", "bus", "motorcar", "motorhome", "motorcycle", "caravan"]);
/** Whom an access word lets in, as the rule names them. */
const ACCESS: Words = { customers: "customers", permit: "permit", delivery: "delivery", destination: "visitors", private: "private", official: "other", employees: "employees", residents: "residents" };

/** The people a place may keep a thing for ("toilets: customers"), whatever the fact. */
const KEPT_FOR: ReadonlySet<string> = new Set(["customers", "destination", "private", "employees", "residents"]);

const own = (words: Words | undefined, key: string): string | undefined => (words !== undefined && Object.hasOwn(words, key) ? words[key] : undefined);
/** Some words, each once. */
export const listed = (words: readonly string[]): string => [...new Set(words)].join(", ");
const same = (fact: string, w: string): string => own(SAME[fact], w) ?? w;

/** The kitchen in words, at most `most` of them; null where the site has none for what the source says. */
export function cuisineText(lang: Lang, values: readonly string[], most: number = Infinity): string | null {
  const words = values.flatMap((v) => {
    const country = own(COUNTRY, v);
    const word = country === undefined ? own(BLOCKS_COPY[lang].facts.word.cuisine, same("cuisine", v)) : displayNames(TAGS[lang], { type: "region" }).of(country);
    // "" where the language's word says something narrower ("oriental" in English)
    return word === undefined || word === "" ? [] : word;
  });
  return words.length === 0 ? null : listed([...new Set(words)].slice(0, most));
}

/** What an access word says: yes, no, whom it lets in, or that there is a rule we do not know. */
function accessSaid(lang: Lang, v: string): { readonly flag: "yes" | "no" } | { readonly html: string } {
  if (v === "yes" || v === "designated" || v === "permissive") return { flag: "yes" };
  if (v === "no") return { flag: "no" };
  return { html: esc(ruleText(lang, { who: [own(ACCESS, v) ?? ""], vehicles: undefined, byName: false, byAccess: true }) ?? "") };
}
/** The same in one word of a condition; null for a rule we do not know: the condition then stands as it was stated. */
function accessWord(lang: Lang, v: string): string | null {
  const said = accessSaid(lang, v);
  if ("flag" in said) return esc(BLOCKS_COPY[lang].facts.value[said.flag]);
  return own(ACCESS, v) === undefined ? null : said.html;
}

/** What a fact is called; null for one the site does not know. */
export function moreLabel(lang: Lang, name: string): string | null {
  const c = BLOCKS_COPY[lang];
  return (name === "park_ride" ? c.place.parking.kind.park_and_ride : own(c.facts.name, name)) ?? null;
}

/** The words of the facts said in one or some words of a list; undefined for every other fact. */
function wordList(lang: Lang, name: string): Words | undefined {
  const { word } = BLOCKS_COPY[lang].facts;
  return new Map<string, Words>([
    ["parking", word.parking], ["surface", word.surface], ["speciality", word.speciality], ["sport", word.sport], ["religion", word.religion], ["denomination", word.denomination],
    ["social_facility", word.social_facility], ["social_facility_for", word.social_facility_for], ["internet_access", word.internet_access], ["fuels", word.fuels],
  ]).get(name);
}

/** The words of a list the site knows, a name of its own marked as one; null where it knows none. */
function listSaid(list: Words, name: string, words: readonly string[]): string | null {
  const known = words.flatMap((w) => {
    const said = own(list, same(name, w));
    if (said !== undefined) return esc(said);
    const named = name === "fuels" ? own(FUEL_NAMES, w) : undefined;
    return named === undefined ? [] : nameHtml(named);
  });
  return known.length === 0 ? null : listed(known);
}
/** A fact whose value is a word of its own kind: yes, no, whom it is for, or one of the page's words. */
function wordSaid(lang: Lang, name: string, first: string): Said {
  const { value } = BLOCKS_COPY[lang].facts;
  // a shop in a place of another kind is one, whatever it sells
  const said = name === "shop" && first !== "no" ? "yes" : same(name, first);
  const flag = FLAGS.find((f) => f === said);
  if (flag !== undefined) return { flag };
  // the permit of a rule is one for parking
  if (said === "permit") return { html: esc(value.permit) };
  if (KEPT_FOR.has(said)) return accessSaid(lang, said);
  const text = said === "designated" ? undefined : own(value, said);
  return text === undefined ? null : { html: esc(text) };
}
/** The facts with a form of their own; undefined for every other. */
function formSaid(lang: Lang, name: string, v: string, words: readonly string[]): Said | undefined {
  const first = words[0] ?? "";
  if (NUMBERS.has(name)) return /^\d{1,5}$/u.test(first) ? { html: esc(numberFormat(TAGS[lang]).format(Number(first))) } : null;
  if (TEXTS.has(name)) return { html: nameHtml(listed(words)) };
  if (name === "kitchen_hours") {
    const times = timesText(lang, v);
    return { html: times === null ? saidHtml(lang, v) : esc(times) };
  }
  if (name === "access_condition") return { html: conditionHtml(lang, v, (w) => accessWord(lang, w)) };
  return VEHICLES.has(name) ? accessSaid(lang, first) : undefined;
}

/** What a fact says, in the page's words. */
export function moreSaid(lang: Lang, name: string, v: string | number): Said {
  const words = String(v).split(";").map((w) => w.trim()).filter((w) => w !== "");
  const first = words[0];
  if (first === undefined) return null;
  const form = formSaid(lang, name, String(v), words);
  if (form !== undefined) return form;
  const list = wordList(lang, name);
  if (list !== undefined) {
    const html = listSaid(list, name, words);
    if (html !== null) return { html };
    // internet, and nobody says how, is a plain yes
    if (name !== "internet_access") return null;
  }
  return wordSaid(lang, name, first);
}

/** Every one of the facts the site has words for: those with a value of their own, then the names of those that are, are only, are partly and are not. */
export function moreRows(lang: Lang, more: MoreFacts): readonly { readonly label: string; readonly html: string }[] {
  const { value } = BLOCKS_COPY[lang].facts;
  // a meeting point of car pools is no place to change to a train
  const rides = String(more.park_ride ?? "").split(";").map((w) => w.trim());
  const stated: MoreFacts = rides.includes("hov") ? { ...more, park_ride: rides.filter((w) => w !== "hov").join(";"), carpool: "yes" } : more;
  const all = Object.entries(stated).flatMap(([name, v]) => {
    const [label, said] = [moreLabel(lang, name), moreSaid(lang, name, v)];
    return label === null || said === null ? [] : [{ label, said }];
  });
  const flags = FLAGS.flatMap((flag) => {
    const names = all.flatMap(({ label, said }) => ("flag" in said && said.flag === flag ? [label] : []));
    return names.length === 0 ? [] : [{ label: value[flag], html: esc(listed(names)) }];
  });
  return [...all.flatMap(({ label, said }) => ("html" in said ? [{ label, html: said.html }] : [])), ...flags];
}
