/** The cards of the everyday needs: one each. */
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { factsOf } from "../facts/facts.js";
import { factsHtml, nowHtml } from "../facts/html.js";
import { groupOf } from "../facts/table.js";
import { cardList, type CardView, cardWords, failedView, lead, type PlaceCard, placeCard } from "./card.js";
import { footOf, locationMap, ring } from "./parts.js";
import { type Need, NEEDS } from "./rules.js";
import { esc } from "@viafrei/design";

type NeedKind = keyof (typeof BLOCKS_COPY)["de"]["place"]["needs"]["kind"];

/** OpenStreetMap's kind (`amenity=fast_food`) as the main app's need word key (`fastFood`). */
function needKind(kind: string | null): NeedKind | null {
  const v = kind?.split("=").pop() ?? "";
  const special: Readonly<Record<string, string>> = { doctors: "doctor", post_office: "post", guest_house: "guestHouse", car_repair: "carRepair", car_wash: "carWash", fast_food: "fastFood" };
  // every word of the list with an underscore is in `special`; any other is a single word or none of the list's
  const key = special[v] ?? v;
  return key in BLOCKS_COPY.de.place.needs.kind ? (key as NeedKind) : null;
}

/** One everyday need's card: the nearest places of that need in its radius (widened where few are near), per OSM. */
function needCard(lang: Lang, need: Need, r: BlockRead | null, now: Date, fold = false): CardView {
  const c = BLOCKS_COPY[lang].place;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["needs"])) return failedView(lang);
  const part = r.data["needs"].filter(isObj).find((x) => x["need"] === need);
  if (part === undefined || !Array.isArray(part["places"])) return failedView(lang);
  const d = ring(lang, num(part["radiusM"]) ?? 0);
  const rows = part["places"].filter(isObj);
  if (rows.length === 0) return { state: "none", body: lead(fill(c.needs.none[need], { d })) + staleHtml(lang, r, now), credits: footOf(lang, r, rows) };
  const items = rows.map((x) => {
    const k = needKind(str(x["kind"]));
    const name = str(x["name"]);
    const dist = num(x["distanceM"]);
    const street = [str(x["street"]), str(x["houseNo"])].filter((t): t is string => t !== null).join(" ");
    const sub = [dist === null ? "" : esc(distanceText(lang, dist)), street === "" ? "" : nameHtml(street)].filter((t) => t !== "").join(" · ");
    const kindHtml = k === null ? "" : `<span class="pcard__need">${esc(c.needs.kind[k])}</span> `;
    const nameSpan = name === null ? "" : `<span class="pcard__stop">${nameHtml(name)}</span> `;
    // its street stands beside the distance
    const facts = { ...factsOf(x, now, groupOf(x["kind"])), address: undefined };
    return `<li>${kindHtml}${nameSpan}<span class="pcard__sub">${sub}${locationMap(lang, x["location"])}</span>${nowHtml(lang, facts, now)}${factsHtml(lang, facts, now)}</li>`;
  });
  return { state: "rows", body: lead(fill(part["widened"] === true ? c.needs.leadWide : c.needs.lead, { d })) + cardList(items, fold) + staleHtml(lang, r, now), credits: footOf(lang, r, rows) };
}

const NEED_ICON: Readonly<Record<Need, string>> = { groceries: "🛒", health: "⚕️", money: "🏧", food: "☕", lodging: "🛏️", garage: "🔧", police: "🚓", toilets: "🚻" };

/** The everyday needs' cards, one each (`NEEDS`). */
export const NEED_CARDS: readonly PlaceCard[] = NEEDS.map((need) => placeCard({ ...cardWords(need), icon: NEED_ICON[need], refresh: "byHand", asks: ["nearby"], view: ({ nearby }, c) => needCard(c.lang, need, nearby, c.now, c.fold) }));
