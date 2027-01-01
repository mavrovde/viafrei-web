/** The cards of the everyday needs: one each. */
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { factsOf } from "../facts/facts.js";
import { factsHtml, nowHtml } from "../facts/html.js";
import { needWord } from "../facts/kind.js";
import { calledOf, placeNameHtml } from "../facts/name.js";
import { groupOf } from "../facts/table.js";
import { cardList, type CardView, cardWords, failedView, lead, type PlaceCard, placeCard } from "./card.js";
import { footOf, locationMap, ring } from "./parts.js";
import { type Need, NEEDS } from "./rules.js";
import { esc } from "@viafrei/design";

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
    const called = calledOf(x);
    // a place without a name says its kind itself
    const kind = called.name === null ? null : needWord(lang, called.kind);
    const dist = num(x["distanceM"]);
    const street = [str(x["street"]), str(x["houseNo"])].filter((t): t is string => t !== null).join(" ");
    const sub = [dist === null ? "" : esc(distanceText(lang, dist)), street === "" ? "" : nameHtml(street)].filter((t) => t !== "").join(" · ");
    const kindHtml = kind === null ? "" : `<span class="pcard__need">${esc(kind)}</span> `;
    const nameSpan = `<span class="pcard__stop">${placeNameHtml(lang, called, { street: true })}</span> `;
    // its street stands beside the distance
    const facts = { ...factsOf(x, now, groupOf(x["kind"])), address: undefined };
    return `<li>${kindHtml}${nameSpan}<span class="pcard__sub">${sub}${locationMap(lang, x["location"])}</span>${nowHtml(lang, facts, now)}${factsHtml(lang, facts, now)}</li>`;
  });
  return { state: "rows", body: lead(fill(part["widened"] === true ? c.needs.leadWide : c.needs.lead, { d })) + cardList(items, fold) + staleHtml(lang, r, now), credits: footOf(lang, r, rows) };
}

const NEED_ICON: Readonly<Record<Need, string>> = { groceries: "🛒", health: "⚕️", money: "🏧", food: "☕", lodging: "🛏️", garage: "🔧", police: "🚓", toilets: "🚻" };

/** The everyday needs' cards, one each (`NEEDS`). */
export const NEED_CARDS: readonly PlaceCard[] = NEEDS.map((need) => placeCard({ ...cardWords(need), icon: NEED_ICON[need], refresh: "byHand", asks: ["nearby"], view: ({ nearby }, c) => needCard(c.lang, need, nearby, c.now, c.fold) }));
