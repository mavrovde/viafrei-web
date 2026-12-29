/**
 * The home's tile words in every site language (viafrei-web#13): the copy the main app's digest rendered its tiles
 * with, carried here from the main app's release 2.6.57 (`packages/digest/src/presentation/l10n/<lang>.ts`, the
 * `tiles`, `cityNames`, `fuelWords`, `roadworks` and `motorwayBadge` parts of each pack), plus the three sentences the
 * API's outcomes need that the digest never had to say (`tile.withheld`, `tile.withheldNote`, `tile.timeoutNote`).
 *
 * The API answers codes and numbers; every word around them is here. One catalogue per language, German's key set is
 * the type, and `test/home-copy.test.ts` holds every catalogue to it (keys, placeholders, no empty value), so a
 * language that loses a key is red, never an English word on a German tile.
 *
 * Never here: an attribution line, a licence condition or a purpose note. Those come from the answer's
 * `meta.attribution` and `meta.notes` and are printed as they arrive.
 */
import de from "./copy/de.json" with { type: "json" };
import en from "./copy/en.json" with { type: "json" };
import ru from "./copy/ru.json" with { type: "json" };
import bg from "./copy/bg.json" with { type: "json" };
import uk from "./copy/uk.json" with { type: "json" };
import ro from "./copy/ro.json" with { type: "json" };
import tr from "./copy/tr.json" with { type: "json" };
import fr from "./copy/fr.json" with { type: "json" };
import es from "./copy/es.json" with { type: "json" };
import it from "./copy/it.json" with { type: "json" };
import pt from "./copy/pt.json" with { type: "json" };
import nl from "./copy/nl.json" with { type: "json" };
import da from "./copy/da.json" with { type: "json" };
import pl from "./copy/pl.json" with { type: "json" };
import cs from "./copy/cs.json" with { type: "json" };
import sk from "./copy/sk.json" with { type: "json" };
import hu from "./copy/hu.json" with { type: "json" };
import hr from "./copy/hr.json" with { type: "json" };
import sr from "./copy/sr.json" with { type: "json" };
import lt from "./copy/lt.json" with { type: "json" };
import lv from "./copy/lv.json" with { type: "json" };
import el from "./copy/el.json" with { type: "json" };
import { atEleven } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";

export type TileKey = keyof typeof de.tiles;
export type CityKey = keyof typeof en.cityNames;
type GlossaryKey = keyof typeof en.roadworks;

/** One language's tile copy. German has no fuel words and no glossary: it prints the provider's own. */
type HomeCopy = {
  readonly tiles: Readonly<Record<TileKey, string>>;
  readonly cityNames: Readonly<Record<CityKey, string>>;
  readonly fuelWords: { readonly units: Readonly<Record<string, string>>; readonly grades: Readonly<Record<string, string>> } | null;
  readonly roadworks: Readonly<Record<GlossaryKey, string>> | null;
  /** The motorway badge's label, `{road}` filled. */
  readonly motorwayBadge: string;
};

export const HOME_COPY: Readonly<Record<Lang, HomeCopy>> = Object.freeze({ de, en, ru, bg, uk, ro, tr, fr, es, it, pt, nl, da, pl, cs, sk, hu, hr, sr, lt, lv, el });

/**
 * One tile string with its `{name}` holes filled. The values go in RAW and the caller escapes the whole result, never
 * the other way round, so a publisher's title carrying a `{` cannot change the sentence around it. A hole left
 * unfilled is an error in every language (the digest let German and English print it; a public "vor {d}" helps no one).
 */
export function tt(lang: Lang, key: TileKey, vars: Readonly<Record<string, string | number>> = {}): string {
  return atEleven(HOME_COPY[lang].tiles[key].replace(/\{(\w+)\}/g, (_whole, name: string) => {
    const v = vars[name];
    if (v === undefined) throw new Error(`home copy: '${key}' needs {${name}} and none was given`);
    return String(v);
  }));
}
