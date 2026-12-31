/**
 * Which facts matter for which kind of place: a table, so that a new kind is a row here and no code. The line right under
 * the name says whether one can go there now and may (`now`), the next what helps to choose (`choose`); every other fact
 * stands behind one tap, where those of the two lines and of `asks` are named when their source does not state them, but
 * for those a place may simply not have (`mayLack`).
 */
import { str } from "../../shared/json.js";

/** A fact that is a member of its own in the answer. */
type Member = "open" | "fee" | "maxStay" | "maxHeight" | "spaces" | "bays" | "wheelchair" | "payment" | "cuisine" | "brand" | "operator" | "address" | "who";
/** One of `moreFacts` the two lines may name. */
type More = "outdoor_seating" | "takeaway" | "vegetarian" | "organic" | "speciality" | "level" | "cash_machine" | "sport" | "stars" | "internet_access" | "dogs" | "shop" | "compressed_air" | "car_wash" | "toilets" | "changing_table";
export type FactName = Member | More;
type Lines = { readonly now: readonly FactName[]; readonly choose: readonly FactName[]; readonly asks: readonly FactName[] };

const GROUPS = {
  carPark: { now: ["open", "fee"], choose: ["maxStay", "maxHeight", "spaces", "bays"], asks: ["who", "wheelchair", "payment", "address", "operator"] },
  shop: { now: ["open"], choose: ["wheelchair", "brand", "organic"], asks: ["payment"] },
  food: { now: ["cuisine", "open"], choose: ["outdoor_seating", "takeaway", "vegetarian", "wheelchair"], asks: ["payment"] },
  health: { now: ["speciality", "open"], choose: ["wheelchair", "level"], asks: [] },
  office: { now: ["open"], choose: ["cash_machine", "wheelchair"], asks: [] },
  leisure: { now: ["open", "fee"], choose: ["sport", "wheelchair"], asks: [] },
  lodging: { now: ["stars", "internet_access"], choose: ["wheelchair", "dogs"], asks: [] },
  fuel: { now: ["open"], choose: ["shop", "compressed_air", "car_wash", "toilets"], asks: ["wheelchair", "payment"] },
  charging: { now: ["open", "maxHeight"], choose: ["payment", "wheelchair"], asks: [] },
  toilets: { now: ["open", "fee"], choose: ["wheelchair", "changing_table"], asks: [] },
  /** The hours of a desk or of a priced filling station: its card says the rest in a form of its own. */
  hours: { now: ["open"], choose: [], asks: [] },
  other: { now: ["open", "fee"], choose: ["wheelchair"], asks: [] },
} as const satisfies Readonly<Record<string, Lines>>;
export type Group = keyof typeof GROUPS;
export const linesOf = (g: Group): Lines => GROUPS[g];
/** A museum has no sport and a baker no brand: that such a fact is not stated says nothing. */
export const mayLack: ReadonlySet<FactName> = new Set<FactName>(["brand", "organic", "speciality", "level", "sport", "stars"]);

/** OpenStreetMap's values, by the group of the places they name; a value of none is of its category's. */
const VALUES: Readonly<Partial<Record<Group, readonly string[]>>> = {
  carPark: ["parking"],
  fuel: ["fuel"],
  charging: ["charging_station"],
  toilets: ["toilets"],
  shop: ["supermarket"],
  food: ["restaurant", "fast_food", "cafe", "pub", "bar", "biergarten", "ice_cream", "food_court"],
  health: ["pharmacy", "doctors", "dentist", "clinic", "hospital", "veterinary", "nursing_home"],
  office: ["townhall", "bank", "atm", "post_office", "police", "library", "courthouse", "fire_station", "community_centre", "social_facility", "embassy", "bureau_de_change"],
  leisure: ["theatre", "cinema", "arts_centre", "nightclub", "place_of_worship", "planetarium", "public_bath"],
  lodging: ["hotel", "guest_house", "hostel", "motel", "apartment", "chalet", "camp_site", "caravan_site", "alpine_hut"],
};
const BY_VALUE: ReadonlyMap<string, Group> = new Map(Object.entries(VALUES).flatMap(([g, values]) => values.map((v) => [v, g as Group] as const)));
const BY_CATEGORY: ReadonlyMap<string, Group> = new Map([["shop", "shop"], ["healthcare", "health"], ["office", "office"], ["leisure", "leisure"], ["tourism", "leisure"], ["historic", "leisure"]]);

/** The group of a place by its kind, "amenity=pharmacy", or by its category and the value in it. */
export function groupOf(kind: unknown, category: unknown = null): Group {
  const said = str(kind) ?? "";
  const at = said.indexOf("=");
  const [family, value] = at < 0 ? [str(category) ?? "", said] : [said.slice(0, at), said.slice(at + 1)];
  // a shop of any word is a shop
  return family === "shop" ? "shop" : (BY_VALUE.get(value) ?? BY_CATEGORY.get(family) ?? "other");
}
