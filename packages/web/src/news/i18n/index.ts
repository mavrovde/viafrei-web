/**
 * The words of the News entries: one JSON file per language, `{ "<entry id>": { title, body, ask } }`. The credit
 * lines are never here: they render from the register, German and verbatim, by the entry's `credits` ids. Only types
 * come from `../entries.js`, so no module cycle forms.
 */
import type { Lang } from "../../site/pages.js";
import type { NewsText } from "../entries.js";
import de from "./de.json" with { type: "json" };
import en from "./en.json" with { type: "json" };
import ru from "./ru.json" with { type: "json" };
import bg from "./bg.json" with { type: "json" };
import uk from "./uk.json" with { type: "json" };
import ro from "./ro.json" with { type: "json" };
import tr from "./tr.json" with { type: "json" };
import drafts from "./drafts.json" with { type: "json" };
import el from "./el.json" with { type: "json" };
import lv from "./lv.json" with { type: "json" };
import lt from "./lt.json" with { type: "json" };
import sr from "./sr.json" with { type: "json" };
import hr from "./hr.json" with { type: "json" };
import hu from "./hu.json" with { type: "json" };
import sk from "./sk.json" with { type: "json" };
import cs from "./cs.json" with { type: "json" };
import pl from "./pl.json" with { type: "json" };
import da from "./da.json" with { type: "json" };
import nl from "./nl.json" with { type: "json" };
import pt from "./pt.json" with { type: "json" };
import it from "./it.json" with { type: "json" };
import es from "./es.json" with { type: "json" };
import fr from "./fr.json" with { type: "json" };

export const NEWS_TEXTS: Readonly<Record<Lang, Readonly<Record<string, NewsText>>>> = { de, en, ru, bg, uk, ro, tr, fr, es, it, pt, nl, da, pl, cs, sk, hu, hr, sr, lt, lv, el };

/** One entry's texts in every registered language that has it. */
export function newsTextsFor(id: string): Partial<Record<Lang, NewsText>> {
  const out: Partial<Record<Lang, NewsText>> = {};
  for (const [lang, texts] of Object.entries(NEWS_TEXTS) as [Lang, Readonly<Record<string, NewsText>>][]) {
    const t = texts[id];
    if (t !== undefined) out[lang] = t;
  }
  return out;
}

const DRAFT_TEXTS: Readonly<Record<string, Partial<Record<Lang, NewsText>>>> = drafts;

/** The words of a drafted entry (`NEWS_DRAFTS`), which no page prints. */
export const draftTextsFor = (id: string): Partial<Record<Lang, NewsText>> => DRAFT_TEXTS[id] ?? {};
