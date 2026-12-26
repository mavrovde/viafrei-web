/** A further step of a station's board, asked by the fold under it (`/fragment/more?card=board`). */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../../api/cache.js";
import { readBlock } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { boardParams } from "./board-filter.js";
import { boardFold, type BoardMoreAsk, STATION_BOARD_STEPS, windowMinutesOf } from "./board-more.js";
import { stepViewOf } from "./board-view.js";
import { placeWords, sideWordsOf } from "./board-words.js";
import { departuresTable } from "./departures-table.js";
import { STATION_LIMITS } from "./rules.js";

/**
 * A board step (`/fragment/more?card=board`): the window's rows from `after` to its end, the `skip` rows at `after`
 * already shown left out, as the board's table; then the next fold while rows remain and steps are left, else the count
 * of the rest. Null when the read fails. One read of `STATION_BOARD_ROWS` on the card lane.
 */
export async function boardStep(ask: BoardMoreAsk, o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date }): Promise<string | null> {
  const side = ask.filter.side;
  const now = o.now?.() ?? new Date();
  const params = { stationId: ask.station, limit: STATION_LIMITS.board, ...boardParams(ask.filter, side, now), from: ask.after, duration_min: windowMinutesOf(ask) };
  const r = await readBlock(o.cache, ask.lang, "/v1/stations/{stationId}/departures", params, { timeoutMs: o.timeoutMs });
  const v = r === null ? null : stepViewOf(ask, r.data);
  if (v === null) return null;
  if (v.departures.length === 0) return "";
  const sw = sideWordsOf(BLOCKS_COPY[ask.lang].station.live, side);
  const table = departuresTable(ask.lang, v.departures, now, sw.col, { tableClass: "stpage__table pcard__board stlive__board", place: (d) => placeWords(ask.lang, null, d), signed: true });
  if (v.rest <= 0 || v.next === null) return table;
  const label = fill(sw.more, { n: v.rest });
  return table + (ask.steps < STATION_BOARD_STEPS ? boardFold({ ...ask, ...v.next, steps: ask.steps + 1 }, side, label) : `<p class="pcard__note">${esc(label)}</p>`);
}
