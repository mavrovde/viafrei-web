/** The board itself: every Land with its count and its cheapest stations, each price with the time it was refreshed. */
import { esc } from "@viafrei/design";
import { tt } from "../../home/copy.js";
import { duration, intl } from "../../shared/moments.js";
import { olderPricesText, refreshedHtml } from "../../shared/refreshed.js";
import type { Lang } from "../../site/pages.js";
import { BOARD_GRADES, FUEL_BOARD_PER_LAND } from "./rules.js";
import { newestSeen, seenOf, type Shown } from "./seen.js";
import type { BoardLand, BoardStation, FuelBoard } from "./types.js";
import { stationHtml } from "./where.js";
import { gradeOf, landName, priceText, unitOf } from "./words.js";

/** The board's own state, asked when the summary has nothing to show: empty with no station at all, ok when one is fresh, else stale. */
export function boardShown(b: FuelBoard, now: Date): Shown {
  const stations = b.lands.flatMap((l) => l.stations).map((st) => ({ st, seen: seenOf(st.observedAt, now) }));
  const seen = newestSeen(stations.map((x) => x.seen));
  if (stations.length === 0 && b.unplacedCount === 0) return { state: "empty", seen };
  return { state: stations.some((x) => x.st.current && !x.seen.stale) ? "ok" : "stale", seen };
}

const priceHtml = (lang: Lang, g: (typeof BOARD_GRADES)[number], price: string): string =>
  `<span class="fuel-board__price"><span class="fuel-board__grade">${esc(gradeOf(lang, g.code))}</span> <span class="num">${esc(priceText(lang, price))}</span> <span class="fuel-board__unit">${esc(unitOf(lang, g.unit))}</span></span>`;

function stationRow(lang: Lang, st: BoardStation, now: Date): string {
  const seen = seenOf(st.observedAt, now);
  const prices = BOARD_GRADES.flatMap((g) => {
    const p = st.prices[g.code];
    return p === null ? [] : [priceHtml(lang, g, p)];
  }).join(" ");
  const when = `<span class="fuel-board__seen">${refreshedHtml(lang, seen.at, now)}</span>`;
  return (
    `<li class="fuel-board__station${seen.stale || !st.current ? " fuel-board__station--older" : ""}">` +
    stationHtml(lang, st, "fuel-board__where") +
    `<p class="fuel-board__prices">${prices} · ${when}</p></li>`
  );
}

function landRow(lang: Lang, l: BoardLand, window: string, now: Date): string {
  const count = l.heldCount === 0 ? tt(lang, "fuel.board.none", { w: window }) : tt(lang, "fuel.board.landCount", { n: intl(lang, l.heldCount), w: window });
  return (
    `<li class="fuel-board__land${l.heldCount === 0 ? " fuel-board__land--none" : ""}">` +
    `<p class="fuel-board__land-head"><span class="fuel-board__land-name">${esc(landName(lang, l))}</span> <span class="fuel-board__land-count">${esc(count)}</span></p>` +
    (l.stations.length === 0 ? "" : `<ul class="fuel-board__stations">${l.stations.map((st) => stationRow(lang, st, now)).join("")}</ul>`) +
    `</li>`
  );
}

export function boardHtml(lang: Lang, b: FuelBoard, now: Date): string {
  const withPrice = b.lands.filter((l) => l.heldCount > 0).length;
  const held = b.lands.reduce((n, l) => n + l.heldCount, 0);
  // each count names the window it was taken over: none is called current
  const window = duration(lang, b.heldSeconds);
  const unplaced = b.unplacedCount === 0 ? "" : `<p class="tile__sub fuel-board__unplaced">${esc(tt(lang, "fuel.board.unplaced", { n: intl(lang, b.unplacedCount), w: window }))}</p>`;
  const older = olderPricesText(lang, b.lands.flatMap((l) => l.stations));
  return (
    `<div class="fuel-board">` +
    `<p class="fuel-board__summary">${esc(tt(lang, "fuel.board.summary", { n: intl(lang, held), l: withPrice, w: window }))}</p>` +
    `<ul class="fuel-board__lands">${b.lands.map((l) => landRow(lang, l, window, now)).join("")}</ul>` +
    (older === null ? "" : `<p class="tile__sub">${esc(older)}</p>`) +
    unplaced +
    `<p class="tile__sub fuel-board__note">${esc(tt(lang, "fuel.board.note", { k: FUEL_BOARD_PER_LAND, grade: gradeOf(lang, "e10"), w: duration(lang, b.windowSeconds) }))}</p>` +
    `</div>`
  );
}
