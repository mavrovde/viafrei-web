/**
 * A facility's listed name, as the platform lists it: a placeholder ("0", "-", "n/a", a bare number) is no name; a routing
 * country prefix and a trailing internal id are dropped; off the German page the kind word goes, and what is left is shown
 * only when it is a name and not German prose.
 */
import { showsOriginal } from "../i18n/original.js";
import type { Lang } from "../site/pages.js";

// A facility's listed name, as the platform lists it: a placeholder ("0", "-", "n/a", a bare number) is no name; a
// routing country prefix and a trailing internal id are dropped; off the German page the kind word goes, and what is
// left is shown only when it is a name and not German prose.
const NOT_AVAILABLE = /^(?:n\s*\/?\s*a|k\.?\s*a\.?|undefined|null|none|nan|unbekannt|ohne\s+name|kein\s+name)$/iu;

const ONLY_PUNCTUATION = /^[\s\-–—_.·*#?|/\\]*$/u;

const BARE_NUMBER = /^[+-]?\d+(?:[.,]\d+)?$/u;

const COUNTRY_PREFIX = /^(?:DE|AT|BE|CH|CZ|DK|FR|LU|NL|PL)\s+[-–]\s+/u;

const TRAILING_ID = /\s*\(\s*\d+\s*\)$/u;

const KIND_PREFIX = /^(?:Tank- und Rastanlage|Rastanlage|Raststätte|Rasthof|Rastplatz|Parkplatz|PWC)\s+/u;

const ROAD_WORDS =
  /(?<![\p{L}\p{N}])(?:gesperrt|Sperrung|Vollsperrung|Teilsperrung|Stau|Baustelle|Ende|Beginn|Parkplatz|Rastplatz|Rastanlage|Raststätte|Raststaette|Rasthof|Ausfahrt|Auffahrt|Abfahrt|Einfahrt|Zufahrt|Fahrstreifen|Fahrbahn|Höhe|Anschlussstelle|Unfall|Arbeiten|Richtung)(?![\p{L}\p{N}])/iu;

const SENTENCE_WORDS = /[,;]|\b(?:RF|RiFa|FR|zw|bis|und|nach|von|Richtung|km|beide)\b/u;

const isPlaceholder = (name: string): boolean => {
  const t = name.replace(/\s+/gu, " ").trim();
  return ONLY_PUNCTUATION.test(t) || NOT_AVAILABLE.test(t) || BARE_NUMBER.test(t);
};

export function facilityName(lang: Lang, name: string | null): string | null {
  if (name === null || isPlaceholder(name)) return null;
  const t = name.trim();
  const cut = t.replace(COUNTRY_PREFIX, "").replace(TRAILING_ID, "").trim();
  const listed = isPlaceholder(cut) ? t : cut;
  if (showsOriginal(lang)) return listed;
  const own = listed.replace(KIND_PREFIX, "").trim();
  return own !== "" && !ROAD_WORDS.test(own) && !SENTENCE_WORDS.test(own) ? own : null;
}
