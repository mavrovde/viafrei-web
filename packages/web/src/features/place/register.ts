/**
 * The register of a place's cards, in the order they stand on the page (the Ampel stands above them). A new card is its
 * module, its name in `names.ts` and one entry here: what is read, refreshed and opened further follows from the entry.
 */
import { STATIONS } from "../../blocks/place-cards.js";
import { CHARGING } from "./charging.js";
import { FUEL } from "./fuel.js";
import { LORRY } from "./lorry.js";
import { MOTORWAYS } from "./motorways.js";
import { NEED_CARDS } from "./needs.js";
import { NEIGHBOURS } from "./neighbours.js";
import { PARKING } from "./parking.js";
import { ROADS } from "./roads.js";
import { SPEED } from "./speed.js";
import { WARNINGS } from "./warnings.js";
import type { PlaceCard } from "./card.js";

/** Asked when a page is written, never while the modules load: some of the cards' modules still import each other in a circle. */
export const placeCards = (): readonly PlaceCard[] => [WARNINGS, STATIONS, FUEL, PARKING, ROADS, MOTORWAYS, LORRY, CHARGING, ...NEED_CARDS, NEIGHBOURS, SPEED];
