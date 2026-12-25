/**
 * One road situation as a driver reads it (viafrei-web#13): the main app's entry (its shared entry renderer) by
 * meaning, written from viafrei-api's RoadSituation, in one order on every page that lists situations — the motorway,
 * exit and place pages alike:
 *
 *   1. where — the junction pair or the one junction the answer names, then the town and the Land;
 *   2. which direction — the carriageway's signed destination, as published;
 *   3. when — start and end with the weekday, and a relative hint;
 *   4. what it means for a driver — the published closure, lanes and delay only, never guessed;
 *   5. what it is — the situation's kind in the page's words;
 *
 * then the map link, the source, and the publisher's own wording once (German, marked so on a translated page).
 * The words are the main app's entry words (`BLOCKS_COPY.entries`); nothing here is a second translation.
 */
import { esc } from "@viafrei/design";
import { mapLink } from "./map-app.js";
import { dateTimeFormat, relativeTimeFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { ROUTE_WORDS } from "../site/slug.js";
import { splitAtSpacedDashes, TOWARD, wayOf } from "../home/report-text.js";
import { BLOCKS_COPY, fill } from "./copy.js";

/** The released RoadSituation's fields the entry reads, `state` and `town` among them. */
export type Situation = {
  readonly id: string;
  readonly kind: "closure" | "roadworks" | "jam" | "accident" | "hazard" | "restriction" | "weather" | "other";
  readonly direction: "north" | "east" | "south" | "west" | "both" | "unknown";
  readonly directionText: string | null;
  readonly location: { readonly lat: number; readonly lon: number } | null;
  /** Set by the page on an item the API calls planned: its time is said, never that it is in force. */
  readonly planOnly?: boolean;
  /** The whole work's start and end. */
  readonly validity: { readonly from: string; readonly until: string | null };
  /** API 2.26.0: the phase whose words the row shows, of works told in phases (viafrei-api#553); absent for works told as a whole: read by `phaseOf` alone. */
  readonly wordsPhase?: { readonly from: string | null; readonly until: string | null; readonly state: string } | null;
  readonly lanes: { readonly closed: number | null; readonly total: number | null } | null;
  readonly delayMin: number | null;
  /** The publisher's title, or ViaFrei's own word for the kind (`headlineBy`); empty when the licence allows neither. */
  readonly headline: string;
  /** Who worded the headline: `publisher`, `viafrei` (one fixed table of the API's) or null for an empty one. Absent from an API before it: the publisher. */
  readonly headlineBy?: string | null;
  /** ViaFrei's own headline in the page's language, where the API's table holds it. */
  readonly headlineTranslation?: { readonly language: string; readonly text: string } | null;
  readonly description: string | null;
  readonly textLanguage: string;
  /**
   * Release A: on a page asked in another language than German, whether headline and description are in it (`done`),
   * still German while the API's translation is being made (`pending`), or German for good (`none`). Absent: as `done`.
   */
  readonly translation?: "done" | "pending" | "none";
  /**
   * The API's translation of `description` into the page's language (`MessageTranslation`): present only on a page in
   * another language than German when the licence permits; `pending` while it is made, `none` when it never will be.
   */
  readonly descriptionTranslation?: MessageTranslation | null;
  /** The road the situation is on ("A3", "B9"); null or absent off a numbered road. */
  readonly road?: string | null;
  /** The platform's stable key of the event (`source:sourceId#sourceKey`); null for a situation of no such record. */
  readonly eventKey?: string | null;
  readonly blocked: boolean;
  readonly closureScope: "ramp" | "carriageway" | null;
  readonly position: {
    readonly junctionFrom: string | null;
    readonly junctionTo: string | null;
    /** The junctions' numbers in the BASt register. */
    readonly junctionFromNumber?: string | null;
    readonly junctionToNumber?: string | null;
    /** What each junction is (interchange, triangle, junction): the API names it bare, its type word comes from here. */
    readonly junctionFromKind?: string | null;
    readonly junctionToKind?: string | null;
  } | null;
  readonly sourceFamily: string;
  /**
   * Release B: the Autobahn GmbH list a situation comes from — `warning`, `roadworks`, `closure`, `closure_entry_exit`
   * (an open enumeration); null for another publisher, absent while the API does not state it.
   */
  readonly autobahnList?: string | null;
  /** The Land's two-digit code. */
  readonly state?: string | null;
  /** The nearest town, with its slug for the place page. */
  readonly town?: { readonly name: string; readonly slug: string | null } | null;
  /** API 2.22: the other families that state this same situation, listed once; the row names each beside `sourceFamily`. */
  readonly alsoFrom?: readonly string[];
  /** API 2.22: a city roadwork's place in its publisher's own words (German, the house number as published). */
  readonly place?: string;
  /** API 2.22: whom a city roadwork is done for or by; public bodies and companies alone (the API's reviewed list). Both enumerations are open. */
  readonly works?: readonly { readonly role: string; readonly name: string; readonly kind: string }[];
  /** API 2.28: what a city or Land states of its roadworks (width, limits, hours, reason, page), read by `work-facts.ts`; absent when it states none. */
  readonly workFacts?: unknown;
  /** The length of the stretch in metres. */
  readonly lengthM?: number | null;
};

/** viafrei-api's `MessageTranslation`: a publisher's text in the page's language, `machine` when the engine made it. */
export type MessageTranslation = { readonly language: string; readonly machine: boolean; readonly state: "done" | "pending" | "none"; readonly text: string | null };

export type EntryInput = {
  readonly situation: Situation;
  /** The publishers' names of every source that carries it (the attribution titles). */
  readonly sources: readonly string[];
  /** The row's anchor. */
  readonly id?: string;
  /** The what line in a card's own words (a roadworks row's published title), instead of the kind. */
  readonly what?: string;
  /** The wording line already written (a road card's message text, `messageTextHtml`), instead of `wordingHtml`. */
  readonly wordingHtml?: string;
  /** Leave the publisher's wording out (a card that says it in its own detail line). */
  readonly wordingHidden?: boolean;
  /** Extra HTML after the lines (a card's detail, as the main app's motorway jam rows carry). */
  readonly tail?: string;
  /** A road page's link of a junction the row names to that junction's exit page (its name, its register number); null: plain. */
  readonly junctionHref?: (name: string, no: string | null | undefined) => string | null;
};

const name = (n: string): string => `<span translate="no">${esc(n)}</span>`;
import { junctionNameHtml, wholeJunction } from "./junction-name.js";
import { explanationOf, workFactsHtml, workTranslations } from "./work-facts.js";
import { ORIGINAL_LANG, pageWords, showsOriginal } from "../i18n/original.js";

/** A template with HTML slots: the template escaped, the slots put in as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>): string {
  const keys = Object.keys(slots);
  let out: string = esc(fill(template, Object.fromEntries(keys.map((k, i) => [k, `\u0000${String(i)}\u0000`]))));
  keys.forEach((k, i) => {
    out = out.replace(`\u0000${String(i)}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

/**
 * A city roadwork's place as published: German on every page and marked so, never translated; "" when the row has none,
 * and on the German page when the description quoted below says it already: as its whole, or as its start ("place · text").
 */
function placeHtml(lang: Lang, s: Situation): string {
  const place = typeof s.place === "string" ? noteText(s.place) : "";
  const said = noteText(s.description ?? "");
  return place === "" || (showsOriginal(lang) && (said === place || said.startsWith(`${place} · `))) ? "" : `<span lang="de" translate="no">${esc(place)}</span>`;
}

/** The order the parties of a roadwork are named in; a role the API added since has no word here and is not said. */
const WORKS_ROLES = ["client", "contractor", "responsible", "requester"] as const;
/** The kinds of party that may be named: a person never is, nor a kind the API added since. */
const WORKS_KINDS: ReadonlySet<string> = new Set(["public", "company"]);
/** Whom a city roadwork is done for or by, one part per role, the names as published. */
function worksHtml(lang: Lang, s: Situation): string {
  const c = BLOCKS_COPY[lang].entries.works;
  const all: NonNullable<Situation["works"]> = Array.isArray(s.works) ? s.works : [];
  return WORKS_ROLES.flatMap((role) => {
    const names = [...new Set(all.filter((w) => w.role === role && WORKS_KINDS.has(w.kind) && typeof w.name === "string").map((w) => w.name.trim()))].filter((n) => n !== "");
    return names.length === 0 ? [] : [fillHtml(c[role], { names: names.map(name).join(", ") })];
  }).join(" · ");
}

/** Line 1: where. */
export function whereHtml(lang: Lang, s: Situation, junctionHref: EntryInput["junctionHref"] = undefined): string {
  const c = BLOCKS_COPY[lang].entries;
  const p = s.position;
  const a = p?.junctionFrom ?? null;
  const b = p?.junctionTo ?? null;
  // two equal numbers say nothing (the register numbers an exit and its interchange alike): the pair is named bare
  const bare = (p?.junctionFromNumber ?? null) !== null && p?.junctionFromNumber === p?.junctionToNumber;
  // a junction named whole ("AS Köln-Mülheim") in the page's own words (#449): the type word never stands on a translated page
  // (0.11.7's `junctionNamed`): its type word from the kind the API states beside the bare name, then its number
  const plain = (n: string, no: string | null | undefined, kind: string | null | undefined): string => {
    const whole = junctionNameHtml(lang, wholeJunction({ name: n, kind: kind ?? null }));
    return bare || no === null || no === undefined || no === "" ? whole : `${whole} (${name(no)})`;
  };
  // on a road page, today's row links the junction to its exit page
  const named = (n: string, no: string | null | undefined, kind: string | null | undefined): string => {
    const href = junctionHref?.(n, no) ?? null;
    return href === null ? plain(n, no, kind) : `<a href="${esc(href)}">${plain(n, no, kind)}</a>`;
  };
  const head =
    a !== null && b !== null && a !== b
      ? fillHtml(c.where.between, { a: named(a, p?.junctionFromNumber, p?.junctionFromKind), b: named(b, p?.junctionToNumber, p?.junctionToKind) })
      : a !== null
        ? fillHtml(c.where.at, { a: named(a, p?.junctionFromNumber, p?.junctionFromKind) })
        : b !== null
          ? fillHtml(c.where.at, { a: named(b, p?.junctionToNumber, p?.junctionToKind) })
          : "";
  const town = s.town === null || s.town === undefined ? "" : fillHtml(c.where.near, { town: s.town.slug === null ? name(s.town.name) : `<a href="/${lang}/${ROUTE_WORDS.place}/${esc(s.town.slug)}">${name(s.town.name)}</a>` });
  const land = s.state === null || s.state === undefined ? "" : esc((c.lands as Readonly<Record<string, string>>)[s.state] ?? "");
  return [head, placeHtml(lang, s), town, land].filter((x) => x !== "").join(" · ");
}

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
  if (showsOriginal(lang)) return name(t);
  const road = TITLE_ROAD.exec(t)?.[0] ?? "";
  const rest = t.slice(road.length).trim();
  const parts = rest.split("|").map((p) => titlePartHtml(lang, p.trim())).filter((p) => p !== "");
  if (parts.length === 0) return "";
  const body = parts.join(" · ");
  if (road === "") return body;
  return name(road) + (rest.startsWith("|") ? " · " : " ") + body;
}

/** Line 2: which direction; the destination is the publisher's place name, marked as a name. */
export function directionHtml(lang: Lang, s: Situation): string {
  const c = BLOCKS_COPY[lang].entries.dir;
  const way = wayOf(s.directionText);
  if (way !== null) return way.both ? esc(c.both) : fillHtml(c.toward, { to: name(way.to) });
  return esc(s.direction === "both" ? c.both : c.unknown);
}

/** "Mi., 29. Okt., 20:00" in Berlin, with the year when it is not `now`'s. */
export function weekdayWhen(lang: Lang, d: Date, now: Date): string {
  const year = (x: Date): string => dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric" }).format(x);
  const y: Intl.DateTimeFormatOptions = year(d) === year(now) ? {} : { year: "numeric" };
  return dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "short", ...y, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

/** "in 3 hours", "in 6 days", "2 days ago": minutes under an hour and a half, hours under a day and a half, else days. */
export function relativeHint(lang: Lang, d: Date, now: Date): string {
  const s = (d.getTime() - now.getTime()) / 1000;
  const f = relativeTimeFormat(TAGS[lang], { numeric: "auto" });
  if (Math.abs(s) < 90 * 60) return f.format(Math.round(s / 60), "minute");
  if (Math.abs(s) < 36 * 3600) return f.format(Math.round(s / 3600), "hour");
  return f.format(Math.round(s / 86400), "day");
}

/** The own time of the phase whose words a row shows (viafrei-api#553); null where the answer states none, so the row reads as before. A start or an end the publisher leaves open is null. */
export function phaseOf(s: { readonly wordsPhase?: unknown }): { readonly from: Date | null; readonly until: Date | null } | null {
  const p = typeof s.wordsPhase === "object" && s.wordsPhase !== null ? (s.wordsPhase as Readonly<Record<string, unknown>>) : {};
  const at = (v: unknown): Date | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
  const from = at(p["from"]);
  const until = at(p["until"]);
  return from === null && until === null ? null : { from, until };
}

/**
 * How the phase of a row's words stands at `now`; null for works told as a whole. The API's answer is kept for minutes and
 * its `state` with it, so the clock may put a phase in force that was read as still to come, but never takes one out that
 * was read as in force: at its end the next phase may start that minute, and only the next reading knows it (`reached`).
 * Such a phase stands until the whole works end or the API says it has ended.
 */
export function phaseNow(s: { readonly wordsPhase?: unknown; readonly validity?: unknown }, now: Date): "not_begun" | "in_force" | "reached" | "ended" | null {
  const phase = phaseOf(s);
  if (phase === null) return null;
  const t = now.getTime();
  const { state } = s.wordsPhase as { readonly state?: unknown };
  const works = Date.parse(String((s.validity as { readonly until?: unknown } | null | undefined)?.until));
  const over = phase.until !== null && phase.until.getTime() <= t;
  if (works <= t) return "ended";
  if (state === "in_force") return over ? "reached" : "in_force";
  if (over) return "ended";
  if (phase.from !== null && phase.from.getTime() > t) return "not_begun";
  return state === "ended" && phase.until === null ? "ended" : "in_force";
}

/** A closure (or any other row) as far as its time goes. */
export type RowNow = "to_come" | "in_force" | "over";
type Timed = { readonly wordsPhase?: unknown; readonly validity?: unknown };

/**
 * THE one rule of what is in force at `now`, for a row with a phase and for one told as a whole: every list, lamp, count,
 * heading and map mark asks it. A phase by `phaseNow` (one whose end is reached with the next not read still stands); a
 * row without one by its own start and end, an instant it does not state deciding nothing.
 */
export function rowNow(s: Timed, now: Date): RowNow {
  const phase = phaseNow(s, now);
  if (phase !== null) return phase === "not_begun" ? "to_come" : phase === "ended" ? "over" : "in_force";
  const v = (s.validity ?? {}) as { readonly from?: unknown; readonly until?: unknown };
  if (Date.parse(String(v.from)) > now.getTime()) return "to_come";
  return Date.parse(String(v.until)) <= now.getTime() ? "over" : "in_force";
}

type LampRow = Timed & { readonly id?: unknown; readonly kind?: unknown; readonly road?: unknown; readonly blocked?: unknown; readonly closureScope?: unknown; /** The operator's own list a row is from: only its rows carry one. */ readonly autobahnList?: unknown; /** Set by the page on a planned closure of the road's status that has begun since the read. */ readonly announced?: unknown };

/** Whether the row closes the carriageway or the whole road: what the red lamp stands for. */
const closesRoad = (s: LampRow): boolean => s.blocked === true && s.closureScope !== "ramp";

/** Whether a closure in force at `now` was still to come when the answer was written (`readAt`), so that its lamp and counts do not hold it. */
function begunSince(s: LampRow, readAt: Date, now: Date): boolean {
  if (!closesRoad(s) || rowNow(s, now) !== "in_force") return false;
  if (s.announced === true) return true;
  return phaseOf(s) === null ? rowNow(s, readAt) === "to_come" : (s.wordsPhase as { readonly state?: unknown }).state === "not_begun" && phaseOf(s)?.from !== null;
}

type Counted = Readonly<Record<string, unknown>>;
const moreClosures = (c: Counted, n: number): Counted => (n > 0 && typeof c["closures"] === "number" ? { ...c, closures: c["closures"] + n } : c);

/**
 * An answer with `lamp`, `lampReasons` and `situations` as it stands at `now`. The answer is kept for minutes, while the
 * page is written at every request: a closure that has begun since the answer was written (`readAt`), by its phase or by
 * its own start, turns the lamp red here, counted as a full closure, without waiting for the next read. The road
 * operator's counts (`roadWide`, a Land's `roads`) leave out its announced closures, so one begun since joins them; a
 * phase's works have begun before and are not counted twice. Everything else, and an answer without such a closure, is the
 * answer itself: the rows' own times are judged by the clock where they are written.
 */
export function lampedNow<T>(data: T, now: Date, readAt: Date): T {
  if (typeof data !== "object" || data === null) return data;
  const d = data as Readonly<Record<string, unknown>>;
  if (!Array.isArray(d["situations"]) || !Array.isArray(d["lampReasons"])) return data;
  const begun = (d["situations"] as readonly (LampRow | null)[]).filter((s): s is LampRow => s !== null && begunSince(s, readAt, now));
  if (begun.length === 0) return data;
  const reasons = d["lampReasons"] as readonly { readonly reason: string; readonly lamp: string; readonly count: number }[];
  const counted = reasons.filter((r) => r.reason === "road_closed").reduce((n, r) => n + r.count, 0);
  const uncounted = begun.filter((s) => s.kind === "closure" && (s.announced === true || (typeof s.autobahnList === "string" && phaseOf(s) === null)));
  // another publisher's message joins the messages' count
  const messages = begun.filter((s) => phaseOf(s) === null && String(s.id).startsWith("datex:")).length;
  const wide = d["roadWide"], roads = d["roads"];
  const police = (wide as Counted | null | undefined)?.["police"];
  return {
    ...data, lamp: "red", lampReason: "road_closed", lampReasons: [{ reason: "road_closed", lamp: "red", count: counted + begun.length }, ...reasons.filter((r) => r.reason !== "road_closed")],
    ...(typeof wide === "object" && wide !== null ? { roadWide: { ...moreClosures(wide as Counted, uncounted.length), ...(typeof police === "object" && police !== null ? { police: moreClosures(police as Counted, messages) } : {}) } } : {}),
    ...(Array.isArray(roads) ? { roads: (roads as readonly Counted[]).map((r) => moreClosures(r, uncounted.filter((s) => s.road === r["road"]).length)) } : {}),
  };
}

/** Whether the row is a closure of the carriageway or of the whole road that is not in force at `now`: it has not begun, or is over. */
export const closureIdle = (s: unknown, now: Date): boolean => typeof s === "object" && s !== null && closesRoad(s) && rowNow(s, now) !== "in_force";

/** The green lamp's line: that nothing is reported, or, over a list with a closure that is not in force, that nothing in force is. */
export function greenText(lang: Lang, situations: unknown, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  return Array.isArray(situations) && situations.some((s) => closureIdle(s, now)) ? c.greenListed : c.green;
}

/** A window with its weekdays: from its start to its end, or that no end is reported; its end alone where no start is stated. */
function spanText(lang: Lang, from: number | null, until: number | null, now: Date): string {
  const c = BLOCKS_COPY[lang].entries.when;
  if (from === null) return until === null ? c.unknown : fill(c.until, { b: weekdayWhen(lang, new Date(until), now) });
  const a = weekdayWhen(lang, new Date(from), now);
  return until === null || !Number.isFinite(until) ? `${fill(c.from, { a })}, ${c.noEnd}` : fill(c.span, { a, b: weekdayWhen(lang, new Date(until), now) });
}

/**
 * Line 3: when — the window with weekdays, "in force now" or the relative start. A row that shows the words of one phase
 * of a work says that phase's time first, whether it runs, has yet to begin or has ended, then the whole work's as such.
 */
export function whenText(lang: Lang, s: Pick<Situation, "validity" | "wordsPhase" | "planOnly">, now: Date): string {
  const c = BLOCKS_COPY[lang].entries.when;
  const phase = phaseOf(s);
  const all = { from: Date.parse(s.validity.from), until: s.validity.until === null ? null : Date.parse(s.validity.until) };
  if (phase !== null) {
    const p = { from: phase.from?.getTime() ?? null, until: phase.until?.getTime() ?? null };
    if (p.from !== all.from || p.until !== all.until) {
      const stands = phaseNow(s, now);
      const ended = stands === "ended" ? ` · ${c.phaseEnded}` : stands === "reached" ? ` · ${c.phaseNextUnread}` : "";
      const whole = Number.isFinite(all.from) ? ` · ${fill(c.whole, { span: spanText(lang, all.from, all.until, now) })}` : "";
      return `${ended === "" ? windowText(lang, p.from, p.until, now) : spanText(lang, p.from, p.until, now)}${ended}${whole}`;
    }
  }
  if (s.planOnly === true && rowNow(s, now) === "in_force" && Number.isFinite(all.from)) return spanText(lang, all.from, all.until, now);
  return Number.isFinite(all.from) ? windowText(lang, all.from, all.until, now) : c.unknown;
}

/** A window and how it lies to now. */
function windowText(lang: Lang, from: number | null, until: number | null, now: Date): string {
  const c = BLOCKS_COPY[lang].entries.when;
  const span = spanText(lang, from, until, now);
  const running = (from === null || from <= now.getTime()) && (until === null || until > now.getTime());
  const hint = running
    ? until === null
      ? c.running
      : `${c.running}, ${fill(c.ends, { rel: relativeHint(lang, new Date(until), now) })}`
    : from !== null && from > now.getTime()
      ? fill(c.starts, { rel: relativeHint(lang, new Date(from), now) })
      : "";
  return [span, hint].filter((x) => x !== "").join(" · ");
}

/** Line 4: what it means — the published closure, lanes and delay; "not stated" when none is published. */
export function impactHtml(lang: Lang, s: Situation): string {
  const c = BLOCKS_COPY[lang].entries.impact;
  const xs: string[] = [];
  if (s.blocked) xs.push(s.closureScope === "ramp" ? c.ramp_closed : s.closureScope === "carriageway" ? c.carriageway_closed : c.full_closure);
  const n = s.lanes?.closed ?? null;
  const of = s.lanes?.total ?? null;
  if (!s.blocked && n !== null && n > 0) xs.push(of === null ? fill(c.lanes_closed_n, { n }) : fill(c.lanes_closed, { n, of }));
  if (s.kind === "jam") xs.push(c.jam);
  if (s.kind === "hazard") xs.push(c.danger);
  return xs.length === 0 ? `<span class="entry__unknown">${esc(c.unknown)}</span>` : `<strong>${esc(xs.join(" · "))}</strong>`;
}

/** A jam's published delay, its own line after the sources ("+25 min"), as the main app's jam rows say it. */
export function delayText(lang: Lang, s: Situation): string {
  return s.kind !== "jam" || s.delayMin === null || s.delayMin <= 0 ? "" : esc(fill(BLOCKS_COPY[lang].motorwayTop.delay, { m: s.delayMin }));
}

/** Line 5: what it is — the kind in the page's words; a kind the API added since (its enumeration is open) is "other". */
export const whatText = (lang: Lang, s: Situation): string => {
  const kinds: Readonly<Record<string, string | undefined>> = BLOCKS_COPY[lang].entries.kinds;
  return kinds[s.kind] ?? BLOCKS_COPY[lang].entries.kinds.other;
};

/** What a headline's rules read of a situation. */
export type Headlined = Pick<Situation, "headline" | "headlineBy" | "headlineTranslation"> & { readonly kind: string };

/** The headline fields of an answer's row not yet checked: a missing or wrong one reads as absent. */
export function headlinedOf(x: Readonly<Record<string, unknown>>, kind: string): Headlined {
  const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
  const t = x["headlineTranslation"];
  const tr = typeof t === "object" && t !== null ? (t as Readonly<Record<string, unknown>>) : null;
  return { kind, headline: str(x["headline"]), headlineBy: typeof x["headlineBy"] === "string" ? x["headlineBy"] : null, headlineTranslation: tr === null ? null : { language: str(tr["language"]), text: str(tr["text"]) } };
}

/** The publisher's own headline: "" when the publisher gave none, whether the API's headline is empty or a word of ViaFrei's. */
export const publishedHeadline = (s: Pick<Headlined, "headline" | "headlineBy">): string => (s.headlineBy === "viafrei" ? "" : s.headline.trim());

/**
 * ViaFrei's own headline in the page's language, where it says more than the page's word for the kind: null for a
 * publisher's or an empty headline, for a language the API's table does not hold, and for a word that only says the
 * kind again ("Baustelle" beside "Bauarbeiten") or nothing ("Verkehrsmeldung"). Judged by the German word, which every
 * such answer carries.
 */
export function ownHeadline(lang: Lang, s: Headlined): string | null {
  if (s.headlineBy !== "viafrei" || s.headline.trim() === "") return null;
  const de = BLOCKS_COPY.de;
  const same = (w: string | undefined): boolean => w !== undefined && w.toLowerCase() === s.headline.trim().toLowerCase();
  const kinds: Readonly<Record<string, string | undefined>> = de.entries.kinds;
  if (same(kinds["other"])) return null;
  if (!neutralKind(s.kind) && (same(kinds[s.kind]) || same((de.mw.kind as Readonly<Record<string, string | undefined>>)[s.kind]))) return null;
  const t = s.headlineTranslation ?? null;
  const words = pageWords(lang, s.headline.trim(), t === null ? null : { ...t, state: "done" });
  return words.by === "none" ? null : words.text;
}
/** Whether the page's word for a kind says no kind ("Verkehrsmeldung": a jam, a hazard, one the page does not know). */
function neutralKind(kind: string): boolean {
  const kinds: Readonly<Record<string, string | undefined>> = BLOCKS_COPY.de.entries.kinds;
  return (kinds[kind] ?? kinds["other"]) === kinds["other"];
}

/** The what line: the kind in the page's words, with ViaFrei's own headline where it says more; alone where the kind's word says nothing. */
export function whatLine(lang: Lang, s: Situation): string {
  const own = ownHeadline(lang, s);
  if (own === null) return whatText(lang, s);
  return neutralKind(s.kind) ? own : `${whatText(lang, s)} · ${own}`;
}

/**
 * The publisher's wording, quoted once: its headline and text. A German text is never printed on a page in another
 * language (#449, one language per page; today's `messageTextHtml`, #1031): the line says the text is German only,
 * and "translation pending" while the API's translation is being made.
 */
export function wordingHtml(lang: Lang, s: Situation): string {
  const words = [publishedHeadline(s), s.description ?? ""].map((x) => x.trim()).filter((x) => x !== "");
  const text = [...new Set(words)].join(" — ");
  if (text === "") return "";
  if (!showsOriginal(lang) && s.textLanguage === ORIGINAL_LANG) {
    const c = BLOCKS_COPY[lang].entries;
    return `${esc(c.wording)}: ${esc(c.germanOnlyText)}${s.translation === "pending" ? ` · ${esc(c.translationPending)}` : ""}`;
  }
  const other = s.textLanguage !== lang ? ` lang="${esc(s.textLanguage)}"` : "";
  return `${esc(BLOCKS_COPY[lang].entries.wording)}: <q${other}>${esc(text)}</q>${translationNoteHtml(lang, s)}`;
}

/**
 * The note beside a publisher's German text on a page in another language (as the digest printed it): "Text only in
 * German", and "translation pending" while the API's translation is being made. Nothing on the German page or for a
 * translated text.
 */
export function translationNoteHtml(lang: Lang, s: Pick<Situation, "translation" | "textLanguage">): string {
  if (showsOriginal(lang) || s.textLanguage === lang || (s.translation !== "pending" && s.translation !== "none")) return "";
  const c = BLOCKS_COPY[lang].entries;
  return ` <small class="entry__lang">${esc(c.germanOnlyText)}${s.translation === "pending" ? ` · ${esc(c.translationPending)}` : ""}</small>`;
}

/** A message text longer than this is folded after its first sentence (three lines on a phone; the digest's rule). */
export const MESSAGE_FOLD_CHARS = 180;

/** A message text on one line: its runs of white space one space. */
const noteText = (t: string): string => t.replace(/\s+/gu, " ").trim();

/** The first sentence of a text, or its first `MESSAGE_FOLD_CHARS` characters cut at a word when no sentence ends there. */
export function firstSentence(text: string): string {
  const m = /^.{20,}?[.!?](?=\s+\p{Lu})/u.exec(text);
  if (m !== null && m[0].length <= MESSAGE_FOLD_CHARS) return m[0];
  return text.slice(0, MESSAGE_FOLD_CHARS).replace(/\s+\S*$/u, "");
}

/** A disclosure inside a card: the summary a full-size target, the body what it hides. */
const more = (summary: string, body: string): string =>
  `<details class="pcard__more"><summary class="pcard__moresum">${summary}</summary><div class="pcard__morebody">${body}</div></details>`;

/**
 * A message's anchor on the page (#1031, prod web 0.11.7's `messageAnchor`): `m-` and eight hex digits of FNV-1a over
 * the event's stable key, the same on the German page and on every other, so "Original (German) →" lands on the same
 * message there whatever the rows' order.
 */
export function messageAnchor(key: string): string {
  let h = 0x811c9dc5;
  for (const ch of key) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `m-${h.toString(16).padStart(8, "0")}`;
}

/**
 * A traffic message's own text as the road card's wording line (prod web 0.11.7's digest road card, #1031), its line
 * and the fold below the entry:
 *
 *  - German page: the publisher's description whole (the headline stays in the row's what line); a description past
 *    `MESSAGE_FOLD_CHARS` shows its first sentence and folds the whole behind "Ganzer Text".
 *  - Any other page: never the German words. With the API's translation (`done`) the line says "Automatic translation",
 *    quotes it (a long one folded like the German) and links "Original (German) →", the same row on the German page;
 *    without one it says the text is German only, linked the same way, and "translation pending" while it is made.
 *    Each link is named for its row (its road, else its kind), the arrow hidden from the accessible name.
 *
 * Null when the situation carries no description (its entry then keeps the shared wording line).
 */
export function messageTextHtml(lang: Lang, s: Pick<Situation, "description" | "descriptionTranslation" | "road" | "kind">, germanHref: string | null): { readonly line: string; readonly fold: string } | null {
  const text = noteText(s.description ?? "");
  if (text === "") return null;
  const c = BLOCKS_COPY[lang].entries;
  const words = pageWords(lang, text, s.descriptionTranslation);
  if (words.by === "publisher") {
    if (text.length <= MESSAGE_FOLD_CHARS) return { line: `${esc(c.wording)}: <q>${esc(text)}</q>`, fold: "" };
    return { line: `${esc(c.wording)}: <q>${esc(firstSentence(text))} …</q>`, fold: more(esc(c.fullText), `<q>${esc(text)}</q>`) };
  }
  const row = (s.road ?? "").trim() !== "" ? (s.road ?? "").trim() : whatText(lang, s as Situation);
  const arrow = ' <span aria-hidden="true">→</span>';
  const linked = (label: string): string =>
    germanHref === null ? esc(label) : `<a href="${esc(germanHref)}" hreflang="de" aria-label="${esc(`${label}: ${row}`)}">${esc(label)}${arrow}</a>`;
  if (words.by === "translation") {
    const t = noteText(words.text);
    const original = `<span class="entry__original">${linked(c.originalGerman)}</span>`;
    const label = `<span class="entry__machine">${esc(c.autoTranslation)}</span>`;
    if (t.length <= MESSAGE_FOLD_CHARS) return { line: `${label}: <q lang="${lang}">${esc(t)}</q> · ${original}`, fold: "" };
    return { line: `${label}: <q lang="${lang}">${esc(firstSentence(t))} …</q> · ${original}`, fold: more(esc(c.fullText), `<q lang="${lang}">${esc(t)}</q>`) };
  }
  const pending = words.pending ? ` · <span class="entry__pending">${esc(c.translationPending)}</span>` : "";
  return { line: `${esc(c.wording)}: ${linked(c.germanOnlyText)}${pending}`, fold: "" };
}

/** The credit of the translation engine's models (CC BY 4.0), said under a list that shows one of its texts. */
export const OPUS_MT_CREDIT = "Opus-MT, Helsinki-NLP (Tiedemann, Thottingal)";

/**
 * The note under a road card that shows a translated message (#1031 part 2): ours, automatic, the German binding, and,
 * when the engine made a text, the models' credit (CC BY 4.0). Null on the German page or with no translated row.
 */
export function translatedNoteHtml(lang: Lang, rows: readonly Pick<Situation, "descriptionTranslation" | "workFacts">[]): string | null {
  if (showsOriginal(lang)) return null;
  const done = rows.flatMap((s) => [s.descriptionTranslation ?? null, ...workTranslations(s)]).filter((t): t is MessageTranslation => t?.state === "done" && (t.text ?? "").trim() !== "");
  if (done.length === 0) return null;
  const credit = done.some((t) => t.machine)
    ? ` <span translate="no" lang="en">${esc(OPUS_MT_CREDIT)}</span> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">CC BY 4.0</a>)`
    : "";
  return `${esc(BLOCKS_COPY[lang].entries.translatedNote)}${credit}`;
}

/** The map link of the situation's point, or nothing when it has none (or one outside Germany's box). */
export function mapHtml(lang: Lang, s: Situation): string {
  return s.location === null ? "" : mapLink(lang, s.location.lat, s.location.lon);
}

/** The whole entry, its lines in the rule's order (each line's class a literal: the class vocabulary reads literals). */
export function entryHtml(lang: Lang, input: EntryInput, now: Date): string {
  const s = input.situation;
  const c = BLOCKS_COPY[lang].entries;
  const line = (open: string, html: string): string => (html === "" ? "" : `${open}${html}</span>`);
  // the publishers' names as every publisher name on the site: proper names a page does not translate
  const sources = input.sources.length === 0 ? "" : fillHtml(c.sources, { list: input.sources.map(name).join(", ") });
  // what is built and why: shortened in the row, whole on opening
  const reason = explanationOf(s);
  const why = reason === null ? null : messageTextHtml(lang, reason, null);
  const src = [sources, mapHtml(lang, s)].filter((x) => x !== "").join(" · ");
  return (
    `<div class="entry"${input.id === undefined ? "" : ` id="${esc(input.id)}"`}>` +
    line('<span class="entry__l entry__where">', whereHtml(lang, s, input.junctionHref)) +
    line('<span class="entry__l entry__dir">', directionHtml(lang, s)) +
    line('<span class="entry__l entry__when">', esc(whenText(lang, s, now))) +
    line('<span class="entry__l entry__impact">', impactHtml(lang, s)) +
    line('<span class="entry__l entry__impact">', workFactsHtml(lang, s, input.sources[0] ?? null, now)) +
    line('<span class="entry__l entry__what">', esc(input.what ?? whatLine(lang, s))) +
    line('<span class="entry__l entry__src">', src) +
    line('<span class="entry__l">', delayText(lang, s)) +
    line('<span class="entry__l">', worksHtml(lang, s)) +
    line('<span class="entry__l entry__wording">', input.wordingHidden === true ? "" : (input.wordingHtml ?? wordingHtml(lang, s))) +
    line('<span class="entry__l entry__wording">', why?.line ?? "") +
    (input.tail ?? "") +
    (why?.fold ?? "") +
    `</div>`
  );
}

/** The footnote: situations no publisher placed, counted, never listed as if placed. */
export function footnoteHtml(lang: Lang, n: number): string {
  return n <= 0 ? "" : `<p class="pcard__note entry__footnote">${esc(fill(BLOCKS_COPY[lang].entries.footnote, { n }))}</p>`;
}

/** Every family that states a situation: its own, then those the API listed it once with (`alsoFrom`). */
export const familiesOfSituation = (s: Pick<Situation, "sourceFamily" | "alsoFrom">): readonly string[] =>
  [...new Set([s.sourceFamily, ...(Array.isArray(s.alsoFrom) ? s.alsoFrom.filter((f): f is string => typeof f === "string") : [])])];

/** The names of every source that states a situation, each once (`EntryInput.sources`). */
export const sourcesOfSituation = (attribution: Parameters<typeof sourceNames>[0], s: Pick<Situation, "sourceFamily" | "alsoFrom">): readonly string[] =>
  [...new Set(familiesOfSituation(s).flatMap((f) => sourceNames(attribution, f)))];

/** The publisher names of a family's credit lines: each attribution's title, before its ": " (the main app's `sourceTitle`). */
export function sourceNames(attribution: readonly { readonly family: string; readonly text: string }[], family: string): string[] {
  const titles = attribution.filter((a) => a.family === family).map((a) => {
    const i = a.text.indexOf(": ");
    return i > 0 ? a.text.slice(0, i) : a.text;
  });
  return [...new Set(titles)];
}
