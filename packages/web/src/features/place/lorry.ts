/** The card of the lorry parks and rest areas. */
import type { BlockRead } from "../../blocks/common.js";
import { staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { sidGateHtml } from "../../lib/sid.js";
import { objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { type CardView, cardWords, failedView, note, placeCard } from "./card.js";
import type { Point } from "./cells.js";
import { ageOf, type Row } from "./parts.js";
import { isWithheld, noSites, type Sites, siteMarks, sitesCredits, sitesHtml } from "./parking-rows.js";
import { withinRing } from "./rows.js";
import { PLACE_RINGS_M, PLACE_SHOWN } from "./rules.js";

const sitesOf = (r: BlockRead | null): Sites | null => withinRing(objs(r?.data), PLACE_SHOWN);

/** Under the list: the gate that asks for the terms of the readings withheld here (the click reads them at `at`), else that no reading is shown. */
function underList(lang: Lang, rows: readonly Row[], at: Point | null): string {
  const ids = rows.filter(isWithheld).flatMap((x) => (typeof x["id"] === "string" ? [x["id"]] : []));
  const gate = rows.some(isWithheld) ? sidGateHtml(lang, at === null ? "" : `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`, ids) : "";
  return gate === "" ? note(BLOCKS_COPY[lang].place.parking.noLive) : gate;
}

function lorryCard(lang: Lang, r: BlockRead | null, at: Point | null, now: Date, fold: boolean): CardView {
  if (!Array.isArray(r?.data)) return failedView(lang);
  const sites = sitesOf(r);
  if (sites === null) return noSites(lang, "lorry", r, PLACE_RINGS_M.lorry, now);
  return { state: "rows", body: sitesHtml(lang, "lorry", r, sites, now, fold, underList(lang, sites.rows, at)) + staleHtml(lang, r, now), credits: sitesCredits(lang, r, sites.rows, now) };
}

export const LORRY = placeCard({
  ...cardWords("lorry"),
  icon: "🚛",
  refresh: "byHand",
  asks: ["lorry"],
  view: ({ lorry, at }, c) => lorryCard(c.lang, lorry, at ?? null, c.now, c.fold),
  fresh: ({ lorry }, c) => ageOf(lorry, c),
  ringM: PLACE_RINGS_M.lorry,
  map: { rank: 4, marks: ({ lorry }, c) => (lorry === null ? [] : siteMarks(c, "lorry", lorry, sitesOf(lorry))) },
});
