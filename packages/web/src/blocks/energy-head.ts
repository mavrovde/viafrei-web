/**
 * The search head of one charging site's and one fuel station's page: its title and its description, BUILT TO FIT
 * (SEO audit 2026-12-22). Until 0.19.1 the description was one sentence over the bound for most real subjects, so the
 * shell's `fitDescription` cut it at a word with "…" (18 of 20 charging and 20 of 20 fuel samples); a fuel station
 * named "ARAL Tankstelle" read "Tankstelle ARAL Tankstelle"; and two sites of one operator in one town shared one title.
 *
 * The rules:
 *   - the description is a complete sentence of `ENERGY_DESCRIPTION_MIN`–`ENERGY_DESCRIPTION_MAX` characters: the
 *     first of its forms that fits, the lowest-value part dropped first — the long offer for the short one, then the
 *     postcode, then the town, then the operator; never cut mid-word, never "…" (`energyDescriptionFits`);
 *   - the kind's noun ("Tankstelle", "Ladestation", …) is not said twice: a name that already carries the page
 *     language's station noun (`carriesStationNoun`; on a German page also the data's German nouns) stands alone, and
 *     every title carries that noun or such a name;
 *   - the distinguishing fact is the site's OWN NAME (the operator's master-data name the page's site block shows in
 *     bold, "[LIS-K] Ludwigstr. 6", "Parkhaus Ludwigstraße"; a fuel station's name, its heading), else its street and
 *     house number: master data, never a live value (#1310 B2), so a title does not change between two reads;
 *   - the title is at most `TITLE_FIT` characters without the brand: the operator, the own name or street, the town;
 *     the town, then the operator go when long.
 * No live value and no price is ever part of either (#1310 B2; data-steward #1065 PF1 for fuel). The owner's rule of
 * 2026-12-22 09:35 allows static site facts in a charging head; an own name that states one ("… AC 22kW") is said once.
 */
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";

export const ENERGY_DESCRIPTION_MAX = 155;
export const ENERGY_DESCRIPTION_MIN = 70;
/** The result page's title width, the brand not counted (the shell drops " – ViaFrei" first: `fitTitle`). */
export const ENERGY_TITLE_MAX = 60;

/** A station noun in a name, in the data's German and in the page's own language (the `…Named` key's noun). */
const DATA_NOUNS: Readonly<Record<EnergyHeadKind, RegExp>> = {
  // one optional separator ("Tank-Stelle", "Lade station"): no run of optional spaces that can backtrack
  fuel: /tank[\s-]?(?:stelle|station|center|centre|punkt|stop)|autohof/iu,
  charging: /lade[\s-]?(?:station|park|säule|saeule|punkt|hub)|charging[\s-]?(?:station|park|hub|point)/iu,
};

export type EnergyHeadKind = "charging" | "fuel";

/** The subject of a head: who runs it, its own name, its street line, its postcode and its town, each as the page shows it. */
export type EnergySubject = {
  /** The operator (charging) or the station's name (fuel); null when the row names neither (a bare register row): its own name, street or town stands in. */
  readonly who: string | null;
  /** The site's own name, when it says something the operator does not (charging only). */
  readonly own: string | null;
  /** Street and house number. */
  readonly street: string | null;
  readonly postcode: string | null;
  /** The town the page names (the Gemeinde, else the address's city). */
  readonly town: string | null;
};

const norm = (s: string): string => s.toLocaleLowerCase("de").replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Whether `name` already carries the kind's noun for a reader of `lang`: the page language's own noun (the `…Named`
 * key's), and on a German page also the data's German nouns. "ARAL Tankstelle" carries it in German, not in Russian,
 * whose title keeps its "АЗС" (review of #297).
 */
export function carriesStationNoun(lang: Lang, kind: EnergyHeadKind, name: string): boolean {
  if (lang === "de" && DATA_NOUNS[kind].test(name)) return true;
  const e = BLOCKS_COPY[lang].energy;
  // the noun as the description says it ("Stația de încărcare {name}") and as the title says it ("{name}: stație de încărcare")
  const nouns = [kind === "fuel" ? e.fuelNamed : e.chargingNamed, kind === "fuel" ? e.fuelTitleNoTown : e.chargingTitleNoTown].map((x) =>
    x.replace("{name}", "").replace(/^\s*:\s*/u, "").trim().toLocaleLowerCase(lang),
  );
  const text = name.toLocaleLowerCase(lang);
  return nouns.some((n) => n !== "" && text.includes(n));
}

/** The own name worth saying: not the operator's, not merely the street line. */
export function ownNameOf(own: string | null, who: string | null, street: string | null): string | null {
  const o = (own ?? "").trim();
  if (o === "" || norm(o) === norm(who ?? "") || (street !== null && norm(o) === norm(street))) return null;
  return o;
}

/** The subject with its noun, unless its name already says it. */
function named(lang: Lang, kind: EnergyHeadKind, name: string): string {
  const e = BLOCKS_COPY[lang].energy;
  if (carriesStationNoun(lang, kind, name)) return name;
  return fill(kind === "fuel" ? e.fuelNamed : e.chargingNamed, { name });
}

/** A form's sentence: "<subject>, <address>: <offer>", or "<subject>: <offer>" with no address. */
function sentence(template: string, name: string, address: readonly (string | null)[]): string {
  const a = address.filter((x): x is string => x !== null && x.trim() !== "").join(", ");
  if (a !== "") return fill(template, { name, address: a });
  // no address: the template's ", {address}" goes with it
  return fill(template.replace(", {address}", "").replace("{address}", ""), { name });
}

/** A subject with a name: a row that names no one is named by its own name, else its street, else its town ("Köln: Ladestation"). */
function standIn(s: EnergySubject): EnergySubject & { readonly who: string } {
  if (s.who !== null) return { ...s, who: s.who };
  if (s.own !== null && s.own.trim() !== "") return { ...s, who: s.own, own: null, street: s.street !== null && norm(s.own).includes(norm(s.street)) ? null : s.street };
  if (s.street !== null) return { ...s, who: s.street, street: null };
  return { ...s, who: s.town ?? "", town: null };
}

/** The shortest of a head's forms (the first of equal length). */
function shortest(forms: readonly string[]): string {
  return forms.reduce((a, b) => (b.length < a.length ? b : a), forms[0] ?? "");
}

/** Whether a description is within the bounds and a whole sentence. */
export function energyDescriptionFits(d: string): boolean {
  return d.length >= ENERGY_DESCRIPTION_MIN && d.length <= ENERGY_DESCRIPTION_MAX && !/(?:…|\.\.\.)$/u.test(d);
}

/** The description: the first form that fits, the lowest-value part dropped first; the shortest form when none does. */
export function energyDescription(lang: Lang, kind: EnergyHeadKind, subject: EnergySubject): string {
  const s = standIn(subject);
  const e = BLOCKS_COPY[lang].energy;
  const long = kind === "fuel" ? e.fuelDescription : e.chargingDescription;
  const short = kind === "fuel" ? e.fuelDescriptionShort : e.chargingDescriptionShort;
  const own = kind === "charging" ? ownNameOf(s.own, s.who, s.street) : null;
  // an own name that carries the street ("[LIS-K] Ludwigstr. 6") is not followed by the street again
  const street = own !== null && s.street !== null && norm(own).includes(norm(s.street)) ? null : s.street;
  const who = named(lang, kind, s.who);
  // an own name that carries the noun ("Ladestation Rathaus") leaves the operator without it, so it is said once
  const whoOwn = own !== null && carriesStationNoun(lang, kind, own) ? s.who : who;
  const place = [s.postcode, s.town].filter((x) => x !== null && x.trim() !== "").join(" ") || null;
  // the own name stands for the operator in the last forms (the site's own name is its distinguishing fact)
  const bare = own === null ? null : named(lang, kind, own);
  const forms = [
    sentence(long, whoOwn, [own, street, place]),
    sentence(short, whoOwn, [own, street, place]),
    sentence(short, whoOwn, [own, street, s.town]),
    sentence(short, whoOwn, [own, street]),
    ...(bare === null ? [] : [sentence(short, bare, [street, s.town]), sentence(short, bare, [street])]),
    sentence(short, who, [s.street ?? s.town]),
    sentence(short, who, []),
  ];
  return forms.find(energyDescriptionFits) ?? shortest(forms);
}

/** The title without the brand: the first form within `ENERGY_TITLE_MAX`; the shortest when none is. */
export function energyTitle(lang: Lang, kind: EnergyHeadKind, subject: EnergySubject): string {
  const s = standIn(subject);
  const e = BLOCKS_COPY[lang].energy;
  const withTown = kind === "fuel" ? e.fuelTitle : e.chargingTitle;
  const noTown = kind === "fuel" ? e.fuelTitleNoTown : e.chargingTitleNoTown;
  const own = kind === "charging" ? ownNameOf(s.own, s.who, s.street) : null;
  const spot = own ?? s.street;
  // the street of a site whose own name does not fit: two sites of one operator still part (review of #297)
  const street = own !== null && s.street !== null && !norm(own).includes(norm(s.street)) ? s.street : null;
  const list = (...parts: readonly (string | null)[]): string => parts.filter((x): x is string => x !== null && x.trim() !== "").join(", ");
  // a name that carries the noun is not followed by it again ("ARAL Tankstelle, Heidelberger Str. 2, Walldorf"); decided
  // per form from the text it prints, so a form that drops that name keeps the noun ("Frankfurter Landstraße 120: Tankstelle")
  const form = (name: string, town: string | null): string => {
    if (carriesStationNoun(lang, kind, name)) return list(name, town);
    if (town === null) return fill(noTown, { name });
    return fill(withTown, { name, town });
  };
  const forms = [
    form(list(s.who, spot), s.town),
    form(list(s.who, spot), null),
    ...(street === null ? [] : [form(list(s.who, street), s.town), form(list(s.who, street), null)]),
    ...(spot === null ? [] : [form(spot, s.town), form(spot, null)]),
    ...(street === null ? [] : [form(street, s.town), form(street, null)]),
    form(s.who, s.town),
    form(s.who, null),
  ];
  return forms.find((t) => t.length <= ENERGY_TITLE_MAX) ?? shortest(forms);
}
