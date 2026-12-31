/** What kind of place it is, in the page's words: by OpenStreetMap's value, else by its family, else a place. */
import { capital } from "../../blocks/context-block.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";

type Copy = (typeof BLOCKS_COPY)["de"];
type NeedKind = keyof Copy["place"]["needs"]["kind"];
type AmenityKind = keyof Copy["mw"]["amenity"]["words"];
type OwnKind = keyof Copy["facts"]["kind"];

/** The value of a kind: "amenity=atm" and "atm" are one. */
const valueOf = (kind: string | null): string => kind?.split("=").pop() ?? "";

/** The needs' words whose key is another than OpenStreetMap's value. */
const NEED: ReadonlyMap<string, NeedKind> = new Map([["doctors", "doctor"], ["post_office", "post"], ["guest_house", "guestHouse"], ["car_repair", "carRepair"], ["car_wash", "carWash"], ["fast_food", "fastFood"]]);
const AMENITY: ReadonlyMap<string, AmenityKind> = new Map([["fuel", "fuel"], ["charging_station", "charging"], ["playground", "playground"], ["drinking_water", "drinking_water"], ["shower", "shower"], ["picnic_site", "picnic"]]);
const OWN: ReadonlyMap<string, OwnKind> = new Map([
  ["pub", "pub"], ["bar", "bar"], ["biergarten", "biergarten"], ["ice_cream", "iceCream"], ["parcel_locker", "parcelLocker"], ["post_box", "postBox"], ["pitch", "pitch"], ["shelter", "shelter"],
  ["recycling", "recycling"], ["information", "information"], ["vending_machine", "vendingMachine"], ["bicycle_parking", "bicycleParking"], ["school", "school"], ["kindergarten", "kindergarten"], ["place_of_worship", "worship"],
]);

/** The word of a kind the everyday needs name; null for any other. */
export function needWord(lang: Lang, kind: string | null): string | null {
  const words = BLOCKS_COPY[lang].place.needs.kind;
  const key = NEED.get(valueOf(kind)) ?? valueOf(kind);
  return Object.hasOwn(words, key) ? words[key as NeedKind] : null;
}

function wordOf(lang: Lang, kind: string | null, category: string | null): string {
  const c = BLOCKS_COPY[lang];
  const value = valueOf(kind);
  if (value === "parking") return c.place.parking.kind.other;
  const need = needWord(lang, kind);
  if (need !== null) return need;
  const amenity = AMENITY.get(value);
  if (amenity !== undefined) return c.mw.amenity.words[amenity];
  const isShop = category === "shop" || kind?.startsWith("shop=") === true;
  return c.facts.kind[OWN.get(value) ?? (isShop ? "shop" : "place")];
}
/** `kind`: "amenity=atm", or the value alone beside its `category`. It begins a line, and some of its words are written for the middle of one. */
export const kindWord = (lang: Lang, kind: string | null, category: string | null): string => capital(lang, wordOf(lang, kind, category));
