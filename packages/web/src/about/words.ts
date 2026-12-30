/**
 * The words of the page "About ViaFrei", one file per language, printed by `layouts/AboutPage.astro`. No figure stands in
 * them: the slots take what the site and the API count now, and the operator's name and mail (`lib/identity.ts`).
 */
import type { Lang } from "../site/pages.js";
import de from "./de.json" with { type: "json" };
import en from "./en.json" with { type: "json" };
import ru from "./ru.json" with { type: "json" };
import bg from "./bg.json" with { type: "json" };
import uk from "./uk.json" with { type: "json" };
import ro from "./ro.json" with { type: "json" };
import tr from "./tr.json" with { type: "json" };
import fr from "./fr.json" with { type: "json" };
import es from "./es.json" with { type: "json" };
import nl from "./nl.json" with { type: "json" };
import pl from "./pl.json" with { type: "json" };
import it from "./it.json" with { type: "json" };
import lt from "./lt.json" with { type: "json" };
import cs from "./cs.json" with { type: "json" };
import hu from "./hu.json" with { type: "json" };
import sk from "./sk.json" with { type: "json" };
import da from "./da.json" with { type: "json" };
import pt from "./pt.json" with { type: "json" };
import hr from "./hr.json" with { type: "json" };
import sr from "./sr.json" with { type: "json" };
import el from "./el.json" with { type: "json" };
import lv from "./lv.json" with { type: "json" };

type AboutText = {
  readonly title: string;
  readonly description: string;
  readonly lead: string;
  readonly whatHead: string;
  readonly what: string;
  /** `{link}` is the link to the connect page, worded as `assistantLink`. */
  readonly assistant: string;
  readonly assistantLink: string;
  readonly sourcesHead: string;
  /** `{n}`: how many sources; `{link}` is the link to their list, worded as `sourcesLink`. */
  readonly sources: string;
  readonly sourcesLink: string;
  readonly freshHead: string;
  readonly fresh: string;
  /** `{t}`: the time of the newest data; `{k}`: how many sources have some from the last 24 hours. */
  readonly newest: string;
  readonly missing: string;
  readonly languagesHead: string;
  readonly languages: string;
  readonly errorsHead: string;
  readonly errors: string;
  readonly fixed: string;
  readonly whoHead: string;
  /** `{name}`: the operator. */
  readonly who: string;
  readonly contactHead: string;
  /** `{mail}`: the address of the imprint; `{link}` is the link to the imprint, worded as in the foot. */
  readonly contact: string;
};

export const ABOUT: Readonly<Record<Lang, AboutText>> = { de, en, ru, bg, uk, ro, tr, fr, es, nl, pl, it, lt, cs, hu, sk, da, pt, hr, sr, el, lv };
