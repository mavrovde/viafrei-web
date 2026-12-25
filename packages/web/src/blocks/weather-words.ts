/**
 * An official warning in the reader's language, on every page that lists one: on the German page the DWD's own headline;
 * on the English page the DWD's own English text, where the answer carries it as issued (`english`, `unaltered`); on any
 * other page, and where there is no English text, what the warning is of, in the page's words, the DWD's German text
 * behind the fold, said to be German. The words are ours: the
 * line beside them is the register's for a summary (`site/summary-credit.ts`).
 */
import type { Lang } from "../site/pages.js";
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "./copy.js";
import { showsOriginal } from "../i18n/original.js";

type Obj = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
type Hazard = keyof (typeof BLOCKS_COPY)["de"]["hazards"];

/** What the DWD's event names, German or English, speak of, the first that fits: "GEWITTER mit STURMBÖEN" is a thunderstorm, "GLATTEIS" is ice. */
const EVENT_WORDS: readonly (readonly [RegExp, Hazard])[] = [
  [/GEWITTER|THUNDER/iu, "thunderstorm"],
  [/GL[AÄ]TT|\bICE\b|\bICY\b|\bGLAZE|SLIPPER/iu, "ice"],
  [/\bTHAW|FLOOD|TAUWETTER|HOCHWASSER|[ÜU]BERFLUTUNG|STURMFLUT/iu, "flood"],
  [/SCHNEE|SNOW/iu, "snow"],
  [/REGEN|\bRAIN/iu, "rain"],
  [/STURM|WIND|B[ÖO]EN|ORKAN|\bGUST|\bGALE|\bSTORM|HURRICANE/iu, "wind"],
  [/NEBEL|\bFOG/iu, "fog"],
  [/HITZE|\bHEAT/iu, "heat"],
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

/**
 * An event name as the DWD issued it, with its language: its German names are written in capitals ("STURMBÖEN"), its
 * English ones, which the API gives an English-reading page, are not ("wind gusts").
 */
export function eventNameHtml(lang: Lang, event: string): string {
  if (event !== event.toUpperCase()) return `<span lang="en" translate="no">${esc(event)}</span>`;
  return `<span lang="de" translate="no">${esc(event)}</span>${showsOriginal(lang) ? "" : ` (${esc(BLOCKS_COPY[lang].entries.inGerman)})`}`;
}

/** An event in the page's language: the DWD's English name on the English page; else our word, the DWD's own name beside it. */
export function eventHtml(lang: Lang, event: string | null): string {
  if (event === null) return "";
  const own = eventNameHtml(lang, event);
  const word = showsOriginal(lang) || (lang === "en" && event !== event.toUpperCase()) ? null : hazardWord(lang, null, event);
  return word === null ? own : `${esc(word)}: ${own}`;
}

/** The DWD's German text of a warning behind a fold whose label says that it is German; "" without a text. */
export function germanFoldHtml(lang: Lang, texts: readonly (string | null | undefined)[]): string {
  const body = texts.flatMap((t) => (typeof t === "string" && t.trim() !== "" ? [`<p class="pcard__official" lang="de">${esc(t)}</p>`] : [])).join("");
  const label = `${BLOCKS_COPY[lang].mw.warnDetails}${showsOriginal(lang) ? "" : ` (${BLOCKS_COPY[lang].entries.inGerman})`}`;
  return body === "" ? "" : `<details class="pcard__more"><summary class="pcard__moresum">${esc(label)}</summary><div class="pcard__morebody">${body}</div></details>`;
}
