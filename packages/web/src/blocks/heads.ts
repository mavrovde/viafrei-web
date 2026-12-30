/**
 * THE search heads of the object pages (owner 2026-12-22: "the search engine must have stable description"; titles
 * stable too, owner 09:58): a title and a meta description per page group, built from master data only, so the same
 * page gives the same head on every read, whatever is reported now and whether any read beside the page's own record
 * answered (no town from the whereabouts, no motorway ends from the junction list, no map word from the map). The specification
 * is `seo-heads-spec-2026-12-22` (exit, place, motorway, road, charging, station, stop, Land, fuel station, fuel board).
 *
 * The rules, for every group:
 *   - a title is at most `HEAD_TITLE_MAX` characters: its first form with the brand, else the first form without it that
 *     fits, the group's lowest-value part dropped first (`firstTitle`);
 *   - a description is `HEAD_DESCRIPTION_MIN`–`HEAD_DESCRIPTION_MAX` characters of whole sentences: the first form within
 *     the bounds (`pickDescription`), never cut, never "…";
 *   - nothing dynamic: no status, free or occupied point, price, delay, current closure, time or changing count. A
 *     charger's power and plugs are static facts (owner 2026-12-22 09:35): the most any point gives, whatever its state,
 *     and the union of the plugs in the fixed order `CONNECTORS`, so neither the points' order nor their states change it.
 * The words are `BLOCKS_COPY[lang].heads` (de and en as the specification writes them, the other 20 languages the same
 * content in bracket, dash and colon forms that need no case ending on a name).
 */
import { showsOriginal } from "../i18n/original.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { typedJunction } from "./junction-name.js";
import { MOTORWAY_ENDS } from "./motorway-ends.js";

export const HEAD_TITLE_MAX = 60;
export const HEAD_DESCRIPTION_MIN = 70;
export const HEAD_DESCRIPTION_MAX = 155;
const HEAD_BRAND = " – ViaFrei";

export type HeadPair = { readonly title: string; readonly description: string };

const held = (s: string | null | undefined): s is string => typeof s === "string" && s.trim() !== "";
const norm = (s: string): string => s.toLocaleLowerCase("de").replace(/[^\p{L}\p{N}]+/gu, "");

/** The shortest of some forms (the first of equal length). */
function shortest(forms: readonly string[]): string {
  return forms.reduce((a, b) => (b.length < a.length ? b : a), forms[0] ?? "");
}

/** The title: the first form with the brand, else the first form within `HEAD_TITLE_MAX`, else the shortest. */
export function firstTitle(forms: readonly string[]): string {
  const all = forms.length === 0 ? [] : [`${forms[0] ?? ""}${HEAD_BRAND}`, ...forms];
  return all.find((t) => t.length <= HEAD_TITLE_MAX) ?? shortest(all);
}

/** Whether a description is within the bounds and ends a whole sentence. */
function headDescriptionFits(d: string): boolean {
  return d.length >= HEAD_DESCRIPTION_MIN && d.length <= HEAD_DESCRIPTION_MAX && /[.!?]$/u.test(d) && !/(?:…|\.\.\.)$/u.test(d);
}

/** The description: the first form within the bounds, else the first one under the maximum, else the shortest. */
function pickDescription(forms: readonly string[]): string {
  return forms.find(headDescriptionFits) ?? forms.find((d) => d.length <= HEAD_DESCRIPTION_MAX) ?? shortest(forms);
}

/** The length a search result fills (#1310 B2): a place's and a motorway's description reaches it wherever one of its forms does. */
export const HEAD_DESCRIPTION_FULL = 120;

/** The description of a group with parts to add: the first form that fills the result, else the longest within the bounds, else as `pickDescription`. */
export function fullDescription(forms: readonly string[]): string {
  const fit = forms.filter(headDescriptionFits);
  return fit.find((d) => d.length >= HEAD_DESCRIPTION_FULL) ?? [...fit].sort((a, b) => b.length - a.length)[0] ?? pickDescription(forms);
}

/** The colon after a description's subject: French sets a no-break space before it, as the site's French copy does (#753). */
const colon = (lang: Lang): string => (lang === "fr" ? "\u00a0: " : ": ");

/** Items joined as a list: "a, b und c" (`and` the language's last joint; ", " where the language lists with commas). */
function joinList(items: readonly string[], and: string): string {
  return [items.slice(0, -1).join(", "), ...items.slice(-1)].filter((x) => x !== "").join(and);
}

/** Parts joined with commas, the empty ones left out. */
const commas = (...parts: readonly (string | null)[]): string => parts.filter(held).join(", ");

// --- motorway junctions -------------------------------------------------------------------------------------------

/** A junction as the register gives it: its bare or typed name and its kind (junction, interchange, triangle). */
type HeadJunction = { readonly id?: string; readonly name: string; readonly kind?: string | null; readonly order?: number | null };

const KIND_TYPE: Readonly<Record<string, "AS" | "AK" | "AD">> = { junction: "AS", exit: "AS", interchange: "AK", triangle: "AD" };
/**
 * A name that already says its type ("Kirchheimer Dreieck", "Wiesbadener Kreuz", "Autobahnkreuz Köln-Süd"): no type word
 * is added. The type word must end a word: "Bad Kreuznach", "Kreuztal" and "Kreuzfeld" are town names, not types.
 */
const SAYS_TYPE = /(?:kreuz|dreieck|kreisel)(?![\p{L}])/iu;

/**
 * A junction in the page's words: the type from its kind (not from the name's prefix), "AS"/"AK"/"AD" never shown.
 * `asExit`: an exit is named with the exit word (the page's own exit); a neighbour's exit is its bare name. Null for a
 * nameless junction.
 */
export function junctionWords(lang: Lang, j: HeadJunction, asExit: boolean): string | null {
  const typed = typedJunction(j.name);
  const bare = (typed?.name ?? j.name).trim();
  if (bare === "") return null;
  const type = KIND_TYPE[j.kind ?? ""] ?? typed?.type ?? "AS";
  if (SAYS_TYPE.test(bare)) return bare;
  const w = BLOCKS_COPY[lang].heads.exit;
  if (type === "AS") return asExit ? fill(w.exit, { name: bare }) : bare;
  return fill(type === "AK" ? w.interchange : w.triangle, { name: bare });
}

/** An exit's neighbours in the register's order ("zwischen A und B", at an end "neben A"); null when one is nameless or none is held. */
function neighboursOf(lang: Lang, exit: HeadJunction, junctions: readonly HeadJunction[] | null): string | null {
  if (junctions === null || exit.id === undefined) return null;
  const ordered = [...junctions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const at = ordered.findIndex((j) => j.id === exit.id);
  if (at < 0) return null;
  const prev = ordered[at - 1];
  const next = ordered[at + 1];
  const w = BLOCKS_COPY[lang].heads.exit;
  const a = prev === undefined ? undefined : junctionWords(lang, prev, false);
  const b = next === undefined ? undefined : junctionWords(lang, next, false);
  if (a === null || b === null) return null;
  if (a !== undefined && b !== undefined) return fill(w.between, { a, b });
  const one = a ?? b;
  return one === undefined ? null : fill(w.beside, { a: one });
}

/** An exit page's head: "A4 Ausfahrt Bad Hersfeld: Sperrung, Stau, Baustelle aktuell". `land`: the exit's Land in the page's language. */
export function exitHead(lang: Lang, road: string, exit: HeadJunction, junctions: readonly HeadJunction[] | null, land: string | null): HeadPair {
  const w = BLOCKS_COPY[lang].heads.exit;
  const s = `${road} ${junctionWords(lang, exit, true) ?? exit.name}`;
  // a name too long for every form: the exit alone, then without its type word
  const title = firstTitle([...w.titles.map((t) => fill(t, { s })), s, `${road} ${(typedJunction(exit.name)?.name ?? exit.name).trim()}`]);
  const nb = neighboursOf(lang, exit, junctions);
  const subject = (withLand: boolean, withNb: boolean): string => `${s}${withLand && held(land) ? ` (${land.trim()})` : ""}${withNb && nb !== null ? `, ${nb}` : ""}`;
  const form = (withLand: boolean, more: boolean, withNb: boolean): string => fill(w.description, { s: subject(withLand, withNb), more: more ? w.more : "" });
  const description = pickDescription([form(true, true, true), form(false, true, true), form(true, false, true), form(false, false, true), form(false, false, false), form(true, true, false), form(false, true, false)]);
  return { title, description };
}

/**
 * A motorway page's head: "A7 Stau aktuell: Sperrung, Baustellen" and "A7: Stau, Vollsperrungen und Baustellen je
 * Richtung, dazu Rastplätze, Laden und Parken an der Strecke, soweit erfasst." From the road's name and the fixed table
 * of its ends (`MOTORWAY_ENDS`) alone (review of #297, owner's rule of stable heads): no read of the junction list or
 * the map, which can fail while the page still answers. The ends stand in the title where it keeps the brand within
 * the limit, else in the description's bracket ("A7 (Ellund – Füssen): …"); a road not in the table has none. The
 * services are said "where recorded", as a road without a course (the A34) has none placed. Two long ends leave room for
 * the rest areas alone (`moreShort`); a short text also says that the reports carry their time and source (`note`).
 */
export function motorwayHead(lang: Lang, road: string): HeadPair {
  const w = BLOCKS_COPY[lang].heads.autobahn;
  const ends = MOTORWAY_ENDS[road];
  const span = ends === undefined ? null : `${ends[0]} – ${ends[1]}`;
  const branded = span === null ? null : `${fill(w.title, { road: `${road} (${span})` })}${HEAD_BRAND}`;
  const inTitle = branded !== null && branded.length <= HEAD_TITLE_MAX;
  const title = inTitle ? branded : firstTitle([fill(w.title, { road })]);
  const named = fill(w.named, { road });
  const s = span === null || inTitle ? named : `${named} (${span})`;
  return { title, description: fullDescription([w.more, w.moreShort, ""].flatMap((more) => [fill(w.description, { s, more }), `${fill(w.description, { s, more })}${w.note}`])) };
}

/** The proper names a motorway's or an exit's head holds: the road's two ends, and the exit as its register writes it and without its type mark. */
export const motorwayNames = (road: string, exit: string | null): readonly string[] => [...(MOTORWAY_ENDS[road] ?? []), ...(exit === null ? [] : [exit, typedJunction(exit)?.name ?? exit])];

// --- place, road ----------------------------------------------------------------------------------------------------

/** A place page's description: "Gemeldete Straßensperrungen, Baustellen und Stau in und um Köln, dazu …". */
export function placeDescription(lang: Lang, place: string): string {
  const w = BLOCKS_COPY[lang].heads.place;
  return fullDescription([w.more, ""].flatMap((more) => [fill(w.description, { place, more }), `${fill(w.description, { place, more })}${w.note}`]));
}

/** A road page's class word from its letter: B, L and S are the only ones the page accepts. */
function roadClass(lang: Lang, road: string): string {
  const w = BLOCKS_COPY[lang].heads.road;
  const k = road.trim().charAt(0);
  return k === "L" ? w.L : k === "S" ? w.S : w.B;
}

/**
 * A road page's head. The title names the road and its Land, stable (owner 2026-12-22 09:58: the main place was worked
 * out from current situations): "L 380 Baden-Württemberg: Sperrung, Baustelle aktuell"; a Bundesstraße, or a Land not
 * held, the road alone; a long Land's name gives way to its ISO code. The description promises no map and no detour.
 */
export function roadHead(lang: Lang, road: string, land: string | null, iso: string | null): HeadPair {
  const c = BLOCKS_COPY[lang].road;
  const federal = road.trim().startsWith("B");
  const named = !federal && held(land) ? [fill(c.title, { road, place: land.trim() }), ...(held(iso) ? [fill(c.title, { road, place: `(${iso.trim()})` })] : [])] : [];
  const title = firstTitle([...named, fill(c.titleNoPlace, { road })]);
  const w = BLOCKS_COPY[lang].heads.road;
  const cls = roadClass(lang, road);
  const form = (withLand: boolean): string => fill(w.description, { s: withLand && !federal && held(land) ? `${road} (${land.trim()})` : road, cls });
  return { title, description: pickDescription([form(true), form(false)]) };
}

// --- stations and stops ---------------------------------------------------------------------------------------------

/** A railway station's name that already says it is one. */
const SAYS_STATION = /hbf\b|bahnhof|\bbf\b/iu;

/** A station page's head: "Mannheim Hbf: Abfahrten, Gleise, Adresse", "Bahnhof Plattling, Bahnhofplatz 1, 94447 Plattling: …". `label`: today's `stationLabel` (the town added when the name lacks it). */
export function stationHead(lang: Lang, name: string, label: string, address: { readonly street: string | null; readonly zip: string | null; readonly city: string | null }): HeadPair {
  const w = BLOCKS_COPY[lang].heads.station;
  const named = (n: string): string => (SAYS_STATION.test(n) ? n : fill(w.named, { name: n }));
  const titles = w.titles.map((t) => fill(t, { s: named(label) }));
  // a name too long for every form: the station alone, then without the added station word
  const title = firstTitle([...(held(address.street) ? titles : titles.slice(1)), named(label), label]);
  // the bare name where the address gives the town, else the label
  const subject = named(held(address.city) ? name : label);
  const place = [address.zip, address.city].filter(held).join(" ");
  const full = commas(address.street, place);
  const at = (addr: string, lifts: boolean): string => `${subject}${addr === "" ? "" : `, ${addr}`}${colon(lang)}${lifts ? w.offerLifts : w.offer}.`;
  return { title, description: pickDescription([at(full, true), at(full, false), at(held(address.city) ? address.city.trim() : "", false), at("", false)]) };
}

/** A stop page's head: "Breslauer Platz (Köln Hbf): Abfahrten, Linien, Störungen". `town`: the station's town (the description names the station with it when its name lacks it). */
export function stopHead(lang: Lang, stop: string, station: string, town: string | null, label: (name: string, city: string | null) => string): HeadPair {
  const w = BLOCKS_COPY[lang].heads.stop;
  const same = stop.trim() === station.trim();
  const s = same ? stop.trim() : `${stop.trim()} (${station.trim()})`;
  // a name too long for any form keeps the stop's own name, without its station
  const title = firstTitle([...w.titles.map((t) => fill(t, { s })), ...w.titles.map((t) => fill(t, { s: stop.trim() })), stop.trim()]);
  const alone = fill(w.alone, { stop: stop.trim() });
  const subject = same ? alone : fill(w.near, { stop: stop.trim(), station: label(station.trim(), town) });
  return { title, description: pickDescription([subject, alone].flatMap((s) => [`${s}${colon(lang)}${w.offer}.`, `${s}${colon(lang)}${w.offerShort}.`])) };
}

// --- Länder ---------------------------------------------------------------------------------------------------------

/**
 * Each Land's capital and its next largest towns, as the page prints them (German names in every language); Berlin
 * and Hamburg none, Bremen its other town. Checked against the Land page's own capitals and largest towns
 * (`test/seo-descriptions-2026-12-22.test.ts`).
 */
export const STATE_CITIES: Readonly<Record<string, readonly string[]>> = {
  "01": ["Kiel", "Lübeck", "Flensburg"],
  "02": [],
  "03": ["Hannover", "Braunschweig"],
  "04": ["Bremerhaven"],
  "05": ["Düsseldorf", "Köln", "Dortmund"],
  "06": ["Wiesbaden", "Frankfurt am Main", "Kassel"],
  "07": ["Mainz", "Ludwigshafen am Rhein"],
  "08": ["Stuttgart", "Mannheim", "Karlsruhe"],
  "09": ["München", "Nürnberg", "Augsburg"],
  "10": ["Saarbrücken"],
  "11": [],
  "12": ["Potsdam", "Cottbus"],
  "13": ["Schwerin", "Rostock", "Neubrandenburg"],
  "14": ["Dresden", "Leipzig", "Chemnitz"],
  "15": ["Magdeburg", "Halle (Saale)"],
  "16": ["Erfurt", "Jena"],
};

/** A Land page's head: "Verkehr Bayern aktuell: Stau, Sperrungen, Autobahnen". `code`: the Land's two-digit key. */
export function stateHead(lang: Lang, code: string, land: string): HeadPair {
  const w = BLOCKS_COPY[lang].heads.state;
  const title = firstTitle(w.titles.map((t) => fill(t, { land })));
  const cities = STATE_CITIES[code] ?? [];
  // the spec's drop order: the third town, the second, the capital
  const forms = [3, 2, 1, 0].filter((k) => k <= cities.length).map((k) => fill(w.description, { land, cities: k === 0 ? "" : fill(w.cities, { list: joinList(cities.slice(0, k), w.and) }) }));
  return { title, description: pickDescription(forms) };
}

// --- charging sites and fuel stations -------------------------------------------------------------------------------

type EnergyHeadKind = "charging" | "fuel";

/** A station noun in a name, in the data's German (counted on a German page only). */
const DATA_NOUNS: Readonly<Record<EnergyHeadKind, RegExp>> = {
  fuel: /tank[\s-]?(?:stelle|station|center|centre|punkt|stop)|autohof/iu,
  charging: /lade[\s-]?(?:station|park|säule|saeule|punkt|hub)|charging[\s-]?(?:station|park|hub|point)/iu,
};
/** The data's German station nouns a non-German page replaces by its own ("ARAL Tankstelle" → "ARAL fuel station"). */
const GERMAN_NOUN: Readonly<Record<EnergyHeadKind, string>> = {
  fuel: "Tankstelle|Tankstation",
  charging: "Schnellladestation|Ladestation|Ladesäule|Ladepunkt|Ladepark",
};

/** A kind's noun, alone and around a name. */
type Noun = { readonly named: string; readonly noun: string };
/** What people call a charging site, by its lasting facts: a fast one, and a large fast one. */
const CHARGING_SIZES = ["plain", "fast", "park"] as const;
type ChargingSize = (typeof CHARGING_SIZES)[number];
const sizeOf = (facts: ChargingFacts): ChargingSize => (!facts.fast ? "plain" : facts.large === true ? "park" : "fast");
function chargingNoun(lang: Lang, size: ChargingSize): Noun {
  const w = BLOCKS_COPY[lang].heads.charging;
  if (size === "park") return { named: w.parkNamed, noun: w.parkNoun };
  return size === "fast" ? { named: w.fastNamed, noun: w.fastNoun } : { named: w.named, noun: w.noun };
}

/** Whether `name` already carries the kind's noun for a reader of `lang`: the page language's own noun, and on a German page also the data's German nouns. */
export function carriesStationNoun(lang: Lang, kind: EnergyHeadKind, name: string): boolean {
  if (showsOriginal(lang) && DATA_NOUNS[kind].test(name)) return true;
  const c = BLOCKS_COPY[lang].heads;
  const nouns: readonly Noun[] = kind === "fuel" ? [c.fuel] : [c.charging, ...CHARGING_SIZES.map((size) => chargingNoun(lang, size))];
  const text = name.toLocaleLowerCase(lang);
  return nouns.flatMap((w) => [w.named.replace("{name}", "").trim(), w.noun]).some((n) => text.includes(n.toLocaleLowerCase(lang)));
}

/** The own name worth saying: not the operator's, not merely the street line. */
function ownNameOf(own: string | null, who: string | null, street: string | null): string | null {
  if (!held(own)) return null;
  return [who ?? "", street].some((x) => x !== null && norm(own) === norm(x)) ? null : own.trim();
}

/**
 * A name as the page's language says it: a German noun at its start or end goes on a non-German page, with its hyphen
 * ("Raiffeisen-Tankstelle" → "Raiffeisen"), so the language's noun stands once; a noun inside the name ("Freie
 * Tankstelle Süd") is part of it and stays.
 */
function nameFor(lang: Lang, kind: EnergyHeadKind, name: string | null): string | null {
  if (!held(name)) return null;
  const whole = name.replace(/\s+/gu, " ").trim();
  if (showsOriginal(lang)) return whole;
  const noun = GERMAN_NOUN[kind];
  const bare = whole.replace(new RegExp(`[\\s-]*\\b(?:${noun})$`, "iu"), "").replace(new RegExp(`^(?:${noun})\\b[\\s-]*`, "iu"), "");
  return bare === "" ? null : bare;
}

/** The subject with the kind's noun, unless its name says it; the noun alone for a row naming no one. */
function namedAs(lang: Lang, kind: EnergyHeadKind, name: string | null, template: string, noun: string): string {
  if (name === null) return noun;
  return carriesStationNoun(lang, kind, name) ? name : fill(template, { name });
}

/** Whether the town's name is in the operator's ("Stadtwerke Bochum", Bochum): the title leaves the town out. */
const holdsTown = (who: string | null, town: string | null): boolean => who !== null && held(town) && norm(who).includes(norm(town));

/** Whether a site's own name says the town as a word of it. */
const wordsOf = (x: string): string => ` ${x.toLowerCase().split(/[^\p{L}\p{N}]+/u).join(" ")} `;
const namesTown = (own: string, town: string | null): boolean => held(town) && wordsOf(own).includes(wordsOf(town).replace(/ +/gu, " "));

/** The static facts of a charging site the head states: the most any point gives (whole kW, as the page prints it, null when none or 0) and the plugs' labels in the fixed order. */
export type ChargingFacts = { readonly kw: string | null; readonly fast: boolean; /** Whether it has the points of a charging park. */ readonly large?: boolean; readonly plugs: readonly string[]; /** Whether the site lists any point (its page then shows the points' table). */ readonly points: boolean };

/** The subject of a charging or fuel head, as the page shows it (the address's own town first). */
export type EnergySubject = {
  /** The operator (charging) or the station's name (fuel); null when the row names neither. */
  readonly who: string | null;
  /** The site's own name, when it says something the operator does not (charging only). */
  readonly own: string | null;
  readonly street: string | null;
  readonly postcode: string | null;
  readonly town: string | null;
};

/** The title's forms: the operator, the town, the own name or street; the brand, then the town, then the operator go. */
function energyTitles(named: (who: string | null, spot: string | null) => string, who: string | null, spots: readonly string[], town: string | null, w: { readonly titleTown: string; readonly title: string }, spotKey: "spot" | "street"): string[] {
  const t = holdsTown(who, town) ? null : town;
  const bare = [commas(named(who, null), t), named(who, null), commas(named(null, null), t), named(null, null)];
  // a spot too long for any form (an own name of 45 characters and no street) gives way to the town, never cut
  return [
    ...spots.flatMap((spot) => [
      ...(t === null ? [] : [fill(w.titleTown, { named: named(who, spot), town: t, [spotKey]: spot })]),
      fill(w.title, { named: named(who, spot), [spotKey]: spot }),
      fill(w.title, { named: named(null, spot), [spotKey]: spot }),
    ]),
    ...bare,
  ];
}

/** A page's heading: the object with the noun people type, large, then where it is, smaller. `name`: the part of `object` that is a proper name. */
export type EnergyHeading = { readonly object: string; readonly name: string | null; readonly where: string | null };
/** How many characters of the heading's two sizes a line of a phone (375 px) holds. */
const HEADING_LINE = { object: 27, where: 38 } as const;
/** The room of its two lines, a character of the one size counted by the line of the other: 1.7 lines of 27 x 38, the rest is lost at line ends. */
const HEADING_ROOM = 1_744;
const headingFits = (h: EnergyHeading): boolean => h.object.length * HEADING_LINE.where + (h.where?.length ?? 0) * HEADING_LINE.object <= HEADING_ROOM;

/**
 * The heading of a charging site's and of a fuel station's page: who runs it with the noun, the town, the site's own name
 * or street, as far as two lines of a phone hold them; a name too long to stand beside the noun follows it, then the
 * street goes, then the name.
 */
function energyHeading(lang: Lang, kind: EnergyHeadKind, subject: EnergySubject, w: Noun): EnergyHeading {
  const who = nameFor(lang, kind, subject.who);
  const own = ownNameOf(subject.own, subject.who, subject.street);
  const spots = [own, subject.street].filter(held);
  const town = holdsTown(who, subject.town) ? null : subject.town;
  const where = (parts: readonly (string | null)[]): string | null => parts.filter(held).map((x) => x.trim()).join(", ") || null;
  // an own name that names the town ("Supercharger Hürth") is not told the town again
  const beside = (spot: string | null): string | null => (spot !== null && spot === own && namesTown(own, town) ? null : town);
  const whole = (spot: string | null): EnergyHeading => ({ object: namedAs(lang, kind, who, w.named, w.noun), name: who, where: where([beside(spot), spot]) });
  const noun = (...parts: readonly (string | null)[]): EnergyHeading => ({ object: w.noun, name: null, where: where(parts) });
  const forms = [
    // an own name with the noun in it ("Ladepark Rathaus") is the object itself
    ...(own !== null && carriesStationNoun(lang, kind, own) ? [where([who, beside(own)]), where([beside(own)])].map((at) => ({ object: own, name: own, where: at })) : []),
    ...spots.map(whole),
    ...spots.map((spot) => noun(who, beside(spot), spot)),
    whole(null),
    noun(who, town),
    ...spots.map((spot) => noun(subject.town, spot)),
  ];
  return forms.find(headingFits) ?? noun(subject.town);
}
/** The names of a site its heading had no room for: the page says each before the address. */
export const leftOut = (h: EnergyHeading, names: readonly (string | null)[]): readonly string[] =>
  names.filter(held).filter((n) => ![h.object, h.where].some((said) => said?.includes(n.trim())));
/** A charging site's heading. */
export const chargingHeading = (lang: Lang, subject: EnergySubject, facts: ChargingFacts): EnergyHeading => energyHeading(lang, "charging", subject, chargingNoun(lang, sizeOf(facts)));
/** A fuel station's heading. */
export const fuelHeading = (lang: Lang, subject: EnergySubject): EnergyHeading => energyHeading(lang, "fuel", subject, BLOCKS_COPY[lang].heads.fuel);

/**
 * A charging site's head (spec "charging"): "AVU Ladestation Hattingen, Bahnhofstraße 12" and "AVU Ladestation,
 * Bahnhofstraße 12, 45525 Hattingen: Laden mit bis zu 22 kW, Stecker Typ 2. Mit Adresse, Betreiber und den Daten der
 * Ladepunkte." Dropped in turn: the last sentence, the postcode, the town, the operator; power and plugs last.
 */
export function chargingHead(lang: Lang, subject: EnergySubject, facts: ChargingFacts): HeadPair {
  const w = BLOCKS_COPY[lang].heads.charging;
  const who = nameFor(lang, "charging", subject.who);
  const own = ownNameOf(subject.own, subject.who, subject.street);
  // an own name that carries the street ("[LIS-K] Ludwigstr. 6") is not followed by the street again
  const street = own !== null && subject.street !== null && norm(own).includes(norm(subject.street)) ? null : subject.street;
  const spots = [own, street].filter(held);
  // an own name carrying the noun ("Ladestation Rathaus") says it where it is printed: the operator is not given it
  // again there; a form that leaves the own name out keeps the noun
  const ownSays = own !== null && carriesStationNoun(lang, "charging", own);
  const say = (n: string | null, printsOwn: boolean, template: string, noun: string): string => (ownSays && printsOwn && n !== null ? n : namedAs(lang, "charging", n, template, noun));
  const titles = (x: Noun): readonly string[] => energyTitles((n, spot) => say(n, spot === own, x.named, x.noun), who, spots, subject.town, w, "spot");
  // the noun the facts give, where the whole title holds it; else the plain one, before the street or the town goes
  const title = firstTitle([...titles(chargingNoun(lang, sizeOf(facts))).slice(0, 1), ...titles(w)]);
  const many = facts.plugs.length > 1;
  const plugs = joinList(facts.plugs, w.and);
  const charge = facts.fast ? w.fast : w.slow;
  const fact =
    facts.kw !== null && plugs !== ""
      ? fill(many ? w.powerPlugsMany : w.powerPlugs, { charge, kw: facts.kw, plugs })
      : facts.kw !== null
        ? fill(w.power, { charge, kw: facts.kw })
        : plugs !== ""
          ? fill(many ? w.plugsMany : w.plugs, { plugs })
          : w.none;
  // promise only what the page shows: the address when the record holds a street, the points' data when it lists any
  const more = !facts.points ? null : held(subject.street) ? (who === null ? w.moreNoOperator : w.more) : who === null ? w.moreNoAddressNoOperator : w.moreNoAddress;
  const wholePlace = [subject.postcode, subject.town].filter(held).join(" ");
  const form = (operator: string | null, name: string | null, place: string | null, last: string | null): string => `${commas(say(operator, name !== null, w.descNamed, w.descNoun), name, street, place)}${colon(lang)}${fact}${last === null ? "" : ` ${last}`}`;
  const description = pickDescription([
    form(who, own, wholePlace, more),
    form(who, own, wholePlace, null),
    form(who, own, subject.town, null),
    form(who, own, null, null),
    form(null, own, null, null),
    form(null, null, null, null),
    form(null, null, subject.town, more),
  ]);
  return { title, description };
}

/**
 * A fuel station's head (spec "fuel station"): "ARAL Tankstelle Walldorf, Heidelberger Straße 2" and "ARAL
 * Tankstelle, Heidelberger Straße 2, 69190 Walldorf: Adresse, zuletzt bekannte Spritpreise mit Uhrzeit und die
 * Umgebung." Never a price value, and no opening hours: those belong to the page alone, beside their source; no motorway junction promised (the page names the nearest
 * at any distance). `notReported`: the sentence of a station its source reports no longer, in place of the prices and hours it has none of.
 */
export function fuelHead(lang: Lang, subject: EnergySubject, notReported: string | null = null): HeadPair {
  const w = BLOCKS_COPY[lang].heads.fuel;
  const who = nameFor(lang, "fuel", subject.who);
  const named = (n: string | null): string => namedAs(lang, "fuel", n, w.named, w.noun);
  const title = firstTitle(energyTitles((n) => named(n), who, [subject.street].filter(held), subject.town, w, "street"));
  const wholePlace = [subject.postcode, subject.town].filter(held).join(" ");
  const form = (offer: string, street: string | null, place: string | null): string => `${commas(named(who), street, place)}${colon(lang)}${offer}`;
  if (notReported !== null) return { title, description: pickDescription([form(notReported, subject.street, wholePlace), form(notReported, subject.street, subject.town), form(notReported, subject.street, null), form(notReported, null, null)]) };
  const description = pickDescription([
    form(w.offer, subject.street, wholePlace),
    form(w.offerShort, subject.street, wholePlace),
    form(w.offerShort, subject.street, subject.town),
    form(w.offerShort, subject.street, null),
    form(w.offerShort, null, null),
    form(w.offer, null, null),
  ]);
  return { title, description };
}
