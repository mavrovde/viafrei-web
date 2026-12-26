/** The card of the facilities DB's register states. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { pagedRows } from "../../lib/card-rows.js";
import type { Lang } from "../../site/pages.js";
import { sectionFoot } from "./card-parts.js";
import { factsOf, headerOf, type StationSections } from "./sections.js";

const FLAG_SYM: Readonly<Record<string, string>> = {
  has_public_facilities: "🚻", has_locker_system: "🧳", has_db_lounge: "🛋️", has_wifi: "📶", has_travel_center: "🎫", has_lost_and_found: "🔎", has_railway_mission: "🤝",
  has_travel_necessities: "🛒", has_parking: "🅿️", has_bicycle_parking: "🚲", has_taxi_rank: "🚕", has_car_rental: "🚗", has_local_public_transport: "🚌",
};

/** The facilities DB's register states (`parking_charging.facilities.flags`), with the stepless access word first; none for a stop it does not hold. */
export function facilitiesHtml(lang: Lang, page: BlockRead, s: StationSections): string {
  if (headerOf(s).stationNo === null) return "";
  const c = BLOCKS_COPY[lang].station.facilities;
  const facts = factsOf(lang, s);
  const flags = c.flags as Readonly<Record<string, string>>;
  const items = [
    ...(facts.stepless === null ? [] : [`<li><span class="stpage__sym" aria-hidden="true">♿</span>${esc(c.stepless[facts.stepless])}</li>`]),
    ...facts.amenities.filter((f) => f in flags).map((f) => `<li><span class="stpage__sym" aria-hidden="true">${FLAG_SYM[f] ?? "▪"}</span>${esc(flags[f] ?? f)}</li>`),
  ];
  const body = items.length === 0 ? `<p class="stpage__lead">${esc(c.none)}</p>` : pagedRows(lang, items, '<ul class="stpage__flags">');
  const foot = sectionFoot(lang, page, s["header"]);
  return `<section class="pcard stpage__card" id="station-facilities" aria-labelledby="station-facilities-h"><h2 class="pcard__title" id="station-facilities-h">${esc(c.title)}</h2>${body}${foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`}</section>`;
}
