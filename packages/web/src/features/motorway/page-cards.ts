/** The cards of a motorway page in their order, each with its first rows and its pager's fold. */
import { esc } from "@viafrei/design";
import type { Asked } from "../../blocks/asked.js";
import { NO_CHARGING_FILTER } from "../../blocks/charging-filter-bar.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { pageCard } from "../../blocks/motorway-card-pager.js";
import { layoutCardsHtml } from "../../blocks/motorway-card.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { alongCards } from "./along.js";
import { chargingCard } from "./charging.js";
import { citiesCard } from "./cities.js";
import { crossingsCard } from "./crossings.js";
import type { SwitchedBlock } from "./detours.js";
import { fuelCard } from "./fuel.js";
import { cardRetryOf, type MotorwayPageView, type PageParts } from "./page-parts.js";
import { parkingCard } from "./parking.js";
import { EXIT_REACH_M, type NearCards } from "./near-exit.js";
import { switchedOf } from "./reports.js";
import { speedCard } from "./speed.js";
import { roadWeatherCard, weatherCard } from "./weather.js";

/**
 * The lists under their own heading, laid out as today's page lays them (`layoutCardsHtml`: the grid `#mw-cards` in the
 * tier order, the empty cards in the quiet line `#mw-quiet`); nothing when no card stands.
 */
export function listsHtml(lang: Lang, road: string, cards: readonly string[], checkedAt: Date | null, now: Date): string {
  const laid = layoutCardsHtml(lang, cards, checkedAt, now);
  if (laid.html === "") return "";
  return `<h2 class="motorway__h2" id="mw-lists">${esc(fill(BLOCKS_COPY[lang].mw.page.listsHead, { road: "\u0000" })).replace("\u0000", () => nameHtml(road))}</h2>${laid.html}`;
}

/** The digest's layers (`LAYER_IDS`) and the cards each one holds. */
const LAYER_OF_CARD = { live: "events", crossings: "events", messages: "events", lorry: "events", weather: "weather", roadWeather: "weather", parking: "parking", charging: "charging", cameras: "cameras" } as const;

function parkingCardOf(p: PageParts): string {
  return parkingCard(p.lang, p.road, p.parking, p.carParks, p.junctions ?? [], p.now, p.view.you, cardRetryOf(p, "parking"));
}

function chargingCardOf(p: PageParts): string {
  const { you } = p.view;
  const bar = you === null ? (p.reads.chargingBar ?? { filter: NO_CHARGING_FILTER, circle: null }) : undefined;
  const wholeRoad = p.exit === null && p.stretch === null;
  return chargingCard(p.lang, p.charging, p.now, you, bar, cardRetryOf(p, "charging"), wholeRoad ? (p.junctions ?? []) : null);
}

/** The operator's switched strategies are the whole road's: an exit, a stretch, a direction or a position cannot tell whether one is in it. */
function pageStrategiesOf(p: PageParts): SwitchedBlock | null {
  const wholeRoad = p.view.you === null && p.exit === null && p.stretch === null && (p.view.chosen === null || p.view.chosen.dir === null);
  return wholeRoad && !p.cond.stale ? switchedOf(p.lang, p.cond, p.now) : null;
}

/** Whether the page shows a card: a layer the address left out (`f=1` without it) leaves its cards out. */
export const showsCard = (view: MotorwayPageView, card: keyof typeof LAYER_OF_CARD): boolean => view.layers === null || view.layers.has(LAYER_OF_CARD[card]);

/** A card of an exit page: under its head that its rows are "within 25 km", where each of them is; none without a row (`near-exit.ts`). */
function nearCard(lang: Lang, near: NearCards, card: string): string {
  const holds = near[/ id="mwk-([a-z]+)"/u.exec(card)?.[1] ?? ""];
  if (holds === undefined) return card;
  return holds === "none" ? "" : card.replace("</header>", () => `</header><p class="motorway__note">${esc(fill(BLOCKS_COPY[lang].place.ring, { d: distanceText(lang, EXIT_REACH_M) }))}</p>`);
}

/** The page's cards, each with its first rows and its pager's fold (#1061); `live`: the reports' cards. */
export function pageCardsOf(p: PageParts, live: readonly string[]): readonly string[] {
  const { lang, road, now, reads, view } = p;
  const order = new Map((p.junctions ?? []).map((j, k) => [j.id, k]));
  // beside old conditions no card of the along answers stands, as if they had not been asked
  const held = (r: Asked): Asked => (p.cond.stale ? undefined : r);
  const by = alongCards(lang, road, held(reads.messages), held(reads.along), order, now, pageStrategiesOf(p));
  const when = (card: keyof typeof LAYER_OF_CARD, cards: () => readonly string[]): readonly string[] => (showsCard(view, card) ? cards() : []);
  // the cards placed along the road's course; the cards of no layer stay
  const coursed = (): readonly string[] => [
    ...when("parking", () => [parkingCardOf(p)]),
    ...when("charging", () => [chargingCardOf(p)]),
    ...when("cameras", () => [by.cameras]),
    fuelCard(lang),
    citiesCard(lang, road, reads.places, now),
    // undefined: not asked; null: asked, and the read failed
    reads.speed === undefined ? "" : speedCard(lang, reads.speed, now),
  ];
  const cards = [
    ...when("live", () => live),
    ...when("crossings", () => [crossingsCard(lang, road, p.crossings, now, p.stretch !== null, p.junctions)]),
    ...when("messages", () => by.messages),
    ...when("lorry", () => [by.lorry]),
    ...when("weather", () => [weatherCard(lang, reads.weather, now)]),
    ...when("roadWeather", () => [roadWeatherCard(lang, reads.roadWeather, now)]),
    ...(p.noCourse ? [] : coursed()),
  ];
  const all = p.exit === null ? cards : cards.map((x) => nearCard(lang, p.near, x));
  // a page with no steps (a stretch, a position: the around block's) holds every row and folds those after the first
  // page in place
  const { paging } = view;
  return all.map((x) => (paging === null || view.you !== null ? pageCard(x, { lang, road, exit: null, open: null }, Infinity) : pageCard(x, paging)));
}
