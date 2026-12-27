/** Whom the board credits, and that nothing of it stands without them. */
import type { NowMeta } from "../../shared/answer-meta.js";
import { notesOfLine, prescribedCredit, pricesCredit, withoutUnowned } from "../../shared/credit-lines.js";
import type { Lang } from "../../site/pages.js";
import { rulingLinesOf } from "../../blocks/place-fuel.js";
import { GAZETTEER_FAMILY } from "./rules.js";

/**
 * The credit lines of a tile: the prices' line with its note, and the line of the register the Länder come from, where
 * the answer carries it (`lands`: whether it does, so whether the board by Land may be shown). Null when the answer does
 * not carry the prices' line and note: then no price is shown.
 */
export function boardCredits(lang: Lang, meta: NowMeta): { readonly html: string; readonly lands: boolean } | null {
  const prices = rulingLinesOf(meta);
  if (prices === null) return null;
  const gazetteer = meta.attribution.find((a) => a.family === GAZETTEER_FAMILY);
  // the consumers' note belongs to the prices' line, as does one the answer gives to no source
  const line = pricesCredit(lang, prices, prices.sourceUrl, notesOfLine(meta, prices.family));
  if (gazetteer === undefined) return { html: line, lands: false };
  return { html: line + prescribedCredit({ lang, meta: withoutUnowned(meta) }, gazetteer, new Date()), lands: true };
}
