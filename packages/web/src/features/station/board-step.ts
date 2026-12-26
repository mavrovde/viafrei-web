/** A further step of a station's board, asked by the fold under it (`/fragment/more?card=board`). */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../../api/cache.js";
import { readBlock } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isObj } from "../../shared/json.js";
import { boardParams } from "./board-filter.js";
import { boardFold, type BoardMoreAsk, instantOf, nextOf, STATION_BOARD_STEPS, windowMinutesOf } from "./board-more.js";
import { matchedOf, placeWords, sideWordsOf } from "./board-words.js";
import { departuresOf } from "./departures.js";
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
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["departures"])) return null;
  const sw = sideWordsOf(BLOCKS_COPY[ask.lang].station.live, side);
  const answered = r.data["departures"].filter(isObj);
  // the window's own rows (the read's minutes are whole, its end may pass the window's by under one)
  const inWindow = answered.filter((x) => {
    const t = typeof x["plannedAt"] === "string" ? instantOf(x["plannedAt"]) : null;
    return t !== null && t <= ask.until;
  });
  let skipped = 0;
  const rows = inWindow.filter((x) => {
    if (skipped < ask.skip && instantOf(String(x["plannedAt"])) === ask.after) {
      skipped++;
      return false;
    }
    return true;
  });
  if (rows.length === 0) return "";
  const deps = departuresOf(side === "arr" ? rows.map((x) => ({ ...x, destination: x["origin"] ?? null })) : rows);
  const table = departuresTable(ask.lang, deps, now, sw.col, { tableClass: "stpage__table pcard__board stlive__board", place: (d) => placeWords(ask.lang, null, d), signed: true });
  // the rows the window still holds past this read: its count less the rows at `after` shown before and the rows read
  const rest = matchedOf(r.data, answered.length) - skipped - rows.length;
  const next = nextOf(inWindow);
  if (rest <= 0 || next === null || answered.length > inWindow.length) return table;
  const label = fill(sw.more, { n: rest });
  return table + (ask.steps < STATION_BOARD_STEPS ? boardFold({ ...ask, after: next.after, skip: next.skip, steps: ask.steps + 1 }, side, label) : `<p class="pcard__note">${esc(label)}</p>`);
}
