/**
 * Whether two car parks are one, by today's rule (the main app's parking twin rule, word for word): two names describe
 * one car park when the words that say WHICH car park (no generic word like "Parkhaus", no mark) of one are all words of
 * the other, and their marks (numbers, Roman numerals, compass sides) agree. An OpenStreetMap car park is a site listed
 * above within `OSM_TWIN_M`, whatever its name, or within `OSM_NAMED_TWIN_M` under the same name; two OpenStreetMap
 * car parks are one within `OSM_SAME_SITE_M` under the same name.
 */

import { metresBetween } from "../shared/geo.js";

/** An OpenStreetMap car park this near a listed site is that site, whatever its name. */
const OSM_TWIN_M = 75;
/** An OpenStreetMap car park this near a listed site is that site when the names agree. */
const OSM_NAMED_TWIN_M = 200;
/** Two OpenStreetMap car parks this near each other are one when their names agree. */
const OSM_SAME_SITE_M = 150;

/** Words that say "car park" and nothing about which one. Compared after `fold`. */
const GENERIC = new Set([
  "parkhaus", "parkhaeuser", "parkplatz", "parkplaetze", "parkgarage", "tiefgarage", "garage", "hochgarage", "parkdeck", "parkpalette",
  "parken", "parking", "park", "ride", "pr", "p", "und", "am", "an", "der", "die", "das", "den", "dem", "zum", "zur", "im", "in", "bei", "beim",
  "the", "of", "car", "lot", "gmbh", "center", "centre", "zentrum", "bf", "bahnhof", "hbf", "station", "strasse", "str", "platz", "weg",
]);
const COMPASS = new Set(["nord", "sued", "ost", "west", "north", "south", "east", "mitte", "oben", "unten"]);
const ROMAN = /^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x)$/;
const SUFFIX = /(garage|platz|strasse|str)$/;

/** Lower case, umlauts and ß spelled out, "P+R"/"P&R" as one word, punctuation to spaces. */
function fold(name: string): string[] {
  return name
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .replace(/\bp\s*[+&]\s*r\b/g, " pr ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter((w) => w !== "");
}

const isMark = (w: string): boolean => /\d/.test(w) || ROMAN.test(w) || COMPASS.has(w);

/** The words that say WHICH car park: no generic word, no mark, a generic suffix cut where at least four letters remain. */
function nameWords(name: string): Set<string> {
  const out = new Set<string>();
  for (const w of fold(name)) {
    if (GENERIC.has(w) || isMark(w) || w.length < 3) continue;
    const cut = w.replace(SUFFIX, "");
    out.add(cut.length >= 4 ? cut : w);
  }
  return out;
}

/** The marks that tell two car parks of one name apart, leading zeros of a number dropped ("P01" = "P1"). */
const nameMarks = (name: string): Set<string> => new Set(fold(name).filter(isMark).map((w) => w.replace(/(\D|^)0+(\d)/g, "$1$2")));

const subset = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => [...a].every((x) => b.has(x));

/** Do two car-park names describe one car park? */
export function sameParkingName(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return false;
  const wa = nameWords(a);
  const wb = nameWords(b);
  if (wa.size === 0 || wb.size === 0 || (!subset(wa, wb) && !subset(wb, wa))) return false;
  const ma = nameMarks(a);
  const mb = nameMarks(b);
  return ma.size === mb.size && subset(ma, mb);
}

type Placed = { readonly name: string | null; readonly at: { readonly lat: number; readonly lon: number } | null };
const metresApart = (a: Placed, b: Placed): number => (a.at === null || b.at === null ? Infinity : metresBetween(a.at, b.at));

/** Whether a car park of another list is one of `sites`; one without a place is none. */
export const isListed = (park: Placed, sites: readonly Placed[]): boolean =>
  sites.some((site) => {
    const m = metresApart(site, park);
    return m <= OSM_TWIN_M || (m <= OSM_NAMED_TWIN_M && sameParkingName(site.name, park.name));
  });
/** Whether two of OpenStreetMap's car parks are one. */
export const isSameMapped = (a: Placed, b: Placed): boolean => metresApart(a, b) <= OSM_SAME_SITE_M && sameParkingName(a.name, b.name);
