/**
 * The first screen's sources and the stylesheets the subset is extracted from (`lib/first-screen-css.ts`), read as
 * text when the server bundle is built (Vite's `?raw`), and the subset, extracted once when this module loads.
 *
 * The first screen is what a page shows before its slow blocks arrive: the document shell (`Base.astro`), the header
 * and what it holds, the breadcrumb, the page head (H1, first block, intro) of every page type, and the home's hero.
 * A class written by none of these is styled once the whole sheet has loaded, a moment later.
 */
import tokensCss from "../../../design/tokens.css?raw";
import brandCss from "../../../design/brand.css?raw";
import siteCssIndex from "./site.css?raw";
import designClasses from "../../../design/src/classes.ts?raw";
import pageHeadTs from "../../../design/src/page-head.ts?raw";
import baseAstro from "../layouts/Base.astro?raw";
import headerAstro from "../components/Header.astro?raw";
import languageListAstro from "../components/LanguageList.astro?raw";
import placeBarAstro from "../components/PlaceBar.astro?raw";
import roadSignAstro from "../components/RoadSign.astro?raw";
import crumbsAstro from "../components/Crumbs.astro?raw";
import pageHeadAstro from "../components/PageHead.astro?raw";
import placeHeadAstro from "../components/PlaceHead.astro?raw";
import heroAstro from "../components/Hero.astro?raw";
import homeAstro from "../layouts/Home.astro?raw";
import newsAstro from "../layouts/NewsPage.astro?raw";
import stateAstro from "../layouts/StatePage.astro?raw";
import roadAstro from "../layouts/RoadPage.astro?raw";
import placeAstro from "../layouts/PlacePage.astro?raw";
import motorwayAstro from "../layouts/MotorwayPage.astro?raw";
import stationAstro from "../layouts/StationPage.astro?raw";
import lateFirstAstro from "../components/LateFirst.astro?raw";
import motorwayBodyAstro from "../components/MotorwayBody.astro?raw";
import newsTrafficAstro from "../components/NewsTraffic.astro?raw";
import stateCardsAstro from "../components/StateCards.astro?raw";
import stationMainAstro from "../components/StationMain.astro?raw";
import stationAreaAstro from "../components/StationArea.astro?raw";
import nextStepAstro from "../components/NextStep.astro?raw";
import roadFirstTs from "../blocks/road-page.ts?raw";
import motorwayFirstTs from "../blocks/motorway-first.ts?raw";
import sourcesNamesTs from "../../../design/src/sources-names.ts?raw";
import starAstro from "../components/Star.astro?raw";
import placeFirstTs from "../lib/place-head.ts?raw";
import { classTable, firstScreenCss, sourceClasses, sourceElements } from "../lib/first-screen-css.js";
import { departureWhenHtml } from "../features/station/departures-table.js";
import { lineBadge } from "../features/station/line-badge.js";

/**
 * The modules that write a station page's own cards, every one of its feature but those named: the board's table and
 * badges and its form (their rows are `DEPARTURE_ROW_MARKUP`), what stands on other pages, and what decides an address.
 * A new module of the feature is in the first screen by itself: a class left out would move the page when the whole
 * sheet comes. `first-screen-css.test.ts` states the list, so none comes or goes unseen.
 */
export const STATION_CARD_MODULES: Readonly<Record<string, string>> =
  import.meta.glob<string>(["../features/station/*.ts", "!../features/station/{board-form,board-more,departures-table,line-badge,live-part,name,near,near-slot,osm-notice,resolve,resolve-index,resolve-stop,top,top-search}.ts"], { query: "?raw", import: "default", eager: true });

/**
 * The modules that write a Land page's cards: every one of its feature but the map (its drawing's rules come with the
 * sheet), the index of the sixteen, the reads and what decides an address. `first-screen-css.test.ts` states the list.
 */
export const STATE_CARD_MODULES: Readonly<Record<string, string>> =
  import.meta.glob<string>(["../features/state/*.ts", "!../features/state/{index-page,map,read,resolve}.ts"], { query: "?raw", import: "default", eager: true });

/** The one element of `flagSprite()` the first screen must style: its hidden sprite. */
const FLAG_SPRITE_MARKUP = `<svg class="flag-sprite">`;
/** The home's "stations now" block (`features/station/top.ts`): its frame, in the first screen of the home and of a Land. */
const STATION_TOP_MARKUP = `<section class="station-top">`;
/** A page's section below its head (the home's "Deutschland jetzt" band stands in a phone's first screen). */
const BLOCK_MARKUP = `<section class="block">`;
/**
 * A departure row as a station's first block lifts it (its countdown, its clock, its line badge), written by the
 * functions that write it: the markup, not `departures-table.ts`, whose other cards' class names would pull their rules in.
 */
const DEPARTURE_ROW_MARKUP = departureWhenHtml("de", { aimed: new Date(0), delayMin: null, cancelled: false }, new Date(0)) + lineBadge("S1", "sbahn");
/**
 * The departure board's rows, its marks and its folded rest: without these rules a phone painted the board as a table of
 * five columns, which became a grid of two lines when the sheet came, and every row past the fold stood until then (the
 * fold's rule names the marks that open it: `is-shown` and a card's chips). Every state of a row stands here, not only those
 * of one day (`first-screen-css.test.ts` prints each); an operator's own badge is an svg, 300 × 150 until its rule comes.
 */
const DEPARTURE_BOARD_MARKUP =
  `<tbody class="pcard__rest is-shown amchips nbchips"><tr class="pcard__dep pcard__dep--cancelled"><td class="pcard__when"><ins><del><td class="pcard__lc"><span class="pcard__badge--own pcard__badge--dark"><svg class="pcard__badgebg">` +
  `<td class="pcard__to"><span class="pcard__sevline"><span class="pcard__sev"><span class="pcard__dest"><td class="pcard__pf"><td class="pcard__st">` +
  `<span class="pcard__state pcard__state--late pcard__state--strong pcard__state--cancelled pcard__state--timetable pcard__state--noforecast">`;
/** The sentence on the licence of our own figures, under a card's credits (`shared/credit-lines.ts`). */
const OWN_LICENCE_MARKUP = `<p class="tile__licence">`;
/** What a station's first cards take from shared functions: the refresh link, a source line, what a fold holds, the lamp of a status that is not green. */
const STATION_SHARED_MARKUP = `<a class="pcard__refresh"><p class="sources__line"><li class="statusline--amber statusline--red statusline--unknown"><div class="pcard__morebody">`;

/** The files `site.css` imports, by the path it names them. */
const SITE_CSS_FILES = import.meta.glob<string>("./site/*.css", { query: "?raw", import: "default", eager: true });
/** `site.css` as the bundler ships it: each file it imports, in its order. */
const siteCss = [...siteCssIndex.matchAll(/^@import "([^"]+)";$/gmu)]
  .map(([, path = ""]) => {
    const css = SITE_CSS_FILES[path];
    if (css === undefined) throw new Error(`site.css imports ${path}, which is not in styles/site/`);
    return css;
  })
  .join("\n");

/** The site's whole stylesheet, in the order Base.astro imports it. */
export const SITE_CSS_SOURCES = [tokensCss, brandCss, siteCss] as const;

/** What the first screen is made of (see the module comment). */
export const FIRST_SCREEN_SOURCES = [
  baseAstro,
  headerAstro,
  languageListAstro,
  placeBarAstro,
  roadSignAstro,
  crumbsAstro,
  pageHeadAstro,
  placeHeadAstro,
  heroAstro,
  homeAstro,
  newsAstro,
  stateAstro,
  roadAstro,
  placeAstro,
  motorwayAstro,
  stationAstro,
  // what the streamed layouts write after their head (the parts that stood in the layouts above before they streamed):
  // the motorway's Ampel slot and "Weiter" row, the station's and the Land's first cards, sized before the sheet applies
  lateFirstAstro,
  motorwayBodyAstro,
  newsTrafficAstro,
  stateCardsAstro,
  stationMainAstro,
  stationAreaAstro,
  nextStepAstro,
  pageHeadTs,
  ...Object.values(STATE_CARD_MODULES),
  roadFirstTs,
  motorwayFirstTs,
  // the header's language menu writes the hidden flag sprite (`flagSprite`, `i18n/flags.ts`): without its rule the sprite
  // is an svg's default 300 × 150 box in the header row until the sheet applies, and the whole page moves up when it
  // does. Its markup alone, not the file: the file's SVG path data would read as class names and pull unrelated rules in
  FLAG_SPRITE_MARKUP,
  STATION_TOP_MARKUP,
] as const;

/** A subset of the site's sheet: the rules every class and element the given sources write needs. */
const subsetOf = (given: readonly string[]): string => {
  // every word a source writes may be a class, an import's path too, and `station` is one: the paths into that feature write none
  const sources = given.map((s) => s.replace(/ from "[^"\n]*\/station\/[^"\n]*"/gu, ""));
  return firstScreenCss(SITE_CSS_SOURCES.join("\n"), sourceClasses(sources, classTable(designClasses)), sourceElements(sources));
};

/** The subset inlined in the head of every page that has no first screen of its own below (`FIRST_SCREEN_CSS_OF`). */
export const FIRST_SCREEN_CSS = subsetOf(FIRST_SCREEN_SOURCES);

/**
 * What every page's first screen shares: the document shell, the header and what it holds (the language list, the
 * place bar and its headline, the road signs), the breadcrumb and the page head, the first block's source line
 * (`pagefirst__sources`, `design/src/sources-names.ts`: unstyled it stood at the body's 17 px until the sheet came, then
 * 13 px, and the jump links under it moved up 8 px, CLS 0.011 on the Köln place, phone lab), and the header's hidden flag sprite.
 */
const SHELL_FIRST_SCREEN_SOURCES = [baseAstro, headerAstro, languageListAstro, placeBarAstro, placeHeadAstro, roadSignAstro, crumbsAstro, pageHeadAstro, pageHeadTs, sourcesNamesTs, FLAG_SPRITE_MARKUP] as const;

/**
 * Each lab page type's first screen: the shell's and its own layout's, with what that layout writes before the whole
 * sheet applies (its streamed first block, its first cards). One page type's head no longer carries every other type's
 * rules: the head is part of the document a phone must load before its first paint.
 */
const FIRST_SCREEN_SOURCES_OF = {
  home: [...SHELL_FIRST_SCREEN_SOURCES, heroAstro, homeAstro, STATION_TOP_MARKUP, BLOCK_MARKUP],
  news: [...SHELL_FIRST_SCREEN_SOURCES, newsAstro, newsTrafficAstro],
  state: [...SHELL_FIRST_SCREEN_SOURCES, stateAstro, lateFirstAstro, stateCardsAstro, ...Object.values(STATE_CARD_MODULES), STATION_TOP_MARKUP, OWN_LICENCE_MARKUP],
  road: [...SHELL_FIRST_SCREEN_SOURCES, roadAstro, nextStepAstro, roadFirstTs],
  // the place page's late block (`PlaceLate.astro`) carries the "Weiter" row and the place cards' motorway rows
  // and its first block's top items can name a motorway by its shield (`lib/place-head.ts`)
  place: [...SHELL_FIRST_SCREEN_SOURCES, placeAstro, lateFirstAstro, nextStepAstro, motorwayFirstTs, placeFirstTs, BLOCK_MARKUP],
  motorway: [...SHELL_FIRST_SCREEN_SOURCES, motorwayAstro, motorwayBodyAstro, nextStepAstro, motorwayFirstTs],
  /**
   * A station page's first screen: its own cards paint before the whole sheet (it follows them, `StationPage.astro`):
   * their markup's rules, the departure rows lifted into the first block (`pcard__in`, `pcard__clock`, the line badge),
   * and the star (the first block's source names are the shell's). Without them a row stood 17 px high until the sheet came, then 56 px,
   * and the page below moved (CLS 0.10 phone, 0.13 desktop on a slow line).
   */
  station: [...SHELL_FIRST_SCREEN_SOURCES, stationAstro, lateFirstAstro, stationMainAstro, stationAreaAstro, ...Object.values(STATION_CARD_MODULES), DEPARTURE_ROW_MARKUP, DEPARTURE_BOARD_MARKUP, STATION_SHARED_MARKUP, OWN_LICENCE_MARKUP, starAstro],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type FirstScreenType = keyof typeof FIRST_SCREEN_SOURCES_OF;

/**
 * The page types whose whole sheet comes after the first paint (`lib/late-sheet.ts`). Not the home: what stands below its
 * head (the "Deutschland jetzt" band) is in a phone's first screen, and shown when the sheet came it became the largest
 * paint, after the first (lab, simulated: LCP 1057 ms on the band's summary against 977 ms FCP); the home keeps the sheet
 * preloaded and linked after its head, with its own lighter inline rules.
 */
export const LATE_SHEET_TYPES: ReadonlySet<FirstScreenType> = new Set(["news", "state", "road", "place", "motorway", "station"]);

/** Each lab page type's subset, extracted once when this module loads. */
export const FIRST_SCREEN_CSS_OF: Readonly<Record<FirstScreenType, string>> = Object.fromEntries(Object.entries(FIRST_SCREEN_SOURCES_OF).map(([k, v]) => [k, subsetOf(v)])) as Record<FirstScreenType, string>;
