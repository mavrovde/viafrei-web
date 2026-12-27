/** The board's words in the page's language: prices, grades, units, names, addresses and the ends of a window. */
import { landNameOf } from "@viafrei/design";
import { HOME_COPY } from "../../home/copy.js";
import { TAGS, berlinDayOf } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { berlinClock, berlinMoment } from "../../shared/moments.js";
import type { Lang } from "../../site/pages.js";
import { BOARD_GRADES, FUEL_UNIT_DE, type Grade } from "./rules.js";
import type { BoardLand } from "./types.js";

/** "2,139": the published digits kept, only the decimal mark the page's language writes (no rounding, no Number). */
export function priceText(lang: Lang, price: string): string {
  const mark = numberFormat(TAGS[lang]).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
  return price.replace(".", () => mark);
}

export const gradeOf = (lang: Lang, code: Grade): string => HOME_COPY[lang].fuelWords?.grades[code] ?? BOARD_GRADES.find((g) => g.code === code)?.label ?? code;
export const unitOf = (lang: Lang, unit: string): string => {
  const words = HOME_COPY[lang].fuelWords;
  return words === null ? (FUEL_UNIT_DE[unit] ?? unit) : (words.units[unit] ?? unit);
};

/** A Land as the page's language names it: the answer's German or English name, else the site's own. */
export function landName(lang: Lang, l: BoardLand): string {
  const answered: Partial<Record<Lang, string>> = { de: l.name, en: l.nameEn };
  return answered[lang] ?? landNameOf(lang, l.ags) ?? l.nameEn;
}

/** "Hauptstr. 12, 80331 Musterstadt": the parts the station's master data has. */
export function addressText(a: { readonly street: string | null; readonly houseNo: string | null; readonly postcode: string | null; readonly city: string | null }): string {
  const present = (x: string | null): x is string => x !== null && x.trim() !== "";
  const line1 = [a.street, a.houseNo].filter(present).map((x) => x.trim()).join(" ");
  const line2 = [a.postcode, a.city].filter(present).map((x) => x.trim()).join(" ");
  return [line1, line2].filter((x) => x !== "").join(", ");
}

/** "ARAL Musterstation": brand and name, the brand left out when the name already starts with it. */
export function stationText(brand: string | null, name: string | null): string {
  const n = (name ?? "").trim();
  const b = (brand ?? "").trim();
  if (b === "") return n;
  if (n === "" || n.toLowerCase().startsWith(b.toLowerCase())) return n === "" ? b : n;
  return `${b} ${n}`;
}

/** A window's two ends: clock times on one Berlin day, else each with its date. */
export function windowEnds(lang: Lang, from: Date, to: Date, now: Date): { readonly from: string; readonly to: string } {
  if (berlinDayOf(from) !== berlinDayOf(to)) return { from: berlinMoment(lang, from, now), to: berlinMoment(lang, to, now) };
  return { from: berlinClock(lang, from, from), to: berlinClock(lang, to, to) };
}
