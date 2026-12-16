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
import sourcesNamesTs from "../../../design/src/sources-names.ts?raw";
import starAstro from "../components/Star.astro?raw";
import { classTable, firstScreenCss, sourceClasses, sourceElements } from "../lib/first-screen-css.js";
import { departureWhenHtml, lineBadge } from "../blocks/departures.js";

/** The site's whole stylesheet, in the order Base.astro imports it. */
/** The one element of `flagSprite()` the first screen must style: its hidden sprite. */
const FLAG_SPRITE_MARKUP = `<svg class="flag-sprite">`;
/**
 * A departure row as a station's first block lifts it (its countdown, its clock, its line badge), written by the
 * functions that write it: the markup, not `blocks/departures.ts`, whose other cards' class names would pull their rules in.
 */
const DEPARTURE_ROW_MARKUP = departureWhenHtml("de", { aimed: new Date(0), delayMin: null, cancelled: false }, new Date(0)) + lineBadge("S1", "sbahn");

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

/** The subset inlined in every page's head. */
export const FIRST_SCREEN_CSS = firstScreenCss(SITE_CSS_SOURCES.join("\n"), sourceClasses(FIRST_SCREEN_SOURCES, classTable(designClasses)), sourceElements(FIRST_SCREEN_SOURCES));

/**
 * A station page's first screen: the shell's, and the station's own cards, which paint before the whole sheet (it
 * follows them, `StationPage.astro`): their markup's rules, the departure rows lifted into the first block
 * (`pcard__in`, `pcard__clock`, the line badge), the first block's source names and the star. Without them a row stood
 * 17 px high until the sheet came, then 56 px, and the page below moved (CLS 0.10 phone, 0.13 desktop on a slow line).
 * Inlined in the station page's head only, in place of the shell's subset: every other page keeps its weight.
 */
export const STATION_FIRST_SCREEN_SOURCES = [...FIRST_SCREEN_SOURCES, stationPageTs, stationFirstTs, DEPARTURE_ROW_MARKUP, sourcesNamesTs, starAstro] as const;
export const STATION_FIRST_SCREEN_CSS = firstScreenCss(SITE_CSS_SOURCES.join("\n"), sourceClasses(STATION_FIRST_SCREEN_SOURCES, classTable(designClasses)), sourceElements(STATION_FIRST_SCREEN_SOURCES));
