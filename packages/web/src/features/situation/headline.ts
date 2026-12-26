/** What a situation is: its kind in the page's words, and the headline beside it. */
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { pageWords } from "../../i18n/original.js";
import type { Lang } from "../../site/pages.js";
import type { Situation } from "./situation.js";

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
