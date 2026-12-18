/**
 * What a station page writes once its card reads answered (`resolveStationPageStreamed`'s `cards`), after its head and
 * H1 have left: the first block for under the H1, the fragment, the place cards, and which of the page's scripts the
 * cards need. The same rules the layout applied to the whole page before it streamed (#1042, #1081, #1084, 2.4.4, 2.4.6).
 */
import type { StationCards } from "./station-page.js";
import type { ObjectArea } from "./object-area.js";
import { stationHeadOf, withParkingJump } from "./station-head.js";
import { liftPlaceFirst } from "./place-head.js";
import { carriesRefresh } from "./card-refresh.js";
import { carriesDeparturesFold } from "./card-more.js";
import { needsChargingSubmit } from "./charging-filter.js";
import { iconSprite } from "./motorway-icons.js";

export type StationLate = {
  readonly first: string | null;
  /** The fragment without its name line and its first block. */
  readonly html: string;
  readonly area: ObjectArea;
  readonly refreshes: boolean;
  readonly fold: boolean;
  readonly evSubmit: boolean;
  readonly hasAges: boolean;
  readonly sprite: string;
};

export function stationLateOf(c: StationCards): StationLate {
  const whole = stationHeadOf(c.html);
  // #1175: the status block stands under the H1; the page's sentence goes to the end and the description
  const lifted = liftPlaceFirst(whole.html);
  const html = lifted.html;
  const area = c.area;
  // #1042: the live cards refresh in place; the board's filter is a GET form applied on change by the same script; #1084:
  // and so do the place cards of its position; 2.4.6: and a part in its loading state is filled by it
  const refreshes = c.loading.any || carriesRefresh(html) || html.includes('<form class="stlive__filter"') || (area.kind === "ok" && carriesRefresh(area.html));
  return {
    first: withParkingJump(lifted.first, area.kind === "ok" ? area.html : null),
    html,
    area,
    refreshes,
    fold: carriesDeparturesFold(c.html),
    // 2.4.4 review B2: the charging filter sends itself on change — through the refresh script when the page carries it, else alone
    evSubmit: needsChargingSubmit({ refresh: refreshes, html, swaps: false }),
    hasAges: html.includes('class="fresh__age"') || (area.kind === "ok" && area.html.includes('class="fresh__age"')),
    sprite: iconSprite(html + (area.kind === "ok" ? area.html : "")),
  };
}
