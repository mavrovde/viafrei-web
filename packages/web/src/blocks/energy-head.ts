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
 *   - the kind's noun ("Tankstelle", "Ladestation", …) is not said twice: a name that already carries a station noun
 *     (`carriesStationNoun`) stands alone;
 *   - the distinguishing fact is the site's OWN NAME (the operator's master-data name the page's site block shows in
 *     bold, "[LIS-K] Ludwigstr. 6", "Parkhaus Ludwigstraße"; a fuel station's name, its heading), else its street and
 *     house number: master data, never a live value (#1310 B2), so a title does not change between two reads;
 *   - the title is at most `TITLE_FIT` characters without the brand: the operator, the own name or street, the town;
 *     the town, then the operator go when long.
 * No count, power, plug, status or price is ever part of either (#1310 B2; data-steward #1065 PF1 for fuel).
 */
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";

export const ENERGY_DESCRIPTION_MAX = 155;
export const ENERGY_DESCRIPTION_MIN = 70;
/** The result page's title width, the brand not counted (the shell drops " – ViaFrei" first: `fitTitle`). */
export const ENERGY_TITLE_MAX = 60;

/** A station noun in a name, in the data's German and in the page's own language (the `…Named` key's noun). */
const DATA_NOUNS: Readonly<Record<EnergyHeadKind, RegExp>> = {
  fuel: /tank\s*-?\s*(?:stelle|station|center|centre|punkt|stop)|autohof|\bstation\b|\bservice\b/iu,
  charging: /lade\s*-?\s*(?:station|park|säule|saeule|punkt|hub)|charging|\bstation\b/iu,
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

/** Whether `name` already carries the kind's noun, in the data's German or the page's language. */
export function carriesStationNoun(lang: Lang, kind: EnergyHeadKind, name: string): boolean {
  if (DATA_NOUNS[kind].test(name)) return true;
  const noun = BLOCKS_COPY[lang].energy[kind === "fuel" ? "fuelNamed" : "chargingNamed"].replace("{name}", "").trim();
  return noun !== "" && name.toLocaleLowerCase(lang).includes(noun.toLocaleLowerCase(lang));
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
  return carriesStationNoun(lang, kind, name) ? name : fill(kind === "fuel" ? e.fuelNamed : e.chargingNamed, { name });
}

/** A form's sentence: "<subject>, <address>: <offer>", or "<subject>: <offer>" with no address. */
function sentence(template: string, name: string, address: readonly (string | null)[]): string {
  const a = address.filter((x): x is string => x !== null && x.trim() !== "").join(", ");
  const out = fill(template, { name, address: a === "" ? "\u0000" : a });
  return out.replace(/,\s\u0000/u, "").replace("\u0000", "");
}

/** A subject with a name: a row that names no one is named by its own name, else its street, else its town ("Köln: Ladestation"). */
function standIn(s: EnergySubject): EnergySubject & { readonly who: string } {
  if (s.who !== null) return { ...s, who: s.who };
  if (s.own !== null && s.own.trim() !== "") return { ...s, who: s.own, own: null };
  if (s.street !== null) return { ...s, who: s.street, street: null };
  return { ...s, who: s.town ?? "", town: null };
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
  const place = [s.postcode, s.town].filter((x) => x !== null && x.trim() !== "").join(" ") || null;
  // the own name stands for the operator in the last forms (the site's own name is its distinguishing fact)
  const bare = own === null ? null : named(lang, kind, own);
  const forms = [
    sentence(long, who, [own, street, place]),
    sentence(short, who, [own, street, place]),
    sentence(short, who, [own, street, s.town]),
    sentence(short, who, [own, street]),
    ...(bare === null ? [] : [sentence(short, bare, [street, s.town]), sentence(short, bare, [street])]),
    sentence(short, who, [s.street ?? s.town]),
    sentence(short, who, []),
  ];
  return forms.find(energyDescriptionFits) ?? forms.reduce((a, b) => (b.length < a.length ? b : a));
}

/** The title without the brand: the first form within `ENERGY_TITLE_MAX`; the shortest when none is. */
export function energyTitle(lang: Lang, kind: EnergyHeadKind, subject: EnergySubject): string {
  const s = standIn(subject);
  const e = BLOCKS_COPY[lang].energy;
  const withTown = kind === "fuel" ? e.fuelTitle : e.chargingTitle;
  const noTown = kind === "fuel" ? e.fuelTitleNoTown : e.chargingTitleNoTown;
  const own = kind === "charging" ? ownNameOf(s.own, s.who, s.street) : null;
  const spot = own ?? s.street;
  const plain = carriesStationNoun(lang, kind, s.who) || (own !== null && carriesStationNoun(lang, kind, own));
  const list = (...parts: readonly (string | null)[]): string => parts.filter((x): x is string => x !== null && x.trim() !== "").join(", ");
  // a name that carries the noun is not followed by it again: "ARAL Tankstelle, Heidelberger Str. 2, Walldorf"
  const form = (name: string, town: string | null): string =>
    plain ? list(name, town) : town === null ? fill(noTown, { name }) : fill(withTown, { name, town });
  const forms = [
    form(list(s.who, spot), s.town),
    form(list(s.who, spot), null),
    ...(spot === null ? [] : [form(spot, s.town), form(spot, null)]),
    form(s.who, s.town),
    form(s.who, null),
  ];
  return forms.find((t) => t.length <= ENERGY_TITLE_MAX) ?? forms.reduce((a, b) => (b.length < a.length ? b : a));
}
