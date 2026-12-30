/**
 * What lies along a motorway (`listMotorwayAlong`, read twice: the messages for the head, the other parts for their cards): the
 * cards of its parts in today's order. A part the answer could not give (`unavailable`, `timeout`) says so in its card where today's page
 * does (messages, lorry); a part withheld from the key, or absent, has no card; nothing is guessed.
 */
import type { BlockRead } from "../../blocks/common.js";
import type { Lang } from "../../site/pages.js";
import { bordersCard } from "./borders.js";
import { bridgesCard } from "./bridges.js";
import { camerasCard } from "./cameras.js";
import { detoursCard, type SwitchedBlock } from "./detours.js";
import { lorryCard } from "./lorry.js";
import { messagesCard } from "./messages.js";

/** Every card the along answers give (`told`: the messages'; `r`: the other parts'), in today's order: messages, bridges, detours, borders, then the lorry networks; the cameras stand with the layers. */
export function alongCards(lang: Lang, road: string, told: BlockRead | null, r: BlockRead | null, order: ReadonlyMap<string, number>, now: Date, switched: SwitchedBlock | null = null): { readonly messages: readonly string[]; readonly lorry: string; readonly cameras: string } {
  return {
    messages: [messagesCard(lang, road, told, now), bridgesCard(lang, r, now), detoursCard(lang, r, told, now, switched), bordersCard(lang, r, now)],
    lorry: lorryCard(lang, r, order, now),
    cameras: camerasCard(lang, r, now),
  };
}
