/**
 * The fuel page's tile with the national station board, written by the site from viafrei-api's `GET /v1/fuel/board`
 * (`getFuelBoard`, the site's key only, `private, no-store`): the shape and the words the
 * main app's digest rendered it with (`presentation/tiles.ts` `fuelTile(…, "board")`, `renderFuelBoard`), so the page
 * means what it meant. `test/fuel-board-parity.test.ts` renders the pinned digest over the same answer and holds the two
 * equal.
 *
 * The board is held only as the API's answer says (`ANSWER_HELD`, owner 2026-12-11, the data steward's FB8 amended):
 * the one latest copy for its max-age minus its Age, kept ahead of its end by the keeper (`home/national-keeper.ts`
 * `watchHeld`); under no-store (the API since 2026-12-08) it is read on every view and never kept. A held copy is the
 * API's answer unchanged: its `generatedAt`, every row's `observedAt` and `current` as they came.
 *
 * What the data steward's rulings attach to the board arrives in the answer (its structured lines in `meta.credits`,
 * the MTS-K note in `meta.notes.purpose`), and no price stands without it:
 *  - the Tankerkönig line, linked, with the MTS-K purpose note in the SAME element (R6): an answer without the ruling's
 *    line and note verbatim (`rulingLinesOf`) renders nothing, and the page says the board is not available;
 *  - the BKG line the Länder are derived from, with exactly the links its licensor prescribes ("BKG",
 *    "dl-de/by-2-0", the register's `parts`): no BKG line, no board (the summary alone, as the digest did);
 *  - every row's observation time, and no "current" for the held window: each count names the window it was taken
 *    over.
 *
 * The summary (cheapest and median per grade, the sample and its window, the qualifier) is the answer's `summary`; a
 * cheapest price's station is named with its town, linked to the town's page at its fuel card when the answer gives the
 * town's slug.
 */
import { esc, raw, tileNote, tileShell, type RenderedState } from "@viafrei/design";
import { CLARITY_STOP_CLASS } from "../../analytics/clarity.js";
import { tt, type TileKey } from "../../home/copy.js";
import { duration } from "../../shared/moments.js";
import type { Lang } from "../../site/pages.js";
import { boardCredits } from "./credits.js";
import { boardHtml, boardShown } from "./lands.js";
import { isQuiet, pill } from "./seen.js";
import { summaryHtml } from "./summary-html.js";
import { summaryView } from "./summary.js";
import type { FuelBoard } from "./types.js";

const NOTE_KEY: Readonly<Record<Exclude<RenderedState, "ok">, TileKey>> = { stale: "tile.staleNote", empty: "tile.emptyNote", error: "tile.errorNote" };

/** The sentence under the title: what was asked when nothing at all is shown, else what the state means; "" when all is well. */
function noteText(lang: Lang, b: FuelBoard, state: RenderedState, nothing: boolean): string {
  if (nothing) return tt(lang, "fuel.asked", { w: duration(lang, b.windowSeconds) });
  return state === "ok" ? "" : tt(lang, NOTE_KEY[state]);
}

/**
 * The fuel page's tile from the answer: the summary, the board and the credits. Null when the answer does not carry the
 * prices' line and note (no price without them).
 */
export function renderFuelBoardTile(lang: Lang, b: FuelBoard): string | null {
  const credits = boardCredits(lang, b.meta);
  if (credits === null) return null;
  const now = new Date(Date.parse(b.meta.generatedAt));
  const summary = summaryView(b.summary, now);
  // each station's Land is derived from the BKG's register: without its line, no board
  const shown = isQuiet(summary.state) && credits.lands ? boardShown(b, now) : summary;
  const note = noteText(lang, b, shown.state, summary.state === "empty" && !credits.lands);
  return tileShell({
    id: "fuel",
    state: shown.state,
    title: raw(esc(tt(lang, "fuel.heading"))),
    pill: pill(lang, shown),
    note: raw(note === "" ? "" : tileNote(raw(esc(note)))),
    body: raw(summaryHtml(lang, summary, now) + (credits.lands ? boardHtml(lang, b, now) : "")),
    credits: [raw(credits.html)],
    marker: CLARITY_STOP_CLASS,
  });
}
