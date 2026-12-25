/**
 * The home's tiles, written by the site from viafrei-api's codes and numbers (viafrei-web#13): the nine live tiles and
 * the transit slot, each the shape and the words the main app's digest rendered them with (its
 * `presentation/tiles.ts` at release 2.6.57), so the page means what it meant.
 *
 * What changed is where the parts come from:
 *  - the state is the part's `outcome`: ok (current or, by its `seen`, no longer fresh), empty, and the three that
 *    show nothing — unavailable, timeout and withheld — each with its own word and sentence, never a figure;
 *  - every credit line is the part's `sources`, in their order, printed from `meta.attribution` as it arrives, with
 *    a licence-text link and, beside a share-alike source, the licence of our adapted figures; a source whose
 *    attribution is missing makes the tile show nothing (no figure without its source);
 *  - a licence note is printed in the credit line of the family it belongs to (`meta.notesByFamily`, on every data answer); an
 *    answer that does not split its notes has each of them printed on every credit line, never dropped;
 *  - every age is the part's `ageS` plus how long the site's cache has held the answer.
 */
import { ADAPTER_LICENCE } from "../site/adapter-licence.js";
import { entryLinkHtml } from "../site/source-entry.js";
import { isShownSource } from "../site/source-list.js";
import { creditTextOf } from "../site/summary-credit.js";
import { pagedRows } from "../lib/card-rows.js";
import { agePill, creditLine as creditFrame, esc, landNameOf, motorwayBadge, raw, tileFigure, tileHead, tileNote, tileShell, type Html, type RenderedState } from "@viafrei/design";
import { dateTimeFormat, numberFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import { CLARITY_STOP_CLASS } from "../analytics/clarity.js";
import { MOTORWAY_REGISTER, motorwayPath } from "../site/motorways.js";
import { placePath } from "../site/places.js";
import { slugify } from "../site/slug.js";
import { STATES, statePath } from "../site/states.js";
import { stationPath } from "../site/stations.js";
import { autobahnHeading, junctionOf, normPhrase, noteOf, splitAtSpacedDashes, wayOf, type Junction, type JunctionKind } from "./report-text.js";
import type { Lang } from "../site/pages.js";
import { HOME_COPY, tt, type CityKey, type TileKey } from "./copy.js";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { mapLink } from "../blocks/map-app.js";
import type { Attribution, GermanyNow, NowArea, NowJam, NowFacts, NowMainStation, NowPlace, NowReport, NowSeen, NowSourceCount, NowTiles, Outcome, PartBase } from "./germany-now.js";
import { showsOriginal } from "../i18n/original.js";

export { ADAPTER_LICENCE };
/** Up to this many source rows on a places tile, plus every stale one. */
export const TILE_SOURCE_ROWS = 6;
/** The ranked reports shown before the fold. */
const REPORT_ROWS = 3;
const CITY_JAM_ROWS = 3;
/** A junction this close is "at" it, not "near" it (the main app's AT_JUNCTION_MAX_M). */
const AT_JUNCTION_MAX_M = 2_000;

/** What one render needs beyond the part: the answer's frame and the page. */
export type RenderContext = {
  readonly lang: Lang;
  readonly meta: GermanyNow["meta"];
  /** How long the site's cache has held the answer, in seconds; every age grows by it. */
  readonly heldS: number;
};

// ---------------------------------------------------------------------------
// Words, numbers, times
// ---------------------------------------------------------------------------

const s = (x: string): Html => esc(x);
const now = (c: RenderContext): Date => new Date(Date.parse(c.meta.generatedAt) + c.heldS * 1000);
const intl = (lang: Lang, n: number): string => numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(n);

/** A share as the tiles print it: the number, a space, the per-cent sign. */
const percent = (n: number): string => `${String(n)} %`;

/** A span as a number and a unit, coarse on purpose (the main app's `span`), with the decimal comma but in English. */
export function duration(lang: Lang, seconds: number): string {
  const v = Math.max(0, seconds);
  let amount: string;
  let unit: string;
  if (v < 90) [amount, unit] = [String(v), "s"];
  else if (v < 5400) [amount, unit] = [String(Math.round(v / 60)), "min"];
  else if (v < 172_800) [amount, unit] = [(v / 3600).toFixed(1), "h"];
  else [amount, unit] = [(v / 86_400).toFixed(1), "d"];
  return `${lang === "en" ? amount : amount.replace(".", ",")} ${unit}`;
}

/** The part's seen, aged by the time the cache held the answer. */
export function aged(seen: NowSeen, heldS: number): NowSeen {
  if (seen.ageS === null || heldS <= 0) return seen;
  const ageS = seen.ageS + heldS;
  return { ...seen, ageS, stale: seen.stale || ageS > seen.staleAfterS };
}

function ageWords(lang: Lang, seen: NowSeen): string {
  if (seen.ageS === null) return tt(lang, "tile.never");
  if (seen.ageS < 45) return tt(lang, "tile.justNow");
  return tt(lang, "tile.ago", { d: duration(lang, seen.ageS) });
}

const berlinDay = (d: Date): string => dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const dayDelta = (at: Date, ref: Date): number => Math.round((Date.parse(berlinDay(at)) - Date.parse(berlinDay(ref))) / 86_400_000);

/** A Berlin moment with the year only when it is not this year's. */
export function berlinMoment(lang: Lang, d: Date, ref: Date): string {
  const year = berlinDay(d).slice(0, 4) !== berlinDay(ref).slice(0, 4) ? { year: "numeric" as const } : {};
  return dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", month: "short", ...year, hour: "2-digit", minute: "2-digit" }).format(d);
}

/** The Berlin clock time on the same day, else the moment. */
export function berlinClock(lang: Lang, d: Date, ref: Date): string {
  if (berlinDay(d) !== berlinDay(ref)) return berlinMoment(lang, d, ref);
  return dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

/** "today at 14:05", "yesterday at …", a weekday within the week, else the date (the main app's `momentText`). */
export function momentText(lang: Lang, d: Date, ref: Date): string {
  const time = dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(d);
  const delta = dayDelta(d, ref);
  if (delta === 0) return tt(lang, "moment.today", { t: time });
  if (delta === -1) return tt(lang, "moment.yesterday", { t: time });
  if (delta === 1) return tt(lang, "moment.tomorrow", { t: time });
  if (delta >= -6 && delta <= 6) return tt(lang, "moment.weekday", { w: dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", weekday: "long" }).format(d), t: time });
  return tt(lang, "moment.date", { d: dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" }).format(d), t: time });
}

/** A tile string with HTML slots: the words escaped, each slot put in as it is. */
function fill(lang: Lang, key: TileKey, slots: Readonly<Record<string, string>>, vars: Readonly<Record<string, string | number>> = {}): string {
  const keys = Object.keys(slots);
  let out: string = esc(tt(lang, key, { ...vars, ...Object.fromEntries(keys.map((k, i) => [k, `\u0000${i}\u0000`])) }));
  keys.forEach((k, i) => {
    out = out.replace(`\u0000${i}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

const nameHtml = (n: string): string => `<span translate="no">${s(n)}</span>`;
const nameLink = (n: string, href: string | null): string => (href === null ? nameHtml(n) : `<a href="${s(href)}" translate="no">${s(n)}</a>`);

function shield(lang: Lang, road: string): string {
  return motorwayBadge(s(road), { href: MOTORWAY_REGISTER.includes(road) ? motorwayPath(lang, road) : null, label: HOME_COPY[lang].motorwayBadge.replace("{road}", () => road) });
}

// ---------------------------------------------------------------------------
// States and credits
// ---------------------------------------------------------------------------

/** The rendered state of an outcome: unavailable, timeout and withheld all show nothing. */
export function stateOf(outcome: Outcome, stale: boolean): RenderedState {
  if (outcome === "ok") return stale ? "stale" : "ok";
  return outcome === "empty" ? "empty" : "error";
}

const NOTE_KEY: Readonly<Record<Exclude<Outcome, "ok">, TileKey>> = { empty: "tile.emptyNote", unavailable: "tile.errorNote", timeout: "tile.timeoutNote", withheld: "tile.withheldNote" };

/** The pill: the state's word, the age when there is a figure to age. */
function pill(lang: Lang, outcome: Outcome, state: RenderedState, seen: NowSeen | null): Html {
  const word = outcome === "withheld" ? tt(lang, "tile.withheld") : tt(lang, `tile.${state}`);
  const showsAge = (state === "ok" || state === "stale") && seen !== null;
  return agePill({ word: s(word), ...(showsAge ? { time: s(ageWords(lang, seen)) } : {}) });
}

function stateNote(lang: Lang, outcome: Outcome, state: RenderedState): string {
  if (outcome !== "ok") return tileNote(s(tt(lang, NOTE_KEY[outcome])));
  return state === "stale" ? tileNote(s(tt(lang, "tile.staleNote"))) : "";
}

const RVWD = /Verkehrswarndienst|RVWD|Landesmeldestelle Baden-Württemberg/u;
const RVWD_NAMES = /Rahmenrichtlinie für den Verkehrswarndienst|Landesmeldestelle Baden-Württemberg|Verkehrswarndienst|RVWD/gu;

/** The notes a family's credit line carries: its own, or, when the answer does not split them, all of them. */
function notesOf(c: RenderContext, family: string): readonly string[] {
  const own = c.meta.notesByFamily[family];
  return own === undefined ? [] : [...own.condition, ...own.purpose];
}

/**
 * The notes of an answer that does not split them by family (an answer without `meta.notesByFamily`): each printed once, after a
 * tile's credit lines, never dropped. They then also stand under a tile whose sources they do not concern, which the
 * `meta.notesByFamily` ends.
 */
export function looseNotes(c: RenderContext): string {
  if (Object.keys(c.meta.notesByFamily).length > 0) return "";
  const notes = [...c.meta.notes.condition, ...c.meta.notes.purpose];
  return notes.length === 0 ? "" : `<p class="credit credit--note">${notes.map((n) => noteHtml(c, n)).join(" ")}</p>`;
}

/**
 * The German a publisher's note carries into a translated page's note: its proper names (the RVWD's bodies, KVB's
 * company name) and its own words quoted („Diese Echtzeitdaten sind ungeprüft.“), each printed as a name a page
 * does not translate (`translate="no"`), as every publisher name on the site is.
 */
const squashed = (t: string): string => t.replace(/\s+/gu, " ").trim();
/** ViaFrei's own speed-camera notice as the API says it (German, English): the site's copy says it in every language. */
const SPEED_NOTICE: ReadonlySet<string> = new Set([BLOCKS_COPY.de.place.speed.notice, BLOCKS_COPY.en.place.speed.notice].map(squashed));

/** The API's note on the Hamburg car parks: its German quote is the city's own words. */
const HAMBURG_NOTE = /^Free spaces of the Hamburg car parks: the publisher states („[^“]*“) — these real-time figures are unverified\.$/u;

const NOTE_GERMAN = /„[^“]*“|Rahmenrichtlinie für den Verkehrswarndienst|Landesmeldestelle Baden-Württemberg|Verkehrswarndienst|Kölner Verkehrs-Betriebe AG/gu;

/**
 * A note as printed: verbatim, marked with the language its own text is in (`noteLang`), its German names and quotes
 * marked untranslated on a page that is not German; the RVWD condition in the page's own on a third language. What a
 * source says of its data (`meta.statements`) is in the language the answer names for it.
 */
export function noteHtml(c: Pick<RenderContext, "lang" | "meta">, note: string): string {
  const said = c.meta.statements?.find((x) => x.text === note);
  if (said !== undefined) return `<span class="credit__note" lang="${s(said.textLanguage)}">${s(note)}</span>`;
  // our own speed-camera notice (the API's in German or English): in the page's own words on a third language, as the card says it
  if (c.lang !== "de" && c.lang !== "en" && SPEED_NOTICE.has(squashed(note))) {
    return `<span class="credit__note" lang="${c.lang}">${s(BLOCKS_COPY[c.lang].place.speed.notice).replace("OLG Karlsruhe", () => nameHtml("OLG Karlsruhe"))}</span>`;
  }
  if (c.lang !== "de" && c.lang !== "en" && RVWD.test(note)) return `<span class="credit__note" lang="${c.lang}">${s(tt(c.lang, "jams.rvwd")).replace(RVWD_NAMES, (m) => nameHtml(m))}</span>`;
  // the Hamburg car parks' condition (the API's English, the city's German words quoted): on a third language in the
  // page's own words, the city's sentence kept verbatim as a quote a page does not translate (#449)
  const hh = c.lang !== "de" && c.lang !== "en" ? HAMBURG_NOTE.exec(note) : null;
  if (hh !== null) return `<span class="credit__note" lang="${c.lang}">${s(tt(c.lang, "parking.hamburgNote", { quote: "\u0000" })).replace("\u0000", () => `<span translate="no">${s(hh[1] ?? "")}</span>`)}</span>`;
  const text = showsOriginal(c.lang) ? s(note) : s(note).replace(NOTE_GERMAN, (m) => `<span translate="no">${m}</span>`);
  const lang = noteLang(note);
  return `<span class="credit__note"${lang === null ? "" : ` lang="${lang}"`}>${text}</span>`;
}

const GERMAN_WORDS = /(?<![\p{L}\p{N}])(?:der|die|das|und|nicht|ist|sind|für|von|zum|zur|den|dem|des|eine|ein|werden|wird|nur|mit|auf|bei|dürfen|daher)(?![\p{L}\p{N}])/gu;
const ENGLISH_WORDS = /(?<![\p{L}\p{N}])(?:the|of|and|is|are|to|for|by|with|without|any|not|only|may|be|its|these|this|from|under|shown)(?![\p{L}\p{N}])/gu;
const distinct = (text: string, words: RegExp): number => new Set(text.toLowerCase().match(words) ?? []).size;

/**
 * The language a note is written in, by its own words: a note keeps the language it is in (the publisher's German,
 * or the API's English), whatever language the answer's data is in (`meta.language` speaks of the data, not of the
 * notes). German when at least two distinct German function words stand outside its names and quotes; English when
 * at least two English ones do; null when neither, and the note then carries no language of its own.
 */
export function noteLang(note: string): "de" | "en" | null {
  const own = note.replace(NOTE_GERMAN, " ");
  if (distinct(own, GERMAN_WORDS) >= 2) return "de";
  if (distinct(own, ENGLISH_WORDS) >= 2) return "en";
  return null;
}

const https = (u: string | null | undefined): u is string => typeof u === "string" && u.startsWith("https://");

/** owner 2026-10-05: the licence text beside a credit line that owes it, in the page's language; "" without an https address. */
const licenceLink = (lang: Lang, url: string | null): string =>
  url !== null && https(url) ? ` · <a class="credit__licence" href="${s(url)}" rel="license noopener noreferrer" lang="${lang}">${s(tt(lang, "tile.licenceText"))}</a>` : "";

/** The notes a family's credit owes, as they stand after its line; "" for none. */
export const creditNotesHtml = (c: RenderContext, family: string): string => notesOf(c, family).map((n) => ` ${noteHtml(c, n)}`).join("");

/** One credit line: the attribution text linked to its source, the licence text, and the family's notes. */
export function creditLine(c: RenderContext, a: Attribution): string {
  const text = creditTextOf(a);
  const body = https(a.sourceUrl) ? `<a href="${s(a.sourceUrl)}" rel="license noopener noreferrer">${s(text)}</a>` : s(text);
  const licence = https(a.licenceUrl) ? ` · <a class="credit__licence" href="${s(a.licenceUrl)}" rel="license noopener noreferrer" lang="${c.lang}">${s(tt(c.lang, "tile.licenceText"))}</a>` : "";
  const notes = creditNotesHtml(c, a.family);
  const after = licence + entryLinkHtml(c.lang, a) + notes;
  return creditFrame({ body: raw(body), after: raw(after), ...(notes === "" ? {} : { modifier: "credit--note" }) });
}

/** Beside a share-alike source: the licence our adapted figures are released under. */
export function adapterLine(c: RenderContext, a: Attribution): string {
  if (!a.shareAlike) return "";
  return `<p class="tile__licence" lang="${c.lang}">${s(tt(c.lang, "tile.adapterLicence"))} <a href="${s(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${s(ADAPTER_LICENCE.name)}</a></p>`;
}

/** The attribution of each family, in the order given; null when one is missing (then nothing may be shown). */
function attributionsOf(c: RenderContext, families: readonly string[]): readonly Attribution[] | null {
  const out: Attribution[] = [];
  for (const f of new Set(families)) {
    const a = c.meta.attribution.find((x) => x.family === f);
    if (a === undefined) return null;
    out.push(a);
  }
  return out;
}

// one line once: the DWD's German and English warnings are one summary line
const creditsHtml = (c: RenderContext, list: readonly Attribution[]): string => [...new Set(list.map((a) => creditLine(c, a) + adapterLine(c, a)))].join("");

/**
 * One rendered tile, with the families its credit lines name, and for each the page the source register names for it
 * (the line's `sourceUrl`, null when the API states none): the business page classes an API credit by it (#1190).
 */
export type Rendered = {
  readonly html: string;
  readonly credits: readonly string[];
  readonly sourceUrls?: Readonly<Record<string, string | null>>;
  readonly state: RenderedState;
  readonly outcome: Outcome;
  /** It names a source the answer carries no credit line for, so it shows nothing: a page that judges credits leaves it out (#1190, B7). */
  readonly uncredited?: true;
};

/** A tile with nothing to show because a source it names has no credit line in the answer. */
const uncredited = (r: Rendered): Rendered => ({ ...r, uncredited: true });

/** Each credited family's register page (`Rendered.sourceUrls`). */
const sourceUrlsOf = (list: readonly Attribution[]): Readonly<Record<string, string | null>> => Object.fromEntries(list.map((a) => [a.family, a.sourceUrl]));

type Piece = {
  readonly title: string;
  readonly outcome: Outcome;
  readonly state: RenderedState;
  readonly seen: NowSeen | null;
  readonly figure?: { readonly value: string | null; readonly unit: string };
  readonly body: string;
  readonly credits: readonly Attribution[];
  /** Credit HTML written by the tile itself (a places tile's source rows); the families are still `credits`. */
  readonly creditHtml?: string;
  readonly note?: string;
  /** Extra class tokens on the tile's root (#717 C-4: the fuel tile's Clarity stop marker). */
  readonly marker?: string;
};

function section(id: string, c: RenderContext, p: Piece): Rendered {
  const html = tileShell({
    id,
    state: p.state,
    title: s(p.title),
    pill: pill(c.lang, p.outcome, p.state, p.seen),
    ...(p.figure === undefined ? {} : { figure: { value: p.figure.value === null ? null : s(p.figure.value), unit: s(p.figure.unit) } }),
    note: raw(p.note === undefined ? stateNote(c.lang, p.outcome, p.state) : tileNote(s(p.note))),
    body: raw(p.body),
    credits: (p.creditHtml ?? creditsHtml(c, p.credits)) === "" ? [] : [raw((p.creditHtml ?? creditsHtml(c, p.credits)) + looseNotes(c))],
    ...(p.outcome === "ok" ? {} : { attrs: { "data-outcome": p.outcome } }),
    ...(p.marker === undefined ? {} : { marker: p.marker }),
  });
  return { html, credits: p.credits.map((a) => a.family), sourceUrls: sourceUrlsOf(p.credits), state: p.state, outcome: p.outcome };
}

/** A part that shows nothing: its state, its word and its sentence; no figure, no body, no credit. */
function quietTile(id: string, c: RenderContext, title: string, outcome: Outcome, seen: NowSeen | null, extra: Partial<Piece> = {}): Rendered {
  const state = stateOf(outcome, false);
  return section(id, c, { title, outcome, state, seen: state === "empty" ? seen : null, body: "", credits: [], ...extra });
}

/** The sentence of a tile that holds nothing while a source it asked did not answer: that, in the place of "nothing reported"; nothing to change when every one did. */
/**
 * Whether a source the tile may show did not answer. The API names in `missingSources` also the families it may not give
 * under their licence; those the source list says it does not show (`shown`), or that it does not list, are no failure.
 */
const unanswered = (part: PartBase): boolean => part.missingSources.some(isShownSource);
const gapNote = (lang: Lang, part: PartBase): { readonly note?: string } => (!unanswered(part) ? {} : { note: BLOCKS_COPY[lang].gap.note });

/** The frame every tile judges first: a part that is not ok, or an ok part whose credits are missing, shows nothing. */
function framed<P extends PartBase & { readonly figures?: unknown }>(id: string, c: RenderContext, title: string, part: P | undefined): { readonly part: P & { readonly figures: NonNullable<P["figures"]> }; readonly credits: readonly Attribution[]; readonly seen: NowSeen } | Rendered {
  if (part === undefined) return quietTile(id, c, title, "unavailable", null);
  const seen = aged(part.seen, c.heldS);
  if (part.outcome !== "ok" || part.figures === undefined) return quietTile(id, c, title, part.outcome === "ok" ? "unavailable" : part.outcome, seen, part.outcome === "empty" ? gapNote(c.lang, part) : {});
  const credits = attributionsOf(c, part.sources);
  if (credits === null) return uncredited(quietTile(id, c, title, "unavailable", null));
  return { part: part as P & { readonly figures: NonNullable<P["figures"]> }, credits, seen };
}
const isRendered = (x: object): x is Rendered => "html" in x;

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------


/** The words that make a text a message about the road, not a place's name: each matched as a whole word, any case. Plain letters and spaces only: they are joined into ROAD_WORDS unescaped. */
const ROAD_WORD_LIST = [
  "gesperrt", "Sperrung", "Vollsperrung", "Teilsperrung", "Stau", "Baustelle", "Ende", "Beginn", "Parkplatz", "Rastplatz", "Rastanlage", "Raststätte",
  "Raststaette", "Rasthof", "Ausfahrt", "Auffahrt", "Abfahrt", "Einfahrt", "Zufahrt", "Fahrstreifen", "Fahrbahn", "Höhe", "Anschlussstelle", "Unfall",
  "Arbeiten", "Richtung",
] as const;
const ROAD_WORDS = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${ROAD_WORD_LIST.join("|")})(?![\p{L}\p{N}])`, "iu");
const SENTENCE_WORDS = /[,;]|\b(?:RF|RiFa|FR|zw|bis|und|nach|von|Richtung|km|beide)\b/u;
const isName = (t: string): boolean => t.trim() !== "" && !ROAD_WORDS.test(t) && !SENTENCE_WORDS.test(t);

function sectionOf(text: string): readonly Junction[] | null {
  if (SENTENCE_WORDS.test(text)) return null;
  const ends = splitAtSpacedDashes(text).map(junctionOf);
  return ends.every((e) => isName(e.name)) ? ends : null;
}


/** The roadworks phrase in the page's language, or null when the glossary does not hold it. */
function glossaryPhrase(lang: Lang, what: string): string | null {
  const g = HOME_COPY[lang].roadworks as Readonly<Record<string, string>> | null;
  return g?.[normPhrase(what)] ?? null;
}

/** The named ends of a place, each with the exit page the answer names for it (`exitSlugs`). */
function endsOf(place: NowPlace): readonly Junction[] {
  if (place.kind === "section") return sectionOf(place.text ?? "") ?? [];
  if (place.kind === "note") {
    const n = noteOf(place.text ?? "");
    return n === null ? [] : [n.junction];
  }
  return place.kind === "junction" && place.name !== null ? [junctionOf(place.name)] : [];
}

function exitHref(lang: Lang, road: string | null, place: NowPlace, i: number): string | null {
  const slug = place.exitSlugs?.[i] ?? null;
  return slug === null || road === null || !MOTORWAY_REGISTER.includes(road) ? null : `${motorwayPath(lang, road)}/${slug}`;
}

function junctionPhrase(lang: Lang, j: Junction, href: string | null): string {
  if (j.kind === null) return nameLink(j.name, href);
  return fill(lang, j.kind === "exit" ? "where.exit" : "where.interchange", { n: nameLink(j.name, href) });
}

type PlaceHtml = { readonly html: string | null; readonly omitted: boolean };

/** A section "AS A - AS B": its two ends, each linked to its exit page; omitted when an end is no name. */
function sectionPlace(lang: Lang, place: NowPlace, road: string | null): PlaceHtml {
  const ends = sectionOf(place.text ?? "");
  return ends === null ? { html: null, omitted: true } : { html: ends.map((e, i) => junctionPhrase(lang, e, exitHref(lang, road, place, i))).join(" – "), omitted: false };
}

/** A note "AS A (aus Richtung B)": the junction coming from or going to the other place; omitted when either is no name. */
function notePlace(lang: Lang, place: NowPlace, road: string | null): PlaceHtml {
  const n = noteOf(place.text ?? "");
  const other = n === null ? "" : (n.from ?? n.to ?? "");
  if (n === null || !isName(n.junction.name) || !isName(other)) return { html: null, omitted: true };
  const j = junctionPhrase(lang, n.junction, exitHref(lang, road, place, 0));
  // a note names its other place coming from it ("aus Richtung") or going to it ("in Richtung"), never neither
  return { html: fill(lang, n.from === null ? "where.goingTo" : "where.comingFrom", { j, x: nameHtml(other) }), omitted: false };
}

/** The phrase of a junction the report is at or near, by its kind. */
function junctionKey(kind: JunctionKind, at: boolean): TileKey {
  if (kind === "exit") return at ? "where.atExit" : "where.nearExit";
  return at ? "where.atInterchange" : "where.nearInterchange";
}

/** At or near a junction, with its distance in km. */
function junctionPlace(lang: Lang, place: NowPlace, road: string | null): PlaceHtml {
  if (place.name === null || place.metres === null) return { html: null, omitted: false };
  const j = junctionOf(place.name);
  const at = place.metres <= AT_JUNCTION_MAX_M;
  const km = Math.round(place.metres / 1000);
  const n = nameLink(j.name, exitHref(lang, road, place, 0));
  if (j.kind === null) return { html: at ? fill(lang, "where.atJunction", { j: n }) : fill(lang, "where.nearJunction", { j: n }, { km }), omitted: false };
  return { html: fill(lang, junctionKey(j.kind, at), { n }, { km }), omitted: false };
}

/** The place in a language other than German: only what is structured, never the publisher's German free text. */
function structuredPlace(lang: Lang, place: NowPlace, road: string | null): PlaceHtml {
  switch (place.kind) {
    case "section":
      return sectionPlace(lang, place, road);
    case "note":
      return notePlace(lang, place, road);
    case "junction":
      return junctionPlace(lang, place, road);
    case "none":
      return { html: null, omitted: false };
  }
}

/** The German place: the publisher's words, each named end linked to its exit page where there is one. */
function germanPlaceHtml(place: NowPlace, road: string | null): string {
  let words = "";
  if (place.kind === "section" || place.kind === "note") words = place.text ?? "";
  else if (place.kind === "junction" && place.name !== null && place.metres !== null) {
    words = place.metres <= AT_JUNCTION_MAX_M ? tt("de", "where.atJunction", { j: place.name }) : tt("de", "where.nearJunction", { km: Math.round(place.metres / 1000), j: place.name });
  }
  let out: string = s(words);
  let from = 0;
  endsOf(place).forEach((e, i) => {
    const href = exitHref("de", road, place, i);
    const name: string = s(e.name);
    const at = out.indexOf(name, from);
    if (at < 0) return;
    if (href === null) {
      from = at + name.length;
      return;
    }
    const a = `<a href="${s(href)}" translate="no">${name}</a>`;
    out = out.slice(0, at) + a + out.slice(at + name.length);
    from = at + a.length;
  });
  return out;
}

const KINDS = ["closure", "accident", "jam", "roadworks", "restriction", "warning"] as const;
const kindKey = (kind: string): TileKey => ((KINDS as readonly string[]).includes(kind) ? (`kind.${kind}` as TileKey) : "kind.other");

/** A report's words in German: the publisher's own, and the place with its ends linked. */
function germanWhere(item: NowReport): string {
  const place = germanPlaceHtml(item.place, item.road);
  return [item.what === null || item.what === "" ? null : s(item.what), place === "" ? null : place].filter((x): x is string => x !== null).join(" · ");
}

/** A report's words in another language: the glossary's phrase and the structured place; omitted where either is not held. */
function foreignWhere(lang: Lang, item: NowReport): { readonly where: string; readonly omitted: boolean } {
  const parts: string[] = [];
  const phrase = item.what === null ? null : glossaryPhrase(lang, item.what);
  if (phrase !== null) parts.push(s(phrase));
  const place = structuredPlace(lang, item.place, item.road);
  if (place.html !== null) parts.push(place.html);
  return { where: parts.join(" · "), omitted: (item.what !== null && phrase === null) || place.omitted };
}

function reportRow(c: RenderContext, item: NowReport): { readonly html: string; readonly omitted: boolean } {
  const lang = c.lang;
  const { where, omitted } = showsOriginal(lang) ? { where: germanWhere(item), omitted: false } : foreignWhere(lang, item);
  const since = item.since === null ? "" : `<p class="report__time">${s(tt(lang, "digest.since", { t: momentText(lang, new Date(item.since), now(c)) }))}</p>`;
  // the report's own point on the map and in the visitor's map app, as every row with a point carries them; none without one
  const map = item.location === null ? "" : mapLink(lang, item.location.lat, item.location.lon);
  const sep = where === "" || map === "" ? "" : " · ";
  const whereLine = where === "" && map === "" ? "" : `<p class="report__where">${where}${sep}${map}</p>`;
  const html =
    `<li class="report report--${s(item.kind)}">` +
    (item.road === null ? `<span class="shield shield--none" aria-hidden="true"></span>` : shield(lang, item.road)) +
    `<div><p class="report__kind">${s(tt(lang, kindKey(item.kind)))}</p>` +
    whereLine +
    `</div>${since}</li>`;
  return { html, omitted };
}

/** That a source the tile asked did not answer (`missingSources`), as its figures leave it out; "" when every one did. */
const gapHtml = (lang: Lang, part: PartBase): string => (!unanswered(part) ? "" : `<p class="tile__sub">${s(BLOCKS_COPY[lang].gap.note)}</p>`);

function reportsTile(c: RenderContext, part: NowTiles["reports"]): Rendered {
  const title = tt(c.lang, "digest.heading");
  const f = framed("reports", c, title, part);
  if (isRendered(f)) return f;
  const items = f.part.figures.items;
  const gap = gapHtml(c.lang, f.part);
  // with a source missing, none held is no "nothing reported": the tile says why instead
  if (items.length === 0) return quietTile("reports", c, title, "empty", f.seen, gapNote(c.lang, f.part));
  const rows = items.map((i) => reportRow(c, i));
  const rest = rows.slice(REPORT_ROWS);
  const more =
    rest.length === 0
      ? ""
      : `<details class="disclosure disclosure--plain"><summary class="disclosure__summary">${s(tt(c.lang, "tile.reports.more", { n: items.length }))}</summary>` +
        `<div class="disclosure__body"><ul class="reports">${rest.map((x) => x.html).join("")}</ul></div></details>`;
  const germanOnly = rows.some((x) => x.omitted) ? `<p class="tile__sub">${s(tt(c.lang, "tile.reports.germanOnly"))}</p>` : "";
  const body = `<ul class="reports">${rows.slice(0, REPORT_ROWS).map((x) => x.html).join("")}</ul>` + more + germanOnly + gap;
  return section("reports", c, { title, outcome: "ok", state: stateOf("ok", f.seen.stale), seen: f.seen, body, credits: f.credits });
}

// ---------------------------------------------------------------------------
// Places: charging, lorry parking, car parks
// ---------------------------------------------------------------------------

const PLACES = {
  charging: { title: "places.charging", unit: "tile.charging.unit", sites: "tile.charging.sites" },
  lorry: { title: "places.parking", unit: "tile.lorry.unit", sites: "tile.lorry.sites" },
  carparks: { title: "places.carparks", unit: "tile.carparks.unit", sites: "tile.carparks.sites" },
} as const satisfies Record<string, { readonly title: TileKey; readonly unit: TileKey; readonly sites: TileKey }>;

/**
 * A places tile: the lead source's figure, never a sum (two sources can count the same sites), and one row per source,
 * each with its own credit line. A tile whose every source publishes states only is not shown (null): nothing it has
 * may stand as a figure.
 */
function placesTile(c: RenderContext, id: keyof typeof PLACES, part: NowTiles["charging"]): Rendered | null {
  const k = PLACES[id];
  const title = tt(c.lang, k.title);
  const f = framed(id, c, title, part);
  if (isRendered(f)) return f;
  const counts = f.part.figures.counts;
  if (counts.length > 0 && counts.every((e) => e.statusOnly)) return null;
  if (counts.length === 0) return quietTile(id, c, title, "empty", f.seen);
  const byFamily = attributionsOf(c, counts.map((e) => e.sourceFamily));
  if (byFamily === null) return uncredited(quietTile(id, c, title, "unavailable", null));
  const count = (e: NowSourceCount): number => e.units ?? e.sites;
  const rows = counts.map((e) => ({ ...e, seen: aged(e.seen, c.heldS) })).sort((a, b) => count(b) - count(a) || a.sourceFamily.localeCompare(b.sourceFamily, "en"));
  const lead = rows[0]!;
  const stuck = rows.filter((e) => e.seen.stale).length;
  const stale = lead.seen.stale || stuck * 2 > rows.length;
  const shown = rows.filter((e, i) => i < TILE_SOURCE_ROWS || e.seen.stale);
  const hidden = rows.length - shown.length;
  const attr = (fam: string): Attribution => byFamily.find((a) => a.family === fam)!;
  const rowHtml = (e: (typeof rows)[number]): string => {
    const staleWords = e.seen.stale ? ` · ${s(tt(c.lang, "tile.stale"))}` : "";
    return (
      `<li class="srcrow${e.seen.stale ? " srcrow--stale" : ""}">` +
      `<p class="srcrow__fig"><span class="num">${s(intl(c.lang, count(e)))}</span> ${s(e.units === null ? tt(c.lang, k.sites) : tt(c.lang, k.unit))}` +
      `<span class="srcrow__age"> · ${s(ageWords(c.lang, e.seen))}${staleWords}</span></p>` +
      creditLine(c, attr(e.sourceFamily)) +
      adapterLine(c, attr(e.sourceFamily)) +
      `</li>`
    );
  };
  const more = hidden > 0 ? `<p class="tile__sub">${s(tt(c.lang, "tile.moreSources", { n: intl(c.lang, hidden) }))}</p>` : "";
  const leadWords =
    (hidden > 0 ? tt(c.lang, "tile.leadSourceSome", { n: rows.length, k: shown.length }) : tt(c.lang, "tile.leadSource", { n: rows.length })) +
    (stuck > 0 ? ` · ${tt(c.lang, "tile.sourcesStuck", { fresh: intl(c.lang, rows.length - stuck), stuck: intl(c.lang, stuck) })}` : "");
  return section(id, c, {
    title,
    outcome: "ok",
    state: stale ? "stale" : "ok",
    seen: lead.seen,
    figure: { value: intl(c.lang, count(lead)), unit: `${tt(c.lang, lead.units === null ? k.sites : k.unit)} · ${leadWords}` },
    body: "",
    credits: shown.map((e) => attr(e.sourceFamily)),
    creditHtml: pagedRows(c.lang, shown.map(rowHtml), '<ul class="srcrows">') + more,
  });
}

// ---------------------------------------------------------------------------
// Lifts
// ---------------------------------------------------------------------------

function liftsTile(c: RenderContext, part: NowTiles["lifts"]): Rendered {
  const title = tt(c.lang, "facilities.heading");
  const f = framed("lifts", c, title, part);
  if (isRendered(f)) return f;
  const b = f.part.figures;
  if (b.total === 0) return quietTile("lifts", c, title, "empty", f.seen);
  const reported = f.seen.at === null ? "" : `<p class="tile__sub">${s(tt(c.lang, "tile.lifts.asReported", { t: berlinMoment(c.lang, new Date(f.seen.at), now(c)) }))}</p>`;
  return section("lifts", c, {
    title,
    outcome: "ok",
    state: stateOf("ok", f.seen.stale),
    seen: f.seen,
    figure: { value: intl(c.lang, b.outOfService), unit: tt(c.lang, "tile.lifts.unit") },
    body: `<p class="tile__sub">${s(tt(c.lang, "tile.lifts.of", { total: intl(c.lang, b.total) }))}</p>` + reported,
    credits: f.credits,
  });
}

// ---------------------------------------------------------------------------
// Fuel
// ---------------------------------------------------------------------------

/**
 * The fuel tile's withheld state: no price, no credit. GET /v1/germany/now never answers fuel (`NOW_NEEDS`), so a part
 * named fuel renders this; the home shows it to the agents the fuel board is withheld from (`boardWithheld`, condition
 * 10 of the viafrei-api#345 ruling, 2026-12-10), and to everyone else the national tile (`fuelNationalTile`).
 */
function fuelTile(c: RenderContext): Rendered {
  return quietTile("fuel", c, tt(c.lang, "fuel.heading"), "withheld", null);
}

/** The home's fuel tile for an agent the fuel board is withheld from: the withheld state, read from nothing. */
export function fuelWithheldTile(lang: Lang): Rendered {
  return fuelTile({ lang, meta: EMPTY_CONTEXT_META, heldS: 0 });
}

/** The Gemeinde a station's town names (`FuelNationalCheapest.town`, the API's `FuelBoardTown`); its slug only when the site has its page. */
export type FuelNationalTown = { readonly ags: string; readonly name: string; readonly slug: string | null };
/**
 * One grade of GET /v1/fuel/national (Release A, owner 2026-12-10), as viafrei-api's `FuelNationalGrade` states it:
 * the median and the cheapest price with its station, how many stations the figures were taken over (`stations`), the
 * observation window. Read checked (`fuelNationalOf`): a grade off this shape is left out, never rendered.
 */
export type FuelNationalGrade = {
  readonly grade: string;
  readonly stations: number;
  readonly medianEur: string;
  readonly cheapestEur: string;
  readonly cheapest: {
    readonly brand: string | null;
    readonly name: string | null;
    readonly street: string | null;
    readonly houseNo: string | null;
    readonly postcode: string | null;
    readonly city: string | null;
    readonly town: FuelNationalTown | null;
    readonly observedAt: string;
  };
  readonly observedFrom: string;
  readonly observedTo: string;
};
/** GET /v1/fuel/national's answer, site key only: its grades, its credit lines and the MTS-K consumer note. */
export type FuelNational = {
  readonly grades: readonly FuelNationalGrade[];
  /** The window the prices are from, in seconds (`data.windowSeconds`); null: the first grade's observed span. */
  readonly windowSeconds: number | null;
  /** The credit lines in the answer's order (`meta.attribution`), each with its licence text and source from `meta.credits`. */
  readonly attribution: readonly { readonly text: string; readonly licenceUrl: string | null; readonly sourceUrl: string | null }[];
  /** Where the prices' line links (`meta.attributionUrl`). */
  readonly attributionUrl: string | null;
  readonly purpose: string | null;
  readonly generatedAt: string;
};

const FUEL_GRADES = ["e5", "e10", "diesel"] as const;
/** A string with something in it (an answer's field read unchecked may be anything). */
const isText = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
// the price and its unit never break apart (owner 2026-10-05: "1,739\u00a0€/l", as 0.11.7's board wrote it)
const euro = (lang: Lang, v: string): string => `${numberFormat(TAGS[lang], { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(Number(v))}\u00a0${HOME_COPY[lang].fuelWords?.units["EUR/l"] ?? "€/l"}`;
const EMPTY_CONTEXT_META: RenderContext["meta"] = { requestId: "", generatedAt: new Date(0).toISOString(), language: "", asOf: null, attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} };

/**
 * The home's national fuel tile from GET /v1/fuel/national (owner 2026-12-10): per grade the median and the cheapest
 * observed price with its station, the stations counted and the window; the Tankerkönig/MTS-K credit and the MTS-K
 * consumer note in the tile. A grade the API leaves out (too few stations) is not shown. No answer: the tile's honest
 * "not readable right now", never a kept or invented figure.
 */
export function fuelNationalTile(lang: Lang, n: FuelNational | null): Rendered {
  const c: RenderContext = { lang, meta: { ...EMPTY_CONTEXT_META, generatedAt: n?.generatedAt ?? new Date(0).toISOString() }, heldS: 0 };
  const title = tt(lang, "fuel.heading");
  const grades = n === null ? [] : FUEL_GRADES.flatMap((g) => n.grades.filter((x) => x.grade === g));
  if (n === null || n.attribution.length === 0) return quietTile("fuel", c, title, "unavailable", null);
  if (grades.length === 0) return quietTile("fuel", c, title, "empty", null);
  const rows = grades.map((g) => {
    // the station by its brand, else its name, and the Gemeinde its town names (`town`, the API's), else its published
    // city (web 0.12.13 prod: a non-string word trimmed, a 500 on the language home; `fuelNationalOf` checks each word)
    const where = [[g.cheapest.brand, g.cheapest.name].find(isText), [g.cheapest.town?.name, g.cheapest.city].find(isText)].filter(isText).map((x) => nameHtml(x)).join(", ");
    const name = HOME_COPY[lang].fuelWords?.grades[g.grade] ?? g.grade;
    return `<li class="fuel-nat__row"><span class="fuel-nat__grade">${s(name)}</span> <span class="fuel-nat__cheap">${s(tt(lang, "fuel.cheapest"))}: <strong>${s(euro(lang, g.cheapestEur))}</strong>${where === "" ? "" : ` (${where})`}</span> · <span class="fuel-nat__median">${s(tt(lang, "fuel.medianOf", { p: euro(lang, g.medianEur) }))}</span> · <span class="fuel-nat__sample">${s(tt(lang, "fuel.sample", { n: intl(lang, g.stations) }))}</span></li>`;
  });
  const first = grades[0]!;
  // condition 10: the tile says the window its prices come from ("1 234 with a price from the last 30 min"), the board's words
  const spanS = n.windowSeconds ?? Math.max(0, Math.round((Date.parse(first.observedTo) - Date.parse(first.observedFrom)) / 1000));
  const window = s(tt(lang, "fuel.board.landCount", { n: intl(lang, first.stations), w: duration(lang, spanS) }));
  const body = `<ul class="fuel-nat">${rows.join("")}</ul><p class="fuel-nat__window">${window}</p><p class="fuel-nat__qualifier">${s(tt(lang, "fuel.qualifier"))}</p>`;
  const link = n.attributionUrl !== null && n.attributionUrl.startsWith("https://") ? n.attributionUrl : null;
  // the board's credit (R6, today's `creditLine`): each line linked, the MTS-K note in the same element, `credit--fuel`,
  // so the tile never folds away from its source (FS5)
  const note = n.purpose === null ? "" : ` <span class="credit__note">${s(n.purpose)}</span>`;
  // each line links its source (the prices' line the answer's `attributionUrl`) and, when its licence owes one, the licence text
  const creditHtml = n.attribution
    .map((a, i) => {
      const href = i === 0 ? link : https(a.sourceUrl) ? a.sourceUrl : null;
      const licence = licenceLink(lang, a.licenceUrl) + entryLinkHtml(lang, { family: "", text: a.text });
      return String(creditFrame({ body: raw(href === null ? s(a.text) : `<a href="${s(href)}" rel="license noopener noreferrer">${s(a.text)}</a>`), after: raw(licence + (i === 0 ? note : "")), ...(i === 0 && note !== "" ? { modifier: "credit--fuel" } : {}) }));
    })
    .join("");
  const r = section("fuel", c, { title, outcome: "ok", state: "ok", seen: null, figure: { value: euro(lang, first.cheapestEur), unit: HOME_COPY[lang].fuelWords?.grades[first.grade] ?? first.grade }, body, credits: [], creditHtml, marker: CLARITY_STOP_CLASS });
  return { ...r, credits: ["tankerkoenig"] };
}

// ---------------------------------------------------------------------------
// Punctuality and the main stations
// ---------------------------------------------------------------------------

const landName = (lang: Lang, code: string): string => landNameOf(lang, code) ?? code;

/** The page of the Land of an AGS code ("05" → /de/state/nordrhein-westfalen), or null for a code outside the 16. */
const landPathOf = (lang: Lang, code: string): string | null => {
  const st = /^\d{2}/u.test(code) ? STATES[Number(code.slice(0, 2)) - 1] : undefined;
  return st === undefined ? null : statePath(lang, st.slug);
};

function delayMinutes(lang: Lang, m: number | null): string {
  if (m === null) return "—";
  return tt(lang, "tile.punctuality.minutes", { m: m < 0 ? `−${intl(lang, -m)}` : intl(lang, m) });
}

const rowWords = (lang: Lang, a: { readonly sharePct: number; readonly observed: number; readonly typicalDelayMin: number | null; readonly skipped: number }): string =>
  tt(lang, "tile.punctuality.cityRow", { pct: a.sharePct, n: intl(lang, a.observed), d: delayMinutes(lang, a.typicalDelayMin), s: intl(lang, a.skipped) });

function withheldWords(lang: Lang, a: { readonly withheld: "untimed" | "implausible" | null; readonly untimed: number; readonly observed: number; readonly typicalDelayMin: number | null }): string {
  return a.withheld === "untimed"
    ? tt(lang, "tile.punctuality.withheldUntimed", { u: intl(lang, a.untimed), n: intl(lang, a.untimed + a.observed) })
    : tt(lang, "tile.punctuality.withheldImplausible", { d: delayMinutes(lang, a.typicalDelayMin) });
}

function panel(cls: string, head: string, body: string, credits: string): string {
  return `<div class="tile__panel ${cls}">${head}${body}<footer class="tile__foot">${credits}</footer></div>`;
}

/**
 * The Länder with a share, by the owner rule: most observed trips first, then by Land code; the lead is the first. A
 * small Land with a few late trips never leads over the Länder that carry the traffic.
 */
export const rankedLands = (lands: readonly NowArea[]): readonly NowArea[] =>
  lands.filter((l) => l.withheld === null && l.observed > 0).sort((x, y) => y.observed - x.observed || (x.code < y.code ? -1 : x.code > y.code ? 1 : 0));

function punctualityTile(c: RenderContext, part: NowTiles["punctuality"]): Rendered {
  const lang = c.lang;
  const title = tt(lang, "tile.punctuality.title");
  const f = framed("punctuality", c, title, part);
  if (isRendered(f)) return f;
  const b = f.part.figures;
  const ranked = rankedLands(b.lands);
  const lead = ranked[0];
  if (lead === undefined) return quietTile("punctuality", c, title, "empty", f.seen);
  const ref = now(c);
  const state = stateOf("ok", f.seen.stale);
  const places = f.credits.filter((a) => a.domain === "places");
  const delfi = creditsHtml(c, f.credits.filter((a) => a.domain !== "places"));
  const live: string[] = [];
  if (f.seen.at !== null) live.push(tt(lang, "tile.punctuality.updated", { t: berlinClock(lang, new Date(f.seen.at), ref), age: ageWords(lang, f.seen) }));
  live.push(tt(lang, "tile.punctuality.windowShort", { m: b.windowMinutes }));
  if (b.trips !== null) live.push(tt(lang, "tile.punctuality.counted", { trips: intl(lang, b.trips), stops: intl(lang, b.stops) }));
  live.push(tt(lang, "tile.punctuality.reporting", { n: b.reporting }), tt(lang, "tile.punctuality.feed"));
  const titleId = "tile-punctuality-title";
  const liveItems = live.map((p) => `<span class="punctuality__live-item">${s(p)}</span>`).join(" · ");
  const headline = panel(
    "punctuality__headline",
    tileHead(titleId, s(title), pill(lang, "ok", state, f.seen)) + tileFigure(s(percent(lead.sharePct)), s(tt(lang, "tile.punctuality.unit", { land: landName(lang, lead.code) }))) + stateNote(lang, "ok", state),
    `<div class="tile__body"><p class="tile__sub punctuality__live">${liveItems}</p><p class="tile__sub">${s(tt(lang, "tile.punctuality.window"))}</p></div>`,
    delfi,
  );
  const cityRow = (a: NowArea): string =>
    `<li class="punctuality__city"><span class="punctuality__city-name">${nameLink(a.name ?? a.code, a.slug == null ? null : placePath(lang, a.slug))}</span> ` +
    `<span class="punctuality__city-pct num">${s(percent(a.sharePct))}</span><span class="punctuality__city-fig">${s(rowWords(lang, a))}</span></li>`;
  const citiesBody =
    b.cities.length === 0
      ? `<p class="tile__sub punctuality__cities-none">${s(tt(lang, "tile.punctuality.noCities"))}</p>`
      : `<ul class="punctuality__city-list">${b.cities.map(cityRow).join("")}</ul><p class="tile__sub punctuality__cities-rule">${s(tt(lang, "tile.punctuality.citiesRule"))}</p>`;
  let cities = "";
  if (places.length > 0) {
    const cityCredits = b.cities.length > 0 ? creditsHtml(c, places) : "";
    cities = panel("punctuality__cities", `<h4 class="tile__title">${s(tt(lang, "tile.punctuality.citiesHeading"))}</h4>`, `<div class="tile__body">${citiesBody}</div>`, delfi + cityCredits);
  }
  const top = Math.max(5, ...ranked.map((l) => l.sharePct));
  const name = (l: NowArea): string => `<span class="punctuality__land-name">${s(landName(lang, l.code))}</span>`;
  // A ranked Land's name opens its Land page (owner 2026-12-18); the withheld and silent rows keep the plain name.
  const linkedName = (l: NowArea): string => {
    const href = landPathOf(lang, l.code);
    return href === null ? name(l) : `<a class="punctuality__land-name" href="${s(href)}">${s(landName(lang, l.code))}</a>`;
  };
  const rankedHtml = ranked.map(
    (l) =>
      `<li class="punctuality__land">${linkedName(l)}<span class="punctuality__land-pct num">${s(percent(l.sharePct))}</span>` +
      `<meter class="punctuality__bar" min="0" max="${String(top)}" value="${String(l.sharePct)}">${s(percent(l.sharePct))}</meter>` +
      `<span class="punctuality__land-fig">${s(rowWords(lang, l))}</span></li>`,
  );
  const withheld = b.lands.filter((l) => l.withheld !== null).map((l) => `<li class="punctuality__land punctuality__land--withheld">${name(l)}<span class="punctuality__land-none">${s(withheldWords(lang, l))}</span></li>`);
  const silentLands = b.lands.filter((l) => l.withheld === null && l.observed === 0);
  const silent =
    silentLands.length === 0
      ? ""
      : `<li class="punctuality__land punctuality__land--none"><span class="punctuality__land-none">${s(tt(lang, "tile.punctuality.noData", { m: b.windowMinutes }))}: ${silentLands.map(name).join(", ")}</span></li>`;
  const landRows = [...rankedHtml, ...withheld, ...(silent === "" ? [] : [silent])];
  const lands = panel(
    "punctuality__lands-panel",
    `<h4 class="tile__title">${s(tt(lang, "tile.punctuality.landsSummary"))}</h4>`,
    `<div class="tile__body"><p class="tile__sub">${s(tt(lang, "tile.punctuality.landsRanked"))}</p>${pagedRows(lang, landRows, '<ol class="punctuality__lands">')}` +
      `<p class="tile__sub punctuality__lands-note">${s(tt(lang, "tile.punctuality.landsNote"))}</p></div>`,
    delfi,
  );
  const html = `<section class="tile is-${state}" id="tile-punctuality" aria-labelledby="${titleId}"><div class="tile__panels">${headline}${cities}${lands}</div></section>`;
  return { html, credits: f.credits.map((a) => a.family), sourceUrls: sourceUrlsOf(f.credits), state, outcome: "ok" };
}

function stationTile(c: RenderContext, part: NowTiles["station"]): Rendered {
  const lang = c.lang;
  const title = tt(lang, "station.heading");
  const f = framed("station", c, title, part);
  if (isRendered(f)) return f;
  const b = f.part.figures;
  if (b.stations.length > 0 && b.stations.every((x) => x.stopsKnown === 0)) return quietTile("station", c, title, "unavailable", null);
  if (b.stations.every((x) => x.observed === 0 && x.untimed === 0)) {
    return section("station", c, { title, outcome: "empty", state: "empty", seen: f.seen, body: `<p class="tile__sub station__none">${s(tt(lang, "station.none"))}</p>`, credits: f.credits });
  }
  const row = (x: NowMainStation): string => {
    const name = `<span class="station__name">${nameLink(x.name, x.slug == null ? null : stationPath(lang, x.slug))}</span>`;
    if (x.withheld !== null) return `<li class="station station--none">${name} <span class="station__fig">${s(withheldWords(lang, x))}</span></li>`;
    if (x.stopsKnown === 0) return `<li class="station station--none station--unknown">${name} <span class="station__fig">${s(tt(lang, "station.notInTimetable"))}</span></li>`;
    if (x.observed === 0) return `<li class="station station--none">${name} <span class="station__fig">${s(tt(lang, "tile.punctuality.noData", { m: b.windowMinutes }))}</span></li>`;
    return `<li class="station">${name} <span class="station__pct num">${s(percent(x.sharePct))}</span><span class="station__fig">${s(rowWords(lang, x))}</span></li>`;
  };
  const body = `<ul class="station__list">${b.stations.map(row).join("")}</ul><p class="tile__sub station__rule">${s(tt(lang, "station.rule"))}</p>`;
  return section("station", c, { title, outcome: "ok", state: stateOf("ok", f.seen.stale), seen: f.seen, body, credits: f.credits });
}

// ---------------------------------------------------------------------------
// Jams in the ten largest cities
// ---------------------------------------------------------------------------

const cityName = (lang: Lang, key: string): string => (HOME_COPY[lang].cityNames as Readonly<Record<string, string>>)[key] ?? (HOME_COPY.en.cityNames as Readonly<Record<string, string>>)[key] ?? key;
/** The city's page: its German name's slug (the ten cities are each the only place of their name). */
const cityPath = (lang: Lang, key: string): string => placePath(lang, slugify((HOME_COPY.de.cityNames as Readonly<Record<string, string>>)[key as CityKey] ?? key));


function cityJamRow(c: RenderContext, j: NowJam): { readonly html: string; readonly omitted: boolean } | null {
  const lang = c.lang;
  // A police line whose licence attaches a condition (the Baden-Württemberg RVWD messages) stands on the German page only.
  if (!showsOriginal(lang) && j.origin === "police" && notesOf(c, j.sourceFamily).some((n) => RVWD.test(n))) return null;
  const parts: string[] = [s(tt(lang, "kind.jam"))];
  if (j.queueKm !== null) parts.push(s(tt(lang, "jams.km", { km: numberFormat(TAGS[lang], { maximumFractionDigits: 1 }).format(j.queueKm) })));
  if (j.delaySeconds !== null && j.delaySeconds >= 60) parts.push(s(tt(lang, "jams.delay", { m: Math.round(j.delaySeconds / 60) })));
  parts.push(fill(lang, "jams.near", { city: nameLink(cityName(lang, j.city), cityPath(lang, j.city)) }));
  let where = "";
  let omitted = false;
  if (showsOriginal(lang)) where = s(j.where);
  else {
    const way = wayOf(j.origin === "police" ? j.direction : autobahnHeading(j.where.split(" · ")[1] ?? null));
    const heading = way?.to ?? "";
    if (way?.both === true) where = s(BLOCKS_COPY[lang].entries.dir.both);
    else if (heading !== "") where = fill(lang, "jams.towards", { x: nameHtml(heading) });
    omitted = j.origin === "police";
  }
  const road = j.roads[0] ?? null;
  const since = j.since === null ? "" : `<p class="report__time">${s(tt(lang, "jams.since", { t: berlinClock(lang, new Date(j.since), now(c)) }))}</p>`;
  const whereHtml = where === "" ? "" : `<p class="report__where">${where}</p>`;
  const html =
    `<li class="report report--jam">` +
    (road === null ? `<span class="shield shield--none" aria-hidden="true"></span>` : shield(lang, road)) +
    `<div><p class="report__kind">${parts.join(" · ")}</p>${whereHtml}</div>${since}</li>`;
  return { html, omitted };
}

function jamsTile(c: RenderContext, part: NowTiles["jams"]): Rendered {
  const lang = c.lang;
  const title = tt(lang, "jams.heading");
  const f = framed("jams", c, title, part);
  if (isRendered(f)) return f;
  const b = f.part.figures;
  if (!b.current) return quietTile("jams", c, title, "unavailable", null, { body: `<p class="tile__sub jams__not-current">${s(tt(lang, "jams.notCurrent"))}</p>` });
  const rule = `<p class="tile__sub jams__rule">${s(tt(lang, "jams.rule", { km: b.radiusKm }))}</p>`;
  const total = b.cities.reduce((n, x) => n + x.count, 0);
  const gap = gapHtml(lang, f.part);
  if (total === 0) return section("jams", c, { title, outcome: "empty", state: "empty", seen: f.seen, body: (gap === "" ? `<p class="tile__sub jams__none">${s(tt(lang, "jams.none"))}</p>` : "") + rule, credits: f.credits, ...gapNote(lang, f.part) });
  const order = b.cities.map((x, i) => ({ ...x, i })).sort((x, y) => y.count - x.count || x.i - y.i);
  const cities =
    `<h4 class="tile__title jams__heading">${s(tt(lang, "jams.perCity"))}</h4>` +
    pagedRows(
      lang,
      order      .map((x) => `<li class="jams__city${x.count === 0 ? " jams__city--none" : ""}"><span class="jams__city-name" translate="no"><a href="${s(cityPath(lang, x.key))}">${s(cityName(lang, x.key))}</a></span> <span class="jams__city-n num">${s(intl(lang, x.count))}</span></li>`),
      '<ul class="jams__cities">',
    );
  const rows: { readonly html: string; readonly omitted: boolean }[] = [];
  for (const j of b.longest) {
    if (rows.length >= CITY_JAM_ROWS) break;
    const r = cityJamRow(c, j);
    if (r !== null) rows.push(r);
  }
  let longest = "";
  if (rows.length > 0) {
    const germanOnly = rows.some((x) => x.omitted) ? `<p class="tile__sub">${s(tt(lang, "tile.reports.germanOnly"))}</p>` : "";
    longest = `<h4 class="tile__title jams__heading">${s(tt(lang, "jams.longest"))}</h4><ul class="reports">${rows.map((x) => x.html).join("")}</ul>` + germanOnly;
  }
  return section("jams", c, { title, outcome: "ok", state: stateOf("ok", f.seen.stale), seen: f.seen, body: cities + longest + gap + rule, credits: f.credits });
}

// ---------------------------------------------------------------------------
// Transit, and the home's set
// ---------------------------------------------------------------------------

/** The transit slot: "arriving" is the one state the API names; it states that, never a number. */
function transitTile(c: RenderContext, part: NowTiles["transit"]): Rendered | null {
  if (part?.state !== "arriving") return null;
  return section("transit", c, { title: tt(c.lang, "transit.heading"), outcome: "empty", state: "empty", seen: null, body: `<p class="tile__sub">${s(tt(c.lang, "transit.arriving"))}</p>`, credits: [], note: "" });
}

/** The home's tiles in the order the page embeds them (the main app's MOMENT and EXTRA tiles). */
export const HOME_TILES = ["punctuality", "lifts", "reports", "jams", "lorry", "charging", "station", "fuel", "carparks"] as const;
type HomeTileId = (typeof HOME_TILES)[number];
/** What the home asks GET /v1/germany/now for: the tiles no released operation answers (`national.ts`). */
export const HOME_NEEDS = ["reports", "fuel", "punctuality", "jams", "station"] as const satisfies readonly (keyof NowTiles)[];
/**
 * The transit slot's part: the site's own. The digest's transit slot has one state, "arriving" (a feed being
 * connected), and states that without a figure or a source, so the site needs nothing from the API for it.
 */
export const TRANSIT_ARRIVING: NonNullable<NowTiles["transit"]> = { outcome: "empty", cadenceSeconds: 3600, seen: { at: null, ageS: null, staleAfterS: 3600, stale: true }, sources: [], missingSources: [], state: "arriving" };

/** One home tile from the answer; null where the tile is not shown at all (a places tile of status-only sources). */
export function renderTile(id: HomeTileId | "transit", tiles: NowTiles, c: RenderContext): Rendered | null {
  switch (id) {
    case "reports":
      return reportsTile(c, tiles.reports);
    case "charging":
    case "lorry":
    case "carparks":
      return placesTile(c, id, tiles[id]);
    case "lifts":
      return liftsTile(c, tiles.lifts);
    case "fuel":
      return fuelTile(c);
    case "punctuality":
      return punctualityTile(c, tiles.punctuality);
    case "jams":
      return jamsTile(c, tiles.jams);
    case "station":
      return stationTile(c, tiles.station);
    case "transit":
      return transitTile(c, tiles.transit);
  }
}

// ---------------------------------------------------------------------------
// The today strip's facts
// ---------------------------------------------------------------------------

/** The today strip's facts, in the order the home shows them. */
type HomeFactId = "roads" | "punctuality" | "charging" | "lorry";

type FactPart = NowFacts[HomeFactId];
/** What a fact shows: unavailable without figures or without a credit line it can print, else the part's outcome. */
function factOutcome(c: RenderContext, part: FactPart): { readonly shown: Outcome; readonly credits: ReturnType<typeof attributionsOf> | null } {
  const outcome: Outcome = part === undefined || (part.outcome === "ok" && part.figures === undefined) ? "unavailable" : part.outcome;
  const credits = part === undefined || outcome === "unavailable" ? null : attributionsOf(c, part.sources);
  return { shown: credits === null && outcome === "ok" ? "unavailable" : outcome, credits };
}

type FactFigures = NonNullable<NonNullable<FactPart>["figures"]>;
/** The fact's figure ("—" without one, a percentage for punctuality) and its sentence. */
function factWords(c: RenderContext, id: HomeFactId, f: FactFigures | undefined): { readonly figure: string; readonly sentence: string } {
  if (id !== "punctuality") return { figure: f === undefined ? "—" : intl(c.lang, f.figure), sentence: tt(c.lang, `fact.${id}`) };
  return { figure: f === undefined ? "—" : `${String(f.figure)} %`, sentence: tt(c.lang, "fact.punctuality", { land: f?.ags == null ? "—" : landName(c.lang, f.ags) }) };
}

/**
 * One fact: one number in one sentence, its pill, and the credit lines of the sources behind that one number (for a
 * places fact the lead source's only, never a sum). A fact that shows nothing has the dash, its state's word and its
 * sentence (why: unavailable, too slow, or not released), and no credit.
 */
export function renderFact(id: HomeFactId, facts: NowFacts, c: RenderContext): Rendered {
  const part = facts[id];
  const { shown, credits } = factOutcome(c, part);
  const seen = part === undefined ? null : aged(part.seen, c.heldS);
  const state = stateOf(shown, seen?.stale ?? false);
  const { figure, sentence } = factWords(c, id, shown === "ok" ? part?.figures : undefined);
  const own = shown === "ok" || shown === "empty" ? creditsHtml(c, credits ?? []) : "";
  const lines = own === "" ? "" : own + looseNotes(c);
  const outcomeAttr = shown === "ok" ? "" : ` data-outcome="${shown}"`;
  const html =
    `<section class="tile tile--fact is-${state}" id="fact-${id}"${outcomeAttr}>` +
    `<p class="fact__line"><span class="tile__num num">${s(figure)}</span> <span class="fact__text">${s(sentence)}</span></p>` +
    pill(c.lang, shown, state, state === "error" ? null : seen) +
    (shown === "ok" || shown === "empty" ? "" : stateNote(c.lang, shown, state)) +
    (lines === "" ? "" : `<footer class="tile__foot">${lines}</footer>`) +
    `</section>`;
  const shownCredits = lines === "" ? [] : (credits ?? []);
  // an answered fact naming a source with no credit line in the answer shows nothing: a page that judges credits leaves it out
  const noLine = part !== undefined && part.outcome === "ok" && part.figures !== undefined && credits === null;
  return { html, credits: shownCredits.map((a) => a.family), sourceUrls: sourceUrlsOf(shownCredits), state, outcome: shown, ...(noLine ? { uncredited: true as const } : {}) };
}
