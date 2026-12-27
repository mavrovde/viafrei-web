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
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")}${and}${items.at(-1) ?? ""}`;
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
  const type = (j.kind === undefined || j.kind === null ? undefined : KIND_TYPE[j.kind]) ?? typed?.type ?? "AS";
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
  const title = firstTitle([...w.titles.map((t) => fill(t, { s })), ...(same ? [] : w.titles.map((t) => fill(t, { s: stop.trim() }))), stop.trim()]);
  const alone = fill(w.alone, { stop: stop.trim() });
  const subject = same ? alone : fill(w.near, { stop: stop.trim(), station: label(station.trim(), town) });
  const forms = [`${subject}${colon(lang)}${w.offer}.`, `${subject}${colon(lang)}${w.offerShort}.`];
  return { title, description: pickDescription(same ? forms : [...forms, `${alone}${colon(lang)}${w.offer}.`, `${alone}${colon(lang)}${w.offerShort}.`]) };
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
  charging: "Ladestation|Ladesäule|Ladepunkt",
};

/** Whether `name` already carries the kind's noun for a reader of `lang`: the page language's own noun, and on a German page also the data's German nouns. */
export function carriesStationNoun(lang: Lang, kind: EnergyHeadKind, name: string): boolean {
  if (showsOriginal(lang) && DATA_NOUNS[kind].test(name)) return true;
  const w = BLOCKS_COPY[lang].heads[kind];
  const nouns = [w.named.replace("{name}", ""), w.noun].map((x) => x.trim().toLocaleLowerCase(lang));
  const text = name.toLocaleLowerCase(lang);
  return nouns.some((n) => n !== "" && text.includes(n));
}

/** The own name worth saying: not the operator's, not merely the street line. */
function ownNameOf(own: string | null, who: string | null, street: string | null): string | null {
  const o = (own ?? "").trim();
  if (o === "" || norm(o) === norm(who ?? "") || (street !== null && norm(o) === norm(street))) return null;
  return o;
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
  const bare = whole.replace(new RegExp(`[\\s-]*\\b(?:${noun})$`, "iu"), "").replace(new RegExp(`^(?:${noun})\\b[\\s-]*`, "iu"), "").trim();
  return bare === "" ? null : bare;
}

/** The subject with the kind's noun, unless its name says it; the noun alone for a row naming no one. */
function namedAs(lang: Lang, kind: EnergyHeadKind, name: string | null, template: string, noun: string): string {
  if (name === null) return noun;
  return carriesStationNoun(lang, kind, name) ? name : fill(template, { name });
}

/** Whether the town's name is in the operator's ("Stadtwerke Bochum", Bochum): the title leaves the town out. */
const holdsTown = (who: string | null, town: string | null): boolean => who !== null && held(town) && norm(who).includes(norm(town));

/** The static facts of a charging site the head states: the most any point gives (whole kW, as the page prints it, null when none or 0) and the plugs' labels in the fixed order. */
export type ChargingFacts = { readonly kw: string | null; readonly fast: boolean; readonly plugs: readonly string[]; /** Whether the site lists any point (its page then shows the points' table). */ readonly points: boolean };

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
  if (spots.length === 0) return bare;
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
  const title = firstTitle(energyTitles((n, spot) => say(n, spot !== null && spot === own, w.named, w.noun), who, spots, subject.town, w, "spot"));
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
  const place = (pc: boolean, town: boolean): string | null => [pc ? subject.postcode : null, town ? subject.town : null].filter(held).join(" ") || null;
  const form = (o: { readonly more: boolean; readonly pc: boolean; readonly town: boolean; readonly op: boolean; readonly own: boolean }): string =>
    `${commas(say(o.op ? who : null, o.own, w.descNamed, w.descNoun), o.own ? own : null, street, place(o.pc, o.town))}${colon(lang)}${fact}${o.more && more !== null ? ` ${more}` : ""}`;
  const description = pickDescription([
    form({ more: true, pc: true, town: true, op: true, own: true }),
    form({ more: false, pc: true, town: true, op: true, own: true }),
    form({ more: false, pc: false, town: true, op: true, own: true }),
    form({ more: false, pc: false, town: false, op: true, own: true }),
    form({ more: false, pc: false, town: false, op: false, own: true }),
    form({ more: false, pc: false, town: false, op: false, own: false }),
    form({ more: true, pc: false, town: true, op: false, own: false }),
  ]);
  return { title, description };
}

/**
 * A fuel station's head (spec "fuel station"): "ARAL Tankstelle Walldorf, Heidelberger Straße 2" and "ARAL
 * Tankstelle, Heidelberger Straße 2, 69190 Walldorf: Adresse, zuletzt gemeldete Spritpreise mit Uhrzeit und die
 * Umgebung. Rund um die Uhr geöffnet." Never a price value; no motorway junction promised (the page names the nearest
 * at any distance). `aroundTheClock`: only when the record says so, never open or closed now.
 */
export function fuelHead(lang: Lang, subject: EnergySubject, aroundTheClock: boolean): HeadPair {
  const w = BLOCKS_COPY[lang].heads.fuel;
  const who = nameFor(lang, "fuel", subject.who);
  const named = (n: string | null): string => namedAs(lang, "fuel", n, w.named, w.noun);
  const title = firstTitle(energyTitles((n) => named(n), who, [subject.street].filter(held), subject.town, w, "street"));
  const place = (pc: boolean): string | null => [pc ? subject.postcode : null, subject.town].filter(held).join(" ") || null;
  const form = (offer: string, clock: boolean, pc: boolean, addr: "all" | "street" | "none"): string =>
    `${commas(named(who), addr === "none" ? null : subject.street, addr === "all" ? place(pc) : null)}${colon(lang)}${offer}${clock && aroundTheClock ? ` ${w.aroundClock}` : ""}`;
  const description = pickDescription([
    form(w.offer, true, true, "all"),
    form(w.offerShort, true, true, "all"),
    form(w.offerShort, false, true, "all"),
    form(w.offerShort, false, false, "all"),
    form(w.offerShort, false, false, "street"),
    form(w.offerShort, false, false, "none"),
    form(w.offer, false, false, "none"),
  ]);
  return { title, description };
}
