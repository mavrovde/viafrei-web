/** The fuel cards: a question each, answered live. */
import type { MessageKey } from "../../i18n/index.js";
import type { LiveExample, LiveFuelKey } from "./types.js";

/** A fuel card (v1.8.2): its question, answered LIVE (owner decision 2026-12-02, `blocks/example-fuel.ts`); no recorded figure or name. */
const fuelCard = (key: LiveFuelKey, question: MessageKey): LiveExample => ({
  key,
  domain: "fuel",
  added: "v1.8.2",
  tool: "find_cheapest_fuel",
  sign: "fuel",
  question,
  credits: ["tankerkoenig"],
  names: {},
  values: {},
});

export const FUEL_CARDS: readonly LiveExample[] = [
  fuelCard("fuelcity", "connectPage.live.fuelcity.q"),
  fuelCard("fuelroad", "connectPage.live.fuelroad.q"),
  fuelCard("fuelland", "connectPage.live.fuelland.q"),
];
