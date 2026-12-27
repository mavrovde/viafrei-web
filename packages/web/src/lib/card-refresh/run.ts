/**
 * The refresh script (#939): every card of a page refreshed in place, by its ↻ and by itself (`refresh.ts`), the parts a
 * page's deadline cut off filled in (`fill.ts`), the charging filter and the station board applied without a new page
 * (`charging.ts`, `board.ts`, `tabs.ts`). It holds no cadence of its own (a card carries it, `data-refresh`), stores
 * nothing and sends nothing but these asks of this origin. What it decides is `rules.ts`, values with tests of their own.
 *
 * The build joins the modules into one function of `Limits` (`scripts/inline-min.ts`), printed by `lib/card-refresh.ts`.
 * No syntax newer than ES2019 is in it: a browser that ran the script before still does.
 */
import { startBoard } from "./board.js";
import type { Limits } from "./card.js";
import { startCharging } from "./charging.js";
import { startFill } from "./fill.js";
import { scan, startRefresh } from "./refresh.js";
import { showTabs } from "./tabs.js";

export function refreshCards(limits: Limits): void {
  startRefresh(limits);
  void startFill();
  startCharging();
  startBoard();
  document.addEventListener("vf:loaded", showTabs);
  showTabs();
  document.addEventListener("vf:loaded", scan);
  scan();
}
