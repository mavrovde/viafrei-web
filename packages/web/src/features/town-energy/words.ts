/**
 * The words of the pages on fuel and charging in a town, and of the overview of charging in Germany, one file per
 * language (`words/`). `{town}` is a name: no language bends it, so those that would put it after a preposition with a
 * case write it before a colon. A number stands after its label ("Ladepunkte: 12"), so none needs a plural form.
 */
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { EnergyKind } from "../../site/energy.js";
import type { Lang } from "../../site/pages.js";
import de from "./words/de.json" with { type: "json" };
import en from "./words/en.json" with { type: "json" };
import ru from "./words/ru.json" with { type: "json" };
import bg from "./words/bg.json" with { type: "json" };
import uk from "./words/uk.json" with { type: "json" };
import ro from "./words/ro.json" with { type: "json" };
import tr from "./words/tr.json" with { type: "json" };
import fr from "./words/fr.json" with { type: "json" };
import es from "./words/es.json" with { type: "json" };
import nl from "./words/nl.json" with { type: "json" };
import pl from "./words/pl.json" with { type: "json" };
import it from "./words/it.json" with { type: "json" };
import lt from "./words/lt.json" with { type: "json" };
import cs from "./words/cs.json" with { type: "json" };
import hu from "./words/hu.json" with { type: "json" };
import sk from "./words/sk.json" with { type: "json" };
import da from "./words/da.json" with { type: "json" };
import pt from "./words/pt.json" with { type: "json" };
import hr from "./words/hr.json" with { type: "json" };
import sr from "./words/sr.json" with { type: "json" };
import el from "./words/el.json" with { type: "json" };
import lv from "./words/lv.json" with { type: "json" };
import type { NotCompared, PowerClassKey } from "./rules.js";

/** A page's title for a search engine, its name (the heading, the last breadcrumb) and its description. */
type PageWords = { readonly title: string; readonly name: string; readonly description: string; /** `{n}`: how many we know in the town. */ readonly known: string };
type TownEnergyText = {
  readonly fuel: PageWords & {
    readonly head: string;
    readonly order: string;
    readonly age: string;
    readonly from: string;
    /** The link to the page of all Germany. */
    readonly all: string;
  };
  readonly charging: PageWords & {
    /** What the description goes on with: the lowest prices where one is compared, and always the nearest and the strongest. */
    readonly offer: string;
    readonly offerBare: string;
    readonly points: string;
    readonly power: string;
    readonly open: string;
    readonly leavesOut: string;
    readonly class: Readonly<Record<PowerClassKey, string>>;
    readonly cheapest: string;
    /** The steward's sentence on a list of prices, in its parts: `first`, then `share` or `shareAll`, then `last`. */
    readonly first: string;
    readonly share: string;
    readonly shareAll: string;
    readonly last: string;
    readonly busy: string;
    readonly compared: string;
    readonly vatOurs: string;
    readonly feeSpread: string;
    /** Beside the lowest price: it may hold a start fee, of which the API does not say whether there is one. */
    readonly feeIn: string;
    readonly notCompared: string;
    readonly reasons: Readonly<Record<NotCompared, string>>;
    readonly noPrice: string;
    readonly nearest: string;
    readonly strongest: string;
    readonly every: string;
  };
  /** Under a list that is not all of it. */
  readonly listed: string;
  /** The link to the town's page. */
  readonly town: string;
  readonly overview: { readonly title: string; readonly description: string; readonly lead: string; readonly largest: string; readonly lands: string };
};

export const TOWN_ENERGY_WORDS: Readonly<Record<Lang, TownEnergyText>> = { de, en, ru, bg, uk, ro, tr, fr, es, nl, pl, it, lt, cs, hu, sk, da, pt, hr, sr, el, lv };

/** The word a trail of links calls a kind's page of all Germany by. */
export const overviewName = (kind: EnergyKind, lang: Lang): string => BLOCKS_COPY[lang].place.title[kind];
