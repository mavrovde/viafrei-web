/** 2.5.8 (AC 4): the names nearest what was typed, when the search found nothing. */
import { readWithin } from "../../lib/failed-reads.js";
import { unsaidOf } from "../../lib/sources-line.js";
import { apiLangOf } from "../../api/client.js";
import { contextOf } from "../../blocks/common.js";
import { creditsOf } from "../../shared/credit-lines.js";
import { strs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { Nearest } from "./hit.js";
import { envelopeOf, MOTORWAYS_PATH, readOf, type SearchApi } from "./store.js";

/**
 * `listMotorways` `q`'s `suggestions`: the junction names nearest its spelling, nearest first; the API caps how many.
 * Asked only for a text (a number names motorways, never a spelling), within `ms`; null when none is given, the read
 * failed or missed the deadline. What was typed is the visitor's, so the answer is never stored.
 */
export async function nearestNames(lang: Lang, raw: string, o: SearchApi, ms: number): Promise<Nearest | null> {
  const text = raw.trim();
  if (text === "" || /\d/u.test(text)) return null;
  const a = await readWithin(MOTORWAYS_PATH, o.cache.get<unknown>(MOTORWAYS_PATH, { q: text }, { apiLang: apiLangOf(lang), timeoutMs: ms, visitor: true }), ms);
  const read = a === null ? null : readOf(a);
  if (a === null || read === null) return null;
  const names = [...new Set(strs(envelopeOf(a)?.["suggestions"]).map((x) => x.trim()))].filter((x) => x !== "");
  return names.length === 0 ? null : { names, credits: unsaidOf(read.meta.attribution.length, creditsOf(contextOf(lang, read))) };
}
