/** A publisher's German title on a page: whole on the German one, its road and place names alone on every other. */
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { junctionNameHtml } from "../../blocks/junction-name.js";
import { splitAtSpacedDashes, TOWARD } from "../../home/report-text.js";
import { showsOriginal } from "../../i18n/original.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";

/** Words no name of a place holds, each on its own ("Saarbrücken-Von-der-Heydt" is a name): the joints of a German sentence and its words for the road. */
const PROSE_WORDS: ReadonlySet<string> = new Set([
  "zwischen", "und", "oder", "nach", "von", "vom", "vor", "bis", "bei", "aus", "in", "auf", "mit", "für", "wegen", "km", "beide", "beiden", "beider", "gesperrt", "frei",
  "stau", "ausfahrt", "einfahrt", "auffahrt", "abfahrt", "hitze", "notfall", "hochwasser", "meldung",
]);
/**
 * A word for works, a closure, an accident or the weather, as a word of its own or at the end of a compound
 * ("Verkehrsunfall", "Ölspur"). No ending that names of places have as well: "Stau" (Lostau), "Brand" (Wüstenbrand),
 * "Bau" (Offenbau), "Bruch" (Hasbruch), "Eis" (Niederpleis), "Stelle" and "Regen", which are towns, are whole words above or longer here.
 */
const EVENT_ENDINGS = [
  "sperrung", "vollsperre", "nachtsperre", "baustelle", "gefahrenstelle", "unfallstelle", "engstelle", "arbeiten", "sanierung", "erneuerung", "verengung", "einengung", "neubau", "ausbau", "umbau", "abbau", "aufbau",
  "einrichtung", "maßnahme", "reparatur", "prüfung", "montage", "markierung", "verlegung", "pflege", "unfall", "unfälle", "behinderung", "störung", "umleitung", "einschränkung", "kontrolle", "panne", "fahrzeugbrand",
  "schaden", "schäden", "spur", "fahrbahn", "fahrstreifen", "verkehr", "gefahr", "warnung", "verkehrsmeldung", "störungsmeldung", "glätte", "glatteis", "nebel", "frost", "sturm", "sturmböen", "gewitter", "schneefall", "tauwetter", "dauerregen", "starkregen",
] as const;
/** Whether a word ends in one of them, in the singular or the plural. */
const isEventWord = (word: string): boolean => EVENT_ENDINGS.some((e) => word.endsWith(e) || word.endsWith(`${e}n`) || word.endsWith(`${e}en`));
/** The small words inside a place's own name ("Neustadt an der Weinstraße"); any other word in lower case is prose. */
const NAME_PARTICLES: ReadonlySet<string> = new Set(["am", "an", "der", "dem", "den", "im", "ob", "vorm", "a", "d", "i", "v"]);
const LOWER_CASE = /^\p{Ll}/u;
/** Whether a text is a place's name: no mark or word of a sentence, no word for an event (each part of a hyphened word counts), and no other word in lower case. */
function isPlaceName(t: string): boolean {
  if (!/\p{Lu}/u.test(t) || /[,;:]/u.test(t)) return false;
  const words = t.match(/[\p{L}\p{N}-]+/gu) ?? [];
  if (words.some((w) => PROSE_WORDS.has(w.toLowerCase()))) return false;
  const parts = words.flatMap((w) => w.split("-"));
  return !parts.some((w) => isEventWord(w.toLowerCase()) || (LOWER_CASE.test(w) && !NAME_PARTICLES.has(w)));
}

/** A stretch of names, "AS Seesen - AS Echte" or "Hannover -> Kassel", its junction types in the page's words; null when a part is no name. */
function stretchHtml(lang: Lang, stretch: string): string | null {
  const ways = stretch.split(/-{1,3}>|→/u).map((w) => splitAtSpacedDashes(w.trim()).map((n) => n.trim()));
  if (!ways.flat().every(isPlaceName)) return null;
  return ways.map((names) => names.map((n) => junctionNameHtml(lang, n)).join(" – ")).join(" → ");
}

/** One part of a title: a stretch, with the destination after the German word for the direction in the page's words; "" for prose. */
function titlePartHtml(lang: Lang, part: string): string {
  const said = part.split(TOWARD);
  if (said.length === 1) return stretchHtml(lang, part) ?? "";
  const from = said[0] === "" ? "" : stretchHtml(lang, said[0] ?? "");
  const to = stretchHtml(lang, said[1] ?? "");
  if (said.length > 2 || from === null || to === null) return "";
  return [from, fillHtml(BLOCKS_COPY[lang].entries.dir.toward, { to })].filter((x) => x !== "").join(" · ");
}

/** The road a title begins with ("A7 | …", "A7 Hannover …"). */
const TITLE_ROAD = /^[ABLK] ?\d{1,4}(?=[\s|]|$)/u;
/**
 * A publisher's German title as a line of the page: whole on the German page. On every other its road and the names of
 * its places, the junction types and the direction in the page's words; a part that is German prose is not printed, and
 * a title that names no place is "".
 */
export function titleHtml(lang: Lang, title: string | null): string {
  const t = (title ?? "").trim();
  if (t === "") return "";
  if (showsOriginal(lang)) return nameHtml(t);
  const road = TITLE_ROAD.exec(t)?.[0] ?? "";
  const rest = t.slice(road.length).trim();
  const parts = rest.split("|").map((p) => titlePartHtml(lang, p.trim())).filter((p) => p !== "");
  if (parts.length === 0) return "";
  const body = parts.join(" · ");
  if (road === "") return body;
  return nameHtml(road) + (rest.startsWith("|") ? " · " : " ") + body;
}
