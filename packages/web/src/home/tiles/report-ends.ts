/** The named ends of a report's place: which of its words are a junction's name, and the page each has. */
import { MOTORWAY_REGISTER, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import type { NowPlace } from "../germany-now.js";
import { junctionOf, noteOf, splitAtSpacedDashes, type Junction } from "../report-text.js";

/** The words that make a text a message about the road, not a place's name: each matched as a whole word, any case. Plain letters and spaces only: they are joined into ROAD_WORDS unescaped. */
const ROAD_WORD_LIST = [
  "gesperrt", "Sperrung", "Vollsperrung", "Teilsperrung", "Stau", "Baustelle", "Ende", "Beginn", "Parkplatz", "Rastplatz", "Rastanlage", "Raststätte",
  "Raststaette", "Rasthof", "Ausfahrt", "Auffahrt", "Abfahrt", "Einfahrt", "Zufahrt", "Fahrstreifen", "Fahrbahn", "Höhe", "Anschlussstelle", "Unfall",
  "Arbeiten", "Richtung",
] as const;
const ROAD_WORDS = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${ROAD_WORD_LIST.join("|")})(?![\p{L}\p{N}])`, "iu");
const SENTENCE_WORDS = /[,;]|\b(?:RF|RiFa|FR|zw|bis|und|nach|von|Richtung|km|beide)\b/u;

/** Whether a text is a place's name, no message about the road. */
export const isName = (t: string): boolean => t.trim() !== "" && !ROAD_WORDS.test(t) && !SENTENCE_WORDS.test(t);

/** The two ends of a section "AS A - AS B"; null when an end is no name. */
export function sectionOf(text: string): readonly Junction[] | null {
  if (SENTENCE_WORDS.test(text)) return null;
  const ends = splitAtSpacedDashes(text).map(junctionOf);
  return ends.every((e) => isName(e.name)) ? ends : null;
}

/** The named ends of a place, each with the exit page the answer names for it (`exitSlugs`). */
export function endsOf(place: NowPlace): readonly Junction[] {
  if (place.kind === "section") return sectionOf(place.text ?? "") ?? [];
  if (place.kind === "note") {
    const n = noteOf(place.text ?? "");
    return n === null ? [] : [n.junction];
  }
  return place.kind === "junction" && place.name !== null ? [junctionOf(place.name)] : [];
}

/** The page of the place's end `i`; null where the answer names none or the road is no motorway of the register. */
export function exitHref(lang: Lang, road: string | null, place: NowPlace, i: number): string | null {
  const slug = place.exitSlugs?.[i] ?? null;
  return slug === null || road === null || !MOTORWAY_REGISTER.includes(road) ? null : `${motorwayPath(lang, road)}/${slug}`;
}
