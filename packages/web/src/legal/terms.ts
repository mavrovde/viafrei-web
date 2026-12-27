/**
 * ViaFrei's terms of use (#707): data-steward draft 707 § A, owner-approved 2026-10-26 ("text § A as written,
 * mechanism § B.2, all 22 languages; in force from the 2.4.3 deploy day; URL /terms"). The words are `terms/<lang>.json`,
 * printed by `components/LegalTerms.astro`; here stand the facts that are the same in every language.
 *
 * German (§ A.1) is binding and is the page at the root, `/terms`. Every other live language has `/<lang>/terms`
 * with the clause in that language (English § A.2 is the steward's; the other twenty are machine translations,
 * owner rule 2026-10-15) and one sentence naming the German text as binding, linked. One language per page.
 *
 * Section 2 carries the anchor `#sid`: the SID button's acceptance sentence, the MCP elicitation and the
 * condition note all link there. Item c's source line is German and verbatim in every language (owner rule
 * 2026-10-05, the attribution register's text).
 */
import type { Lang } from "../site/pages.js";
import de from "./terms/de.json" with { type: "json" };
import en from "./terms/en.json" with { type: "json" };
import ru from "./terms/ru.json" with { type: "json" };
import bg from "./terms/bg.json" with { type: "json" };
import uk from "./terms/uk.json" with { type: "json" };
import ro from "./terms/ro.json" with { type: "json" };
import tr from "./terms/tr.json" with { type: "json" };
import fr from "./terms/fr.json" with { type: "json" };
import es from "./terms/es.json" with { type: "json" };
import nl from "./terms/nl.json" with { type: "json" };
import pl from "./terms/pl.json" with { type: "json" };
import it from "./terms/it.json" with { type: "json" };
import lt from "./terms/lt.json" with { type: "json" };
import cs from "./terms/cs.json" with { type: "json" };
import hu from "./terms/hu.json" with { type: "json" };
import sk from "./terms/sk.json" with { type: "json" };
import da from "./terms/da.json" with { type: "json" };
import pt from "./terms/pt.json" with { type: "json" };
import hr from "./terms/hr.json" with { type: "json" };
import sr from "./terms/sr.json" with { type: "json" };
import el from "./terms/el.json" with { type: "json" };
import lv from "./terms/lv.json" with { type: "json" };

/**
 * The day the terms take effect, shown on every language's page.
 * The 2.4.3 deploy day (owner: "in force from the 2.4.3 deploy day"); a new version of the terms sets its own day.
 */
export const TERMS_EFFECTIVE = "2026-10-27";
const TERMS_VERSION = 1;

/** Toll Collect's terms for the SID (the register row's URL). */
export const TOLL_COLLECT_SID_TERMS = "https://company.toll-collect.de/static/media/dokumente/sid/agb-sid.pdf";
/** Item c's source line: German and verbatim on every page. */
export const SID_SOURCE_LINE = "Lkw-Stellplätze: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek";

type TermsText = {
  readonly title: string;
  /** `{d}`, `{m}` and `{y}` the effective day, as the language's page writes a date; `{v}` the version. */
  readonly asOf: string;
  /** Non-German pages: the sentence naming the German text as binding; `{link}` is the link to `/terms`. */
  readonly binding: string | null;
  readonly bindingLink: string | null;
  readonly s1h: string;
  /** `{name}` the operator's name as in the imprint, `{imprint}` the link to the imprint. */
  readonly s1: string;
  readonly s2h: string;
  readonly s2a: string;
  /** `{link}` is Toll Collect's terms, worded as `tc`. */
  readonly s2link: string;
  readonly tc: string;
  readonly s2b: string;
  /** a) to f), in this order: the bold label and the text; c) carries `{source}`. */
  readonly items: readonly { readonly label: string; readonly text: string }[];
  readonly s3h: string;
  readonly s3: string;
};

export const TERMS: Readonly<Record<Lang, TermsText>> = { de, en, ru, bg, uk, ro, tr, fr, es, nl, pl, it, lt, cs, hu, sk, da, pt, hr, sr, el, lv };

/** The line under the title: the effective day in the form the language's text gives it (no Intl: the same bytes on every host), and the version. */
export function termsAsOf(lang: Lang): string {
  const [y = "", m = "", d = ""] = TERMS_EFFECTIVE.split("-");
  const slots: Readonly<Record<string, string>> = { y, m, d, v: String(TERMS_VERSION) };
  return TERMS[lang].asOf.replace(/\{([ymdv])\}/gu, (_, k: string) => slots[k] ?? "");
}
