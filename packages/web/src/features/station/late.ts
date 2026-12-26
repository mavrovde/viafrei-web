/**
 * What a station page writes once its card reads answered (`resolveStationPageStreamed`'s `cards`), after its head and
 * H1 have left: the first block for under the H1, the fragment, the place cards, and which of the page's scripts the
 * cards need.
 */
import { jumpItem, raw } from "@viafrei/design";
import { carriesDeparturesFold } from "../../lib/card-more.js";
import { carriesRefresh } from "../../lib/card-refresh.js";
import { needsChargingSubmit } from "../../lib/charging-filter.js";
import { iconSprite } from "../../lib/motorway-icons.js";
import type { ObjectArea } from "../../lib/object-area.js";
import { liftPlaceFirst } from "../../lib/place-head.js";
import { stationHeadOf } from "./name.js";
import type { StationCards } from "./resolve.js";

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

/**
 * #1175: the block's link to the parking card, which stands in the place cards' fragment and not in the block's: only
 * when that fragment holds one, under its own title.
 */
export function withParkingJump(first: string | null, area: string | null): string | null {
  if (first === null || area === null) return first;
  const title = /id="pcard-parking-t"[^>]*>(?:<span[^>]*>[^<]*<\/span>)?\s*([^<]+)</u.exec(area)?.[1]?.trim();
  if (title === undefined || title === "") return first;
  return first.replace("</ul></nav>", () => `${jumpItem({ target: "pcard-parking", label: raw(title), count: null })}</ul></nav>`);
}
