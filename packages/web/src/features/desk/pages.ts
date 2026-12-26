/** What each page's desktop folds, cuts, pairs with its map and moves (#1180): selectors, read by the script and by the first paint. */
import { PAGE_HEAD_COPY } from "@viafrei/design";
import { WITHOUT_ROWS } from "../../lib/card-rows.js";
import type { Lang } from "../../site/pages.js";

/** Where the dashboard begins: the stylesheet's `@media (min-width: 1024px)`. */
export const DESK_FROM_PX = 1024;

export type DeskConfig = {
  /** The sections that stand collapsed on a desktop; "" folds none. */
  readonly fold: string;
  /** The lists that show only their first rows on a desktop: a selector and how many rows it keeps. */
  readonly cap: readonly (readonly [string, number])[];
  /** The map whose marks link to the rows. */
  readonly map: string;
  /** "alle {n} anzeigen" in the page's language. */
  readonly more: string;
  /** "{x} anzeigen" in the page's language: the button of a section with no row to count, {x} its heading's words. */
  readonly named: string;
  /**
   * Blocks the desktop shows under the sticky map: each `[block, into]` is appended to `into` from 1024 px and put back in
   * its place below (a comment holds it), so the phone's order is the HTML's. The star and the ask box, which the
   * stylesheet does not show on a desktop until they stand there. A selector matching nothing moves nothing.
   */
  readonly move?: readonly (readonly [string, string])[];
};

/** The words of the buttons that open a section. */
const buttonWords = (lang: Lang): Pick<DeskConfig, "more" | "named"> => ({ more: PAGE_HEAD_COPY[lang].showAll, named: PAGE_HEAD_COPY[lang].showCounted });

/** The "Frag deine KI" box (`components/AskBox.astro`), under the sticky map of a dashboard page. */
const ASK_INTO = (map: string): readonly [string, string] => ["#desk-ask", map];

/**
 * The star of a road, place or station page (`components/Star.astro`), under the sticky map beside the ask box: on a
 * desktop it is no row of its own under the head (owner 2026-11-15, "compact desktop": the eight-screen budget). Below
 * 1024 px it stands under the head as before. Moved before the ask box, so the side column reads map, star, questions.
 */
const STAR_INTO = (map: string): readonly [string, string] => ["p.star", map];

/**
 * A road page's: every card but the closures, the jams, the DWD warnings and the fuel; the rules; the questions; the
 * assistant's examples and the Ampel's reasons cut to their first rows. What stays in view of a folded section is
 * the stylesheet's (`[data-desk="folded"] > :not(…)`: its head, its sources line, its button).
 */
export function roadDesk(lang: Lang): DeskConfig {
  return {
    fold: `:is(#mw-cards, .mwk-ref) > .mwk:not(#mwk-closures, #mwk-jams, #mwk-weather, #mwk-fuel)${WITHOUT_ROWS}, #mw-rules, .motorway-faq`,
    cap: [
      ["ul.motorway__examples", 1],
      // the Ampel's reasons are a summary: every closure and jam they name stands open in its card right below
      ["ol.ampel__why", 2],
    ],
    map: ".motorway__map",
    ...buttonWords(lang),
    move: [STAR_INTO(".motorway__map"), ASK_INTO(".motorway__map")],
  };
}

/**
 * A place's cards a desktop folds: those the server folded for the phone (`foldCard`: no row, #1176), less the roads and
 * the warnings, whose sentence ("no warning in force") must be seen beside the map. A card with rows is never one (owner
 * 2026-12-22: the first page of its data is always in view).
 */
const PLACE_FOLDED = ".place__cards > .pcard:not(#pcard-roads, #pcard-warnings):has(> .pcard__fold)";

/**
 * A place page's: the folded cards stand as their head and their own fold's summary (its FS3 sources line); the roads,
 * the DWD warnings and the fuel stand open. From 601 px the stylesheet opens each card's own fold (#1176), so on a
 * desktop the script closes it again (`data-desk="native"`), and the summary is the one fold a reader opens. Its map is the place's Ampel
 * card, sticky in the right column (`site.css`), its marks paired with their rows like a road's, its reasons cut to two.
 */
export function placeDesk(lang: Lang): DeskConfig {
  return {
    fold: PLACE_FOLDED,
    // the Ampel's reasons, as on a road: its first two, so its map stays inside the first window; each one is a link to
    // its row, and the map's marks open the card that holds it
    cap: [["#place-ampel ol.ampel__why", 2]],
    map: "#place-ampel",
    ...buttonWords(lang),
    move: [STAR_INTO("#place-ampel"), ASK_INTO("#place-ampel")],
  };
}

/**
 * A station page's (#1175 on a phone: the station's own block first and open, every card of its area folded): the same
 * on a desktop — the board and the station's live cards stand in the left column, its platforms, facilities, the places
 * around it and its connections as their head, their sources and one button; the area under them, the full width, its cards closed on their own fold (their
 * summary carries the FS3 line) except the fuel (FS-2026-11-06 FS5), its Ampel's reasons cut to two and its map behind
 * its line as on a phone. The map is the nearby-stops card, sticky in the right column beside the station: its marks are
 * the stops' links (#1043), paired with the rows.
 */
export function stationDesk(lang: Lang): DeskConfig {
  return {
    // the station's static facts (its platforms, its facilities, the places around it, its connections) stand as their
    // head, their sources and one button; the register of its sources as its head, the lines kept in view beside data
    // (FS4, `stpage__keep`) and one button (owner 2026-12-11 "Fold everything needed")
    fold: [`:is(#pcard-station-platforms, #station-facilities, #station-around, #station-connections)${WITHOUT_ROWS}`, "#station-sources", ".place__cards > .pcard:has(> .pcard__fold)"].join(", "),
    cap: [["#place-ampel ol.ampel__why", 2]],
    map: "#pcard-station-nearby",
    ...buttonWords(lang),
    move: [STAR_INTO("#pcard-station-nearby"), ASK_INTO("#pcard-station-nearby")],
  };
}

/**
 * The home's (#1180): three columns — the hero's head and the visitor's place on the left, the heat strip in the middle,
 * the connect block ("Loslegen", the box that says how to ask your AI) sticky on the right — then "Deutschland jetzt"
 * and the questions, the news, the tools, the audience and the sources under the two. The heat strip is the motorways
 * and the stations most affected now (`HOME_WORST_DESK` + `STATION_TOP_DESK`, ten each), moved out of their groups into
 * the middle column, open, by the heat script (`deskHeatScript`), not by this one. Every other national panel, every folded moment, the tools and the
 * audience are closed on their own fold, whose summary names the publishers inside (FS3); the place's cards fold as on a
 * place page; the fuel never folds (FS5) and is in neither selector. The map is the place's Ampel when there is one.
 */
export function homeDesk(lang: Lang): DeskConfig {
  return {
    fold: [
      PLACE_FOLDED,
      "#now .now__cell:has(> details.fold)",
      "#now .now__cell > section:has(> details.fold)",
      "#day .moment__lead:has(> details.fold)",
      "#day .moment__main:has(> details.fold)",
      "#tools > .wrap",
      "#audience > .wrap",
      // the register of every source, as on a phone: each fold's summary names the publishers inside it (FS3)
      "#sources .sources__grid",
      "#sources .sources__grid > div:has(> details.fold)",
    ].join(", "),
    // the day's first two moments, each with its live answer and its credit; the others wait behind "alle 9 anzeigen",
    // each whole — its question, its answer and its credit line together (FS-2026-11-06: a credit folds only WITH its data)
    cap: [
      ["#place-ampel ol.ampel__why", 2],
      ["#day .moments", 2],
    ],
    map: "#place-ampel",
    ...buttonWords(lang),
  };
}

/**
 * The connect page's (#1180): the address sticky in the right column (`.desk__side`), the guides and the examples in the
 * left. The folds a phone closes (#1179: the further examples, the further live answers, the register of every source)
 * are closed on a desktop too, each on its own fold, whose summary names the publishers inside (FS3); the guides and
 * the first questions stand open, and the first three live answers (each whole, its credit with it). No map: nothing on
 * it is paired.
 */
export function connectDesk(lang: Lang): DeskConfig {
  return {
    fold: ["#answers > .wrap", "#sources > .wrap", "#asks > .wrap"].join(", "),
    // the live answers a phone shows open: their first three, each whole with its credit line; "alle N anzeigen" the rest
    cap: [["#answers .cards", 3]],
    map: "#endpoint",
    ...buttonWords(lang),
  };
}

/** The desk pages, by the grid's modifier class (`.desk--<scope>`), each with its configuration (its selectors are the same in every language). */
export const DESK_PAGES: readonly (readonly [string, DeskConfig])[] = [
  ["home", homeDesk("de")],
  ["road", roadDesk("de")],
  ["place", placeDesk("de")],
  ["station", stationDesk("de")],
  ["connect", connectDesk("de")],
];
