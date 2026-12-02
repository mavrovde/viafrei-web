/**
 * The site search's query rule (viafrei-web#13, `WEB_API_SOURCES` `search`): what a typed name means, ported from the
 * main app's shared rule (its `parseSearchQuery`, `searchKey`, `matchScoreOfKey` and the road-number fold), so a search
 * the site answers from viafrei-api ranks and matches exactly as the digest's did.
 *
 *  - a name is compared under one fold on both sides: case, ß/ss, diacritics, every run of non-letters one space, and
 *    "Hauptbahnhof" (and its English forms) written `hbf`; a typed "oe ue ae" is asked BESIDE what was typed as the
 *    bare vowel ("Koeln" also asks `koln`), never instead of it;
 *  - a motorway number ("A 7", "a07", "BAB 7", "Autobahn 7") is the canonical `A7`; one typed in part ("a1") every
 *    motorway whose number begins so; one at the START of a longer query ("a96 karbach") that motorway and the rest;
 *  - a junction word anywhere ("Kreuz", "AK", "Dreieck", "AS", "interchange") asks for an interchange or an exit and is
 *    dropped from the name, the "-er" adjective before a Kreuz also asked without its ending ("Weinsberger Kreuz");
 *  - a station word ("Bahnhof", "Bf", "station") says a station is wanted and is dropped from the name.
 *
 * Pure: no I/O, no clock, no language.
 */
import { canonicalMotorway } from "../site/motorways.js";
import { isDigit, runEnd } from "./text-scan.js";

export const SEARCH_QUERY_MIN = 2;
export const SEARCH_QUERY_MAX = 60;

export type JunctionWord = "kreuz" | "dreieck" | "interchange" | "anschluss" | "junction";

/** The junction words, folded, with the kind each names (the main app's `JUNCTION_WORDS`). */
export const JUNCTION_WORDS: Readonly<Record<string, JunctionWord>> = Object.freeze({
  autobahnanschlussstelle: "anschluss",
  autobahnanschluss: "anschluss",
  autobahnausfahrt: "anschluss",
  autobahnkreuz: "kreuz",
  autobahndreieck: "dreieck",
  anschlussstelle: "anschluss",
  "motorway junction": "junction",
  "motorway exit": "anschluss",
  interchange: "interchange",
  junction: "junction",
  ausfahrt: "anschluss",
  abfahrt: "anschluss",
  kreuz: "kreuz",
  dreieck: "dreieck",
  exit: "anschluss",
  as: "anschluss",
  ak: "kreuz",
  ad: "dreieck",
});

/** Whether a junction word asks for an interchange, an exit, or says only "a junction" (null). */
export function junctionWordAsks(w: JunctionWord): "interchange" | "exit" | null {
  return w === "anschluss" ? "exit" : w === "junction" ? null : "interchange";
}

const STATION_WORDS: readonly string[] = ["railway station", "train station", "bahnhof", "station", "bhf", "bf"];
const MAIN_STATION_WORDS: readonly string[] = ["central railway station", "main railway station", "central station", "main station", "hauptbahnhof", "main st", "central"];

const phrases = (list: readonly string[]): readonly (readonly string[])[] =>
  [...list].sort((a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length).map((x) => x.split(" "));
const JUNCTION_PHRASES = phrases(Object.keys(JUNCTION_WORDS));
const STATION_PHRASES = phrases(STATION_WORDS);
const MAIN_STATION_PHRASES = phrases(MAIN_STATION_WORDS);

function phraseAt(words: readonly string[], i: number, list: readonly (readonly string[])[]): readonly string[] | null {
  return list.find((p) => p.every((w, k) => words[i + k] === w)) ?? null;
}

function withoutPhrases(words: readonly string[], list: readonly (readonly string[])[]): { readonly rest: string[]; readonly found: string[] } {
  const rest: string[] = [];
  const found: string[] = [];
  for (let i = 0; i < words.length; ) {
    const p = phraseAt(words, i, list);
    if (p === null) rest.push(words[i++] ?? "");
    else {
      found.push(p.join(" "));
      i += p.length;
    }
  }
  return { rest, found };
}

/** The main app's `normalizeName`: case, ß/ss, diacritics, every run of non-letters one space. */
export function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** A typed digraph as its bare vowel ("koeln" → "koln"), or null when there is none. */
function transliterateDigraphs(folded: string): string | null {
  const out = folded.replaceAll("oe", "o").replaceAll("ue", "u").replaceAll("ae", "a");
  return out === folded ? null : out;
}

/** The key a name is compared under, stored and typed alike. */
export function searchKey(raw: string): string {
  const words = normalizeName(raw).split(" ").filter((w) => w !== "");
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const p = phraseAt(words, i, MAIN_STATION_PHRASES);
    if (p === null) out.push(words[i++] ?? "");
    else {
      out.push("hbf");
      i += p.length;
    }
  }
  return out.join(" ");
}

export type SearchQuery = {
  readonly text: string;
  readonly keys: readonly string[];
  readonly road: string | null;
  readonly roadPrefix: string | null;
  readonly roadThen: { readonly road: string; readonly rest: readonly string[] } | null;
  readonly junction: JunctionWord | null;
  readonly junctionKeys: readonly string[];
  readonly station: boolean;
  readonly stationKeys: readonly string[];
};

function withDigraphs(key: string): string[] {
  const t = transliterateDigraphs(key);
  return [...new Set([key, ...(t === null ? [] : [searchKey(t)])])].filter((k) => k !== "");
}

/** The motorway number a text that is only a motorway asks ("A 7", "bab-07", "Autobahn 7" → "7"), or null. */
export function roadPrefixOf(text: string): string | null {
  return /^\s*(?:a|bab|autobahn)\s*(?:[-.]\s*)?0*([1-9][0-9]{0,2})\s*$/iu.exec(text)?.[1] ?? null;
}

/** What a typed text asks, or null when it is outside 2–60 characters or folds to nothing. */
export function parseSearchQuery(raw: string): SearchQuery | null {
  const text = raw.trim();
  if (text.length < SEARCH_QUERY_MIN || text.length > SEARCH_QUERY_MAX) return null;
  const key = searchKey(text);
  if (key === "") return null;
  const keys = withDigraphs(key);
  const words = key.split(" ");
  const road = canonicalMotorway(text);
  const roadPrefix = roadPrefixOf(text);
  let roadThen: SearchQuery["roadThen"] = null;
  for (let n = Math.min(3, words.length - 1); n >= 1 && roadThen === null; n--) {
    const head = canonicalMotorway(words.slice(0, n).join(" "));
    const rest = words.slice(n).join(" ");
    if (head !== null && rest !== "") roadThen = { road: head, rest: withDigraphs(rest) };
  }
  const jw = withoutPhrases(words, JUNCTION_PHRASES);
  const named = jw.rest;
  const junction: JunctionWord | null = jw.found.length === 0 ? null : (JUNCTION_WORDS[jw.found[jw.found.length - 1] ?? ""] ?? null);
  const junctionKeys =
    junction === null || named.length === 0
      ? []
      : [...new Set([named.join(" "), named.map((w) => (w.length > 5 && w.endsWith("er") ? w.slice(0, -2) : w)).join(" ")].flatMap(withDigraphs))];
  const plain = withoutPhrases(words, STATION_PHRASES).rest;
  const station = plain.length < words.length && plain.length > 0;
  return { text, keys, road, roadPrefix, roadThen, junction, junctionKeys, station, stationKeys: station ? withDigraphs(plain.join(" ")) : keys };
}

export type MatchScore = 0 | 1 | 2 | 3;

/** How well a name already folded by `searchKey` answers the keys: 3 it is one, 2 it begins with one, 1 a word of it does (or it contains one of four letters or more). */
export function matchScoreOfKey(n: string, keys: readonly string[]): MatchScore {
  let best: MatchScore = 0;
  for (const k of keys) {
    if (k === "") continue;
    if (n === k) return 3;
    if (n.startsWith(k)) best = Math.max(best, 2) as MatchScore;
    else if (n.includes(` ${k}`) || (k.length >= 4 && n.includes(k))) best = Math.max(best, 1) as MatchScore;
  }
  return best;
}

export const matchScore = (name: string, keys: readonly string[]): MatchScore => matchScoreOfKey(searchKey(name), keys);

/** The main app's `roadRefKey`: upper case, no space, dot, hyphen or underscore, the number's leading zeros dropped. */
export function roadRefKey(road: string): string | null {
  const compact = road.toUpperCase().replace(/[\s._-]+/g, "");
  if (compact === "") return null;
  const letters = runEnd(compact, 0, (ch) => ch !== undefined && ch >= "A" && ch <= "Z");
  const zeros = runEnd(compact, letters, (ch) => ch === "0");
  const digits = runEnd(compact, zeros, isDigit);
  if (letters === 0 || digits === letters) return compact;
  // a number of zeros only keeps one
  return digits > zeros ? `${compact.slice(0, letters)}${compact.slice(zeros)}` : `${compact.slice(0, letters)}0${compact.slice(zeros)}`;
}

/** A key a road page can be about: B, L or S, one to four digits, one optional letter. */
export const ROAD_PAGE_KEY = /^(B|L|S)([1-9]\d{0,3})([A-Z]?)$/;
