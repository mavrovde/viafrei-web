/**
 * An official warning in the reader's language, on every page that lists one: on the German page the DWD's own headline;
 * on the English page the DWD's own English text, where the answer carries it as issued (`english`, `unaltered`); on any
 * other page, and where there is no English text, what the warning is of, in the page's words. The words are ours: the
 * line beside them is the register's for a summary (`site/summary-credit.ts`).
 */
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY } from "./copy.js";

type Obj = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
type Hazard = keyof (typeof BLOCKS_COPY)["de"]["hazards"];

/** What the DWD's German event names speak of, the first that fits: "GEWITTER mit STURMBÖEN" is a thunderstorm, "GLATTEIS" is ice. */
const EVENT_WORDS: readonly (readonly [RegExp, Hazard])[] = [
  [/GEWITTER/iu, "thunderstorm"],
  [/GL[AÄ]TT/iu, "ice"],
  [/TAUWETTER|HOCHWASSER|[ÜU]BERFLUTUNG|STURMFLUT/iu, "flood"],
  [/SCHNEE/iu, "snow"],
  [/REGEN/iu, "rain"],
  [/STURM|WIND|B[ÖO]EN|ORKAN/iu, "wind"],
  [/NEBEL/iu, "fog"],
  [/HITZE/iu, "heat"],
  [/FROST/iu, "frost"],
  [/\bUV\b/iu, "uv"],
];

/** What a warning is of, in the page's words: by the answer's `hazard`, else by the DWD's event name; null when neither says. */
export function hazardWord(lang: Lang, hazard: unknown, event: unknown = null): string | null {
  const words = BLOCKS_COPY[lang].hazards;
  if (typeof hazard === "string" && Object.hasOwn(words, hazard)) return words[hazard as Hazard];
  const name = str(event);
  const of = name === null ? undefined : EVENT_WORDS.find(([re]) => re.test(name));
  return of === undefined ? null : words[of[1]];
}

/** The DWD's own English text of a warning, as it issued it; null when the answer has none, or not provably its own. */
export function englishOf(w: Obj): { readonly headline: string; readonly description: string | null; readonly row: Obj } | null {
  const e = isObj(w["english"]) && w["english"]["unaltered"] === true ? w["english"] : null;
  const headline = e === null ? null : str(e["headline"]);
  return e === null || headline === null ? null : { headline, description: str(e["description"]), row: e };
}
