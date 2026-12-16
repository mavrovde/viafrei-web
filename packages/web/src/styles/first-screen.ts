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
import siteCss from "./site.css?raw";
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
import stateFirstTs from "../blocks/state-page.ts?raw";
import roadFirstTs from "../blocks/road-page.ts?raw";
import motorwayFirstTs from "../blocks/motorway-first.ts?raw";
import stationPageTs from "../blocks/station-page.ts?raw";
import stationFirstTs from "../blocks/station-first.ts?raw";
import departuresTs from "../blocks/departures.ts?raw";
import sourcesNamesTs from "../../../design/src/sources-names.ts?raw";
import starAstro from "../components/Star.astro?raw";
import placeFirstTs from "../lib/place-head.ts?raw";
import stationPageCss from "./station-page.css?raw";
import freshnessCss from "./freshness.css?raw";
import { classTable, firstScreenCss, sourceClasses, sourceElements } from "../lib/first-screen-css.js";
import { departureStateHtml, departureWhenHtml, lineBadge } from "../blocks/departures.js";
import { freshIcon } from "../blocks/motorway-card.js";

/** The site's whole stylesheet, in the order Base.astro imports it. */
/** The one element of `flagSprite()` the first screen must style: its hidden sprite. */
const FLAG_SPRITE_MARKUP = `<svg class="flag-sprite">`;
/**
 * A departure row as a station's first block lifts it (its countdown, its clock, its line badge), written by the
 * functions that write it: the markup, not `blocks/departures.ts`, whose other cards' class names would pull their rules in.
 */
const DEPARTURE_ROW_MARKUP = departureWhenHtml("de", { aimed: new Date(0), delayMin: null, cancelled: false }, new Date(0)) + lineBadge("S1", "sbahn");

/**
 * What a live board writes under composed class names (`pcard__state--${kind}`, `fresh--${state}`), which no source
 * spells out: each departure state's cell and each freshness line with its icon, written by their own functions. Unread,
 * a cancelled train's colour and the freshness icon's size (an svg's 300 × 150 box) came only with the station's sheet.
 */
const BOARD_STATE_MARKUP = [
  departureStateHtml("de", { cancelled: true, live: true, noForecast: false, delayMin: null }),
  departureStateHtml("de", { cancelled: false, live: false, noForecast: false, delayMin: null }),
  departureStateHtml("de", { cancelled: false, live: true, noForecast: true, delayMin: null }),
  departureStateHtml("de", { cancelled: false, live: true, noForecast: false, delayMin: 0 }),
  departureStateHtml("de", { cancelled: false, live: true, noForecast: false, delayMin: 7 }),
  departureStateHtml("de", { cancelled: false, live: true, noForecast: false, delayMin: -2 }),
  ...(["live", "delayed", "stale", "reference"] as const).map((st) => `<p class="fresh fresh--${st}"><span class="fresh__w"></span>${freshIcon(st)}</p>`),
].join("");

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
  stateFirstTs,
  roadFirstTs,
  motorwayFirstTs,
  // the header's language menu writes the hidden flag sprite (`flagSprite`, `i18n/flags.ts`): without its rule the sprite
  // is an svg's default 300 × 150 box in the header row until the sheet applies, and the whole page moves up when it
  // does. Its markup alone, not the file: the file's SVG path data would read as class names and pull unrelated rules in
  FLAG_SPRITE_MARKUP,
] as const;

/** A subset of the site's sheet: the rules every class and element the given sources write needs. */
const subsetOf = (sources: readonly string[]): string => firstScreenCss(SITE_CSS_SOURCES.join("\n"), sourceClasses(sources, classTable(designClasses)), sourceElements(sources));

/** The subset inlined in the head of every page that has no first screen of its own below (`FIRST_SCREEN_CSS_OF`). */
export const FIRST_SCREEN_CSS = subsetOf(FIRST_SCREEN_SOURCES);

/**
 * What every page's first screen shares: the document shell, the header and what it holds (the language list, the
 * place bar and its headline, the road signs), the breadcrumb and the page head, the first block's source line
 * (`pagefirst__sources`, `design/src/sources-names.ts`: unstyled it stood at the body's 17 px until the sheet came, then
 * 13 px, and the jump links under it moved up 8 px, CLS 0.011 on the Köln place, phone lab), and the header's hidden flag sprite.
 */
export const SHELL_FIRST_SCREEN_SOURCES = [baseAstro, headerAstro, languageListAstro, placeBarAstro, placeHeadAstro, roadSignAstro, crumbsAstro, pageHeadAstro, pageHeadTs, sourcesNamesTs, FLAG_SPRITE_MARKUP] as const;

/**
 * Each lab page type's first screen: the shell's and its own layout's, with what that layout writes before the whole
 * sheet applies (its streamed first block, its first cards). One page type's head no longer carries every other type's
 * rules: the head is part of the document a phone must load before its first paint.
 */
export const FIRST_SCREEN_SOURCES_OF = {
  home: [...SHELL_FIRST_SCREEN_SOURCES, heroAstro, homeAstro],
  news: [...SHELL_FIRST_SCREEN_SOURCES, newsAstro, newsTrafficAstro],
  state: [...SHELL_FIRST_SCREEN_SOURCES, stateAstro, lateFirstAstro, stateCardsAstro, stateFirstTs],
  road: [...SHELL_FIRST_SCREEN_SOURCES, roadAstro, nextStepAstro, roadFirstTs],
  // the place page's late block (`PlaceLate.astro`) carries the "Weiter" row and the place cards' motorway rows
  // and its first block's top items can name a motorway by its shield (`lib/place-head.ts`)
  place: [...SHELL_FIRST_SCREEN_SOURCES, placeAstro, lateFirstAstro, nextStepAstro, motorwayFirstTs, placeFirstTs],
  motorway: [...SHELL_FIRST_SCREEN_SOURCES, motorwayAstro, motorwayBodyAstro, nextStepAstro, motorwayFirstTs],
  /**
   * A station page's first screen: its own cards paint before the whole sheet (it follows them, `StationPage.astro`):
   * their markup's rules, the departure rows lifted into the first block (`pcard__in`, `pcard__clock`, the line badge),
   * and the star (the first block's source names are the shell's); the live board's table (`blocks/departures.ts`: its
   * columns, `pcard__to`, `pcard__dest`, its cells' elements) for the station's own rules (`STATION_PAGE_FIRST_CSS`). Without them a row stood 17 px high until the sheet came, then 56 px,
   * and the page below moved (CLS 0.10 phone, 0.13 desktop on a slow line).
   */
  station: [...SHELL_FIRST_SCREEN_SOURCES, stationAstro, lateFirstAstro, stationMainAstro, stationAreaAstro, stationPageTs, stationFirstTs, departuresTs, DEPARTURE_ROW_MARKUP, BOARD_STATE_MARKUP, starAstro],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type FirstScreenType = keyof typeof FIRST_SCREEN_SOURCES_OF;

/**
 * A station page's own rules its first screen needs (`station-page.css`, `freshness.css`: the same subset of its own
 * sheet as of the site's), inline in its head; the whole of both comes after the first paint, ahead of the site's
 * sheet (`station-sheet.css`). All 14 KB of them stood inline before, styled against every element of the page.
 */
export const STATION_PAGE_FIRST_CSS = firstScreenCss(`${stationPageCss}\n${freshnessCss}`, sourceClasses(FIRST_SCREEN_SOURCES_OF.station, classTable(designClasses)), sourceElements(FIRST_SCREEN_SOURCES_OF.station));

/**
 * The page types whose whole sheet comes after the first paint (`lib/late-sheet.ts`). Not the home: what stands below its
 * head (the "Deutschland jetzt" band) is in a phone's first screen, and shown when the sheet came it became the largest
 * paint, after the first (lab, simulated: LCP 1057 ms on the band's summary against 977 ms FCP); the home keeps the sheet
 * preloaded and linked after its head, with its own lighter inline rules.
 */
export const LATE_SHEET_TYPES: ReadonlySet<FirstScreenType> = new Set(["news", "state", "road", "place", "motorway", "station"]);

/** Each lab page type's subset, extracted once when this module loads. */
export const FIRST_SCREEN_CSS_OF: Readonly<Record<FirstScreenType, string>> = Object.fromEntries(Object.entries(FIRST_SCREEN_SOURCES_OF).map(([k, v]) => [k, subsetOf(v)])) as Record<FirstScreenType, string>;
