/**
 * The words of the blocks the site writes from viafrei-api's answers (viafrei-web#13): the home's "most affected
 * motorways" and "stations now" blocks, the count words they share with the motorway pages, and the sources footer.
 * Carried from the main app's release 2.6.57 digest packs (`MOTORWAY_EXTRAS_COPY.home`, `.ask.delay`,
 * `MOTORWAY_COPY.n`, `.index.stale`/`.liveError`, `STATION_COPY.top`, `.index.search`/`.head`,
 * `MOTORWAY_PANELS_COPY.credits`/`.creditsMore`, the live map's `LIVE_MAP_COPY`), unchanged.
 *
 * The API answers codes and numbers; every word around them is here. German's key set is the type, and
 * `test/blocks-copy-13.test.ts` holds every catalogue to it (keys, placeholders, plural forms, no empty value).
 * Never here: an attribution line or a licence condition; those come from the answer's `meta`.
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
import type { Lang } from "../site/pages.js";
import { TAGS } from "../lib/dates.js";
import { pluralRules } from "../lib/intl-formats.js";

/** A word with its plural forms (`Intl.PluralRules` categories; `other` always), `{n}` filled. */
export type Plural = { readonly other: string } & Readonly<Partial<Record<"zero" | "one" | "two" | "few" | "many", string>>>;
export type BlocksCopy = {
  readonly motorwayTop: Readonly<Record<keyof typeof de.motorwayTop, string>>;
  readonly counts: Readonly<Record<keyof typeof de.counts, Plural>>;
  readonly stationTop: Readonly<Record<keyof typeof de.stationTop, string>>;
  /** A card refreshed in place (the main app's `ENTRIES_COPY.refresh`): its ↻ label and its two sentences. */
  readonly refresh: Readonly<Record<keyof typeof de.refresh, string>>;
  /** The SID clickwrap (#707, the main app's `SID_COPY`): the gate's words and the notice beside the figures. */
  readonly sid: Readonly<Record<keyof typeof de.sid, string>>;
  readonly fuelRefresh: Readonly<Record<keyof typeof de.fuelRefresh, string>>;
  /** A stop's next departures behind a fold (#938 E1, the main app's `ENTRIES_COPY` departures and pager words). */
  readonly pager: Readonly<Record<keyof typeof de.pager, string>>;
  readonly sources: Readonly<Record<keyof typeof de.sources, string>>;
  readonly entries: typeof de.entries;
  /** What an official weather warning is of (`WeatherWarning.hazard`; "other" has no word). */
  readonly hazards: Readonly<Record<keyof typeof de.hazards, string>>;
  /** `note`: that a source did not answer, where the page else said that nothing is reported (`lacksSources`); `partial`: that not every source is included, for whatever reason (`leavesOut`). */
  readonly gap: Readonly<Record<keyof typeof de.gap, string>>;
  /** The motorway page's words: the main app's motorway, card, panel, Ampel, timeline, crossing, town, layer and plan words. */
  readonly mw: typeof de.mw;
  /** The place fuel card's words (the main app's `PLACE_COPY.fuel`, `.error` and `FUEL_WORDS`): the fragment a person's view loads. */
  readonly fuel: typeof de.fuel;
  /**
   * The shared place cards' words (the main app's `PLACE_COPY`, `PLACE_AMPEL_COPY`, the motorway card's title and lead,
   * `MOTORWAY_LINKS_COPY.places`, `SPEED_COPY` and the speed notice): the "around here" cards of the place, station and
   * exit pages.
   */
  readonly place: typeof de.place;
  /** The departure board's column heads and its mode chips (the main app's `STATION_COPY.live`): the place cards' and the station page's boards. */
  readonly board: typeof de.board;
  readonly station: typeof de.station;
  readonly state: typeof de.state;
  /** The News page's long closures (the main app's `NEWS_COPY`): its badge, times, question and its two states. */
  readonly news: Readonly<Record<keyof typeof de.news, string>>;
  /** The charging site page's words (the main app's `ENERGY_PAGES_COPY`, its place card's point states, the filter's Type 2 and the motorway page's Stand). */
  readonly energy: Readonly<Record<keyof typeof de.energy, string>>;
  /** The live map's words (the main app's `LIVE_MAP_COPY`, `MOTORWAY_EXTRAS_COPY.index`'s map words and `MOTORWAY_COPY.index.nothing`): its controls, legend and line names. */
  readonly lmap: Readonly<Record<keyof typeof de.lmap, string>>;
  /** A Bundes- or Landesstraße's page (the main app's `ROAD_PAGES_COPY`): its title, lead, groups, times and sources. */
  readonly road: Readonly<Record<keyof typeof de.road, string>>;
  /** The search heads' words (titles and descriptions per page group, seo-heads specification 2026-12-22). */
  readonly heads: typeof de.heads;
  /** The motorway index's words (the main app's `MOTORWAY_LINKS_COPY.index`): the "near your place" block, and the index from the API (the main app's `MOTORWAY_COPY.index`, `MOTORWAY_EXTRAS_COPY.index`, `SEO_PAGES_COPY.index`). */
  readonly mwIndex: typeof de.mwIndex;
};

export const BLOCKS_COPY: Readonly<Record<Lang, BlocksCopy>> = Object.freeze({ de, en, ru, bg, uk, ro, tr, fr, es, it, pt, nl, da, pl, cs, sk, hu, hr, sr, lt, lv, el });

/** A string with its `{name}` holes filled; values go in raw and the caller escapes the result. A hole left unfilled throws. */
export function fill(text: string, vars: Readonly<Record<string, string | number>> = {}): string {
  return text.replace(/\{(\w+)\}/g, (_whole, name: string) => {
    const v = vars[name];
    if (v === undefined) throw new Error(`blocks copy: no value for {${name}} in "${text}"`);
    return String(v);
  });
}

/** A count with its word in the page's plural form, `{n}` the number as the digest wrote it (unformatted). */
export function plural(lang: Lang, word: Plural, n: number): string {
  return pluralWith(lang, word, n, { n });
}

/** A plural form chosen by `n`, its holes filled from `vars` (a form holding more than the count). */
export function pluralWith(lang: Lang, word: Plural, n: number, vars: Readonly<Record<string, string | number>>): string {
  const form = pluralRules(TAGS[lang]).select(n);
  return fill((form === "other" ? undefined : word[form]) ?? word.other, vars);
}
