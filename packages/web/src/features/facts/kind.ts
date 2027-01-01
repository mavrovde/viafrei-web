/**
 * What kind of place it is, in the page's words, by OpenStreetMap's key and value ("amenity=cinema"). The words of a kind
 * stand under its key and value in the copy (`facts.kind`), so a new kind is a word and no code; `AS` names those that
 * are called as another kind, or whose word another part of the page holds. A kind nobody knows has its group's word.
 */
import { capital } from "../../blocks/context-block.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";

type Copy = (typeof BLOCKS_COPY)["de"];
/** The everyday needs' word, the road's, a car park's, a group's, or that of another kind. */
type Ref = `needs.${keyof Copy["place"]["needs"]["kind"]}` | `road.${keyof Copy["mw"]["amenity"]["words"]}` | "parking" | `group.${keyof Copy["facts"]["kind"]["group"]}` | `${string}=${string}`;

type Words = Readonly<Record<string, string>>;
/** The words by key; a value that comes without one is looked up under each, in this order. */
function wordsOf(lang: Lang): ReadonlyMap<string, Words> {
  const k = BLOCKS_COPY[lang].facts.kind;
  return new Map<string, Words>([["amenity", k.amenity], ["shop", k.shop], ["tourism", k.tourism], ["healthcare", k.healthcare], ["leisure", k.leisure], ["office", k.office], ["historic", k.historic], ["industrial", k.industrial], ["natural", k.natural], ["railway", k.railway], ["highway", k.highway]]);
}

/** By key and value; or by the value alone, where it comes without a key or has no word under its own. */
const AS: ReadonlyMap<string, Ref> = new Map<string, Ref>([
  ["supermarket", "needs.supermarket"], ["convenience", "needs.convenience"], ["bakery", "needs.bakery"], ["butcher", "needs.butcher"], ["kiosk", "needs.kiosk"], ["chemist", "needs.chemist"],
  ["pharmacy", "needs.pharmacy"], ["doctors", "needs.doctor"], ["doctor", "needs.doctor"], ["dentist", "needs.dentist"], ["hospital", "needs.hospital"], ["clinic", "needs.clinic"],
  ["atm", "needs.atm"], ["bank", "needs.bank"], ["post_office", "needs.post"], ["restaurant", "needs.restaurant"], ["cafe", "needs.cafe"], ["fast_food", "needs.fastFood"],
  ["hotel", "needs.hotel"], ["guest_house", "needs.guestHouse"], ["motel", "needs.motel"], ["hostel", "needs.hostel"],
  ["car_repair", "needs.carRepair"], ["tyres", "needs.tyres"], ["car_wash", "needs.carWash"], ["police", "needs.police"], ["toilets", "needs.toilets"],
  ["parking", "parking"], ["fuel", "road.fuel"], ["charging_station", "road.charging"], ["playground", "road.playground"], ["drinking_water", "road.drinking_water"], ["shower", "road.shower"], ["picnic_site", "road.picnic"],
  ["amenity=locker", "amenity=luggage_locker"], ["amenity=water", "amenity=water_point"], ["amenity=farm_irrigation_tap", "amenity=water_point"], ["amenity=vending", "amenity=vending_machine"], ["amenity=vacant", "shop=vacant"], ["amenity=warehouse", "industrial=warehouse"], ["amenity=healthcare", "group.healthcare"],
  ["shop=estate_agent", "office=estate_agent"], ["shop=insurance", "office=insurance"], ["shop=telecommunication", "shop=mobile_phone"], ["shop=country_store", "shop=general"],
  ["tourism=charlet", "tourism=chalet"], ["tourism=lean_to", "amenity=shelter"], ["leisure=bathing_place", "leisure=swimming_area"], ["leisure=recreation_ground", "leisure=common"],
  ["healthcare=nursing_home", "amenity=nursing_home"], ["historic=monastery", "amenity=monastery"], ["historic=cemetery", "amenity=grave_yard"],
  ["office=physician", "needs.doctor"], ["office=healer", "healthcare=alternative"], ["office=podologist", "healthcare=podiatrist"], ["office=healthcare", "group.healthcare"], ["office=coworking", "amenity=coworking_space"], ["office=university", "amenity=university"], ["office=travel_agent", "shop=travel_agency"],
  ["office=financial", "office=financial_advisor"], ["office=charity", "office=ngo"], ["office=geodesist", "office=surveyor"], ["office=club", "office=association"], ["office=engineering", "office=engineer"], ["office=harbour_master", "amenity=harbourmaster"], ["office=camping", "amenity=reception_desk"],
  ["railway=light_rail_underground", "railway=subway"],
  ["building=school", "amenity=school"], ["building=kindergarten", "amenity=kindergarten"], ["building=college", "amenity=college"], ["building=university", "amenity=university"], ["building=train_station", "group.railway"], ["building=warehouse", "industrial=warehouse"], ["building=government", "office=government"],
]);

const held = (words: Words | undefined, key: string): string | null => (words !== undefined && Object.hasOwn(words, key) ? (words[key] ?? null) : null);
function wordAt(lang: Lang, ref: Ref): string | null {
  const c = BLOCKS_COPY[lang];
  if (ref === "parking") return c.place.parking.kind.other;
  const [table = "", key = ""] = ref.split(/[.=]/u);
  const shared = new Map<string, Words>([["needs", c.place.needs.kind], ["road", c.mw.amenity.words], ["group", c.facts.kind.group]]);
  return held(ref.includes("=") ? wordsOf(lang).get(table) : shared.get(table), key);
}

type Kind = { readonly key: string | null; readonly values: readonly string[] };
/** "amenity=atm" and "atm" are one; of several values ("hairdresser;beauty") the first with a word counts. */
function kindOf(kind: string | null, category: string | null): Kind {
  const [value = "", key = category] = (kind ?? "").split("=").reverse();
  return { key, values: value.split(";").map((v) => v.trim().toLowerCase()).filter((v) => v !== "") };
}
/** Where the word of a key and value stands; null where they have none together. */
function refAt(lang: Lang, key: string, value: string): Ref | null {
  const pair: Ref = `${key}=${value}`;
  return AS.get(pair) ?? (held(wordsOf(lang).get(key), value) === null ? null : pair);
}
/** Where the word of a kind stands; null for a kind nobody knows. */
function refOf(lang: Lang, { key, values }: Kind): Ref | null {
  for (const v of values) {
    // without its key "fuel" is the filling station, not the shop that sells it
    const ref = key === null ? (AS.get(v) ?? [...wordsOf(lang).keys()].map((k) => refAt(lang, k, v)).find((r) => r !== null)) : (refAt(lang, key, v) ?? AS.get(v));
    if (ref !== undefined && ref !== null) return ref;
  }
  return null;
}
/** The word of its group; a place that repairs is a workshop, whatever it repairs. */
function groupWord(lang: Lang, { key, values }: Kind): string {
  const { group, place } = BLOCKS_COPY[lang].facts.kind;
  return values.some((v) => v === "repair" || v.endsWith("_repair")) ? group.workshop : (held(group, key ?? "") ?? place);
}

/** The word of a kind the everyday needs name; null for any other. */
export function needWord(lang: Lang, kind: string | null): string | null {
  const ref = refOf(lang, kindOf(kind, null));
  return ref?.startsWith("needs.") === true ? wordAt(lang, ref) : null;
}

/** `kind`: "amenity=atm", or the value alone beside its `category`. It begins a line, and some of its words are written for the middle of one. */
export function kindWord(lang: Lang, kind: string | null, category: string | null): string {
  const k = kindOf(kind, category);
  const ref = refOf(lang, k);
  return capital(lang, (ref === null ? null : wordAt(lang, ref)) ?? groupWord(lang, k));
}
