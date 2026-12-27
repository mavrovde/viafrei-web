/** The read of the board (`GET /v1/fuel/board`), kept only as long as its answer says. */
import type { ApiCache } from "../../api/cache.js";
import { API_MAX_TIMEOUT_MS, apiLangOf } from "../../api/client.js";
import type { NationalKeeper } from "../../home/national-keeper.js";
import type { Lang } from "../../site/pages.js";
import { fuelBoardOf } from "./answer.js";
import { FUEL_BOARD_PATH } from "./rules.js";
import { renderFuelBoardTile } from "./tile.js";

/**
 * The board, held while its answer allows it or read on this view, and rendered; null when the API did not answer it
 * or its answer does not hold, and the page then says the board is not available. `keeper`: the one that keeps it
 * ahead of its end (the page passes the site cache's).
 */
export async function fuelBoardFromApi(cache: ApiCache, lang: Lang, o: { readonly timeoutMs?: number; readonly keeper?: NationalKeeper | null } = {}): Promise<string | null> {
  o.keeper?.watchHeld(FUEL_BOARD_PATH, o.timeoutMs ?? API_MAX_TIMEOUT_MS);
  const answer = await cache.get<unknown>(FUEL_BOARD_PATH, undefined, { apiLang: apiLangOf(lang), ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }) });
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const b = fuelBoardOf(answer.envelope);
  return b === null ? null : renderFuelBoardTile(lang, b);
}
