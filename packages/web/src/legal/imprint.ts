/**
 * The words of the § 5 DDG imprint, one file per language (`imprint/<lang>.json`), printed by
 * `components/LegalImpressum.astro` with the operator's facts (`lib/identity.ts`). The German text is binding; the other
 * twenty-one are translations of it and say so in their first sentence, linked (viafrei-web#358).
 */
import type { Lang } from "../site/pages.js";
import de from "./imprint/de.json" with { type: "json" };
import en from "./imprint/en.json" with { type: "json" };
import ru from "./imprint/ru.json" with { type: "json" };
import bg from "./imprint/bg.json" with { type: "json" };
import uk from "./imprint/uk.json" with { type: "json" };
import ro from "./imprint/ro.json" with { type: "json" };
import tr from "./imprint/tr.json" with { type: "json" };
import fr from "./imprint/fr.json" with { type: "json" };
import es from "./imprint/es.json" with { type: "json" };
import nl from "./imprint/nl.json" with { type: "json" };
import pl from "./imprint/pl.json" with { type: "json" };
import it from "./imprint/it.json" with { type: "json" };
import lt from "./imprint/lt.json" with { type: "json" };
import cs from "./imprint/cs.json" with { type: "json" };
import hu from "./imprint/hu.json" with { type: "json" };
import sk from "./imprint/sk.json" with { type: "json" };
import da from "./imprint/da.json" with { type: "json" };
import pt from "./imprint/pt.json" with { type: "json" };
import hr from "./imprint/hr.json" with { type: "json" };
import sr from "./imprint/sr.json" with { type: "json" };
import el from "./imprint/el.json" with { type: "json" };
import lv from "./imprint/lv.json" with { type: "json" };

type ImprintText = {
  readonly title: string;
  /** Not the German page: the sentence naming the German text as binding; `{link}` is the link to it, worded as `bindingLink`. */
  readonly binding: string | null;
  readonly bindingLink: string | null;
  readonly offer: string;
  readonly country: string;
  readonly contact: string;
  readonly email: string;
  readonly phone: string;
  readonly vat: string;
  readonly vatLine: string;
  readonly responsible: string;
  readonly disputes: string;
  readonly disputesText: string;
  readonly privacy: string;
  /** `{link}` is the link to the privacy notice, worded as `privacyLink`. */
  readonly privacyText: string;
  readonly privacyLink: string;
  /** Said in the address's place while the operator's address is a placeholder. */
  readonly addressPending: string;
};

export const IMPRINT: Readonly<Record<Lang, ImprintText>> = { de, en, ru, bg, uk, ro, tr, fr, es, nl, pl, it, lt, cs, hu, sk, da, pt, hr, sr, el, lv };
