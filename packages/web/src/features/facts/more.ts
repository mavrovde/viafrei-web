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
import { conditionHtml } from "./condition.js";
import { ruleText } from "./rule.js";

export type MoreFacts = Readonly<Record<string, string | number>>;
type Words = Readonly<Record<string, string>>;

const FLAGS = ["yes", "only", "limited", "no"] as const;
type Flag = (typeof FLAGS)[number];
/** What a fact says: yes or no, which the fold groups, or a value of its own as markup. Null: nothing the site has words for. */
type Said = { readonly flag: Flag } | { readonly html: string } | null;

/** Words the site says with another one's, by the fact. */
const SAME: Readonly<Record<string, Words>> = {
  parking: { street_side: "roadside", lane: "roadside", half_on_kerb: "roadside", on_kerb: "roadside", shoulder: "roadside", sheds: "garages", garage_boxes: "garages" },
  surface: { "concrete:plates": "concrete", paving_stones: "paving", sett: "paving", cobblestone: "paving", grass_paver: "paving", fine_gravel: "gravel", pebblestone: "gravel", compacted: "unpaved", ground: "unpaved", dirt: "unpaved", sand: "unpaved", clay: "unpaved" },
  cuisine: { coffee_shop: "coffee", italian_pizza: "pizza", local: "regional", fish_and_chips: "fish", pastry: "cake", dessert: "cake", steak_house: "steak", wings: "chicken", brunch: "breakfast", ramen: "noodle", friture: "fries", fried_food: "fries", hot_dog: "sausage", pancake: "crepe", arab: "oriental", middle_eastern: "oriental", grill: "barbecue", bubble_tea: "tea", doner: "kebab" },
  speciality: { dental_oral_maxillo_facial_surgery: "dentist", stomatology: "dentist", plastic_surgery: "surgery", child_psychiatry: "psychiatry" },
  sport: { "10pin": "bowling", "9pin": "bowling", beachvolleyball: "volleyball", climbing_adventure: "climbing" },
  denomination: { evangelical_lutheran: "lutheran", catholic: "roman_catholic", russian_orthodox: "orthodox", greek_orthodox: "orthodox" },
  social_facility_for: { refugee: "migrant", refugees: "migrant", children: "child", youth: "juvenile" },
  internet_access: { wlan: "yes", terminal: "yes", wired: "yes", service: "yes" },
  park_ride: { bus: "yes", train: "yes", tram: "yes", subway: "yes", hov: "yes" },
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
/** The vehicles a place states itself open or closed to, by the word its rule has for them. */
const VEHICLE: Words = { hgv: "lorry", bus: "coach", motorcar: "car", motorhome: "motorhome" };
const NUMBERS: ReadonlySet<string> = new Set(["capacity_women", "capacity_parent", "capacity_charging", "capacity_motorcycle", "stars", "rooms", "beds"]);
/** Said in the source's own notation, or a name. */
const TEXTS: ReadonlySet<string> = new Set(["kitchen_hours", "level", "network"]);
/** The facts whose value is an access word: the vehicles', and those of the two kinds of vehicle no rule names. */
const isAccess = (name: string): boolean => Object.hasOwn(VEHICLE, name) || name === "motorcycle" || name === "caravan";
/** Whom an access word lets in, as the rule names them. */
const ACCESS: Words = { customers: "customers", permit: "permit", delivery: "delivery", destination: "visitors", private: "private", official: "other", employees: "employees", residents: "residents" };

const own = (words: Words | undefined, key: string): string | undefined => (words !== undefined && Object.hasOwn(words, key) ? words[key] : undefined);
/** Some words, each once. */
export const listed = (words: readonly string[]): string => [...new Set(words)].join(", ");
const same = (fact: string, w: string): string => own(SAME[fact], w) ?? w;

/** The kitchen in words, at most `most` of them; null where the site has none for what the source says. */
export function cuisineText(lang: Lang, values: readonly string[], most: number = Infinity): string | null {
  const words = values.flatMap((v) => {
    const country = own(COUNTRY, v);
    return (country === undefined ? own(BLOCKS_COPY[lang].facts.word.cuisine, same("cuisine", v)) : displayNames(TAGS[lang], { type: "region" }).of(country)) ?? [];
  });
  return words.length === 0 ? null : listed([...new Set(words)].slice(0, most));
}

/** What an access word says: yes, no, or whom it lets in. */
function accessSaid(lang: Lang, v: string): Said {
  if (v === "yes" || v === "designated" || v === "permissive") return { flag: "yes" };
  if (v === "no") return { flag: "no" };
  const who = own(ACCESS, v);
  const text = who === undefined ? null : ruleText(lang, { who: [who], vehicles: undefined, byName: false });
  return text === null ? null : { html: esc(text) };
}
function accessWord(lang: Lang, v: string): string | null {
  const said = accessSaid(lang, v);
  return said === null ? null : "flag" in said ? esc(BLOCKS_COPY[lang].facts.value[said.flag]) : said.html;
}

/** What a fact is called; null for one the site does not know. */
export function moreLabel(lang: Lang, name: string): string | null {
  const c = BLOCKS_COPY[lang];
  if (name === "park_ride") return c.place.parking.kind.park_and_ride;
  const vehicle = own(VEHICLE, name);
  return (vehicle === undefined ? own(c.facts.name, name) : own(c.facts.rule.vehicles, vehicle)) ?? null;
}

/** What a fact says, in the page's words. */
export function moreSaid(lang: Lang, name: string, v: string | number): Said {
  const { word, value } = BLOCKS_COPY[lang].facts;
  const words = String(v).split(";").map((w) => w.trim()).filter((w) => w !== "");
  const first = words[0];
  if (first === undefined) return null;
  if (NUMBERS.has(name)) return /^\d{1,5}$/u.test(first) ? { html: esc(numberFormat(TAGS[lang]).format(Number(first))) } : null;
  if (TEXTS.has(name)) return { html: nameHtml(String(v)) };
  if (name === "access_condition") return { html: conditionHtml(lang, String(v), (w) => accessWord(lang, w)) };
  if (isAccess(name)) return accessSaid(lang, first);
  // the facts said in one or some words of a list
  const lists = new Map<string, Words>([
    ["parking", word.parking], ["surface", word.surface], ["speciality", word.speciality], ["sport", word.sport], ["religion", word.religion], ["denomination", word.denomination],
    ["social_facility", word.social_facility], ["social_facility_for", word.social_facility_for], ["fuels", { ...FUEL_NAMES, ...word.fuels }],
  ]);
  const list = lists.get(name);
  if (list !== undefined) {
    const known = words.flatMap((w) => own(list, same(name, w)) ?? []);
    return known.length === 0 ? null : { html: esc(listed(known)) };
  }
  // a shop in a place of another kind is one, whatever it sells
  const said = name === "shop" && first !== "no" ? "yes" : same(name, first);
  const flag = FLAGS.find((f) => f === said);
  if (flag !== undefined) return { flag };
  const text = said === "designated" ? undefined : own(value, said);
  return text === undefined ? null : { html: esc(text) };
}

/** Every one of the facts the site has words for: those with a value of their own, then the names of those that are, are only, are partly and are not. */
export function moreRows(lang: Lang, more: MoreFacts): readonly { readonly label: string; readonly html: string }[] {
  const { value } = BLOCKS_COPY[lang].facts;
  const all = Object.entries(more).flatMap(([name, v]) => {
    const [label, said] = [moreLabel(lang, name), moreSaid(lang, name, v)];
    return label === null || said === null ? [] : [{ label, said }];
  });
  const flags = FLAGS.flatMap((flag) => {
    const names = all.flatMap(({ label, said }) => ("flag" in said && said.flag === flag ? [label] : []));
    return names.length === 0 ? [] : [{ label: value[flag], html: esc(listed(names)) }];
  });
  return [...all.flatMap(({ label, said }) => ("html" in said ? [{ label, html: said.html }] : [])), ...flags];
}
