/** The card of the towns at the road's exits (`listMotorwayPlaces`). */
import { esc } from "@viafrei/design";
import { type BlockRead, contextOf, lampOn, sourcesFoot } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import { mapPart } from "../../blocks/map-app.js";
import { cardHtml, freshHtml } from "../../blocks/motorway-card.js";
import { junctionAnchor } from "../../blocks/motorway-first.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { creditsOf } from "../../shared/credit-lines.js";
import { nameHtml } from "../../shared/html.js";
import { arr, isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { lampHtml } from "./ampel.js";
import { staleOf } from "./card-parts.js";
import { listMore } from "./layer-rows.js";

/** The reach a town's class takes from its exit (today's `CITY_REACH`, the API's rule): big 15 km, mid 8 km, others 3 km. */
const CITY_REACH_M = { big: 15_000, mid: 8_000, small: 3_000 } as const;

/**
 * The towns at the road's exits (`listMotorwayPlaces`), as today's card writes them: each once at its nearest exit, the
 * big and middle towns first, then the others, in the road's order; the town's page, its class, its exit (linked to its
 * route row) and how far the town lies from it, its own website, its map link and the motorways it is along with its
 * lamp; the reach rule under the list. A read that failed says so; none in reach says that.
 */
export function citiesCard(lang: Lang, road: string, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  if (r === null) return cardHtml(lang, "cities", c.cards.kind.cities, null, "", `<p class="motorway__error">${esc(c.cities.unread)}</p>`);
  const rows = arr(r.data).filter(isObj);
  if (rows.length === 0) return cardHtml(lang, "cities", c.cards.kind.cities, 0, freshHtml(lang, r, now), `<p class="pcard__note">${esc(fill(c.cities.none, { road }))}</p>`);
  const ordered = [...rows.filter((t) => t["class"] !== "small"), ...rows.filter((t) => t["class"] === "small")];
  const items = ordered.map((t) => {
    const name = typeof t["name"] === "string" ? t["name"] : "";
    const slug = typeof t["slug"] === "string" ? t["slug"] : null;
    const town = slug === null ? nameHtml(name) : `<a href="${esc(placePath(lang, slug))}" translate="no">${esc(name)}</a>`;
    const cls = t["class"] === "big" ? ` <span class="mwcity__cls mwcity__cls--big">${esc(c.cities.big)}</span>` : t["class"] === "mid" ? ` <span class="mwcity__cls">${esc(c.cities.mid)}</span>` : "";
    const j = isObj(t["exit"]) && typeof t["exit"]["id"] === "string" && typeof t["exit"]["name"] === "string" ? { id: t["exit"]["id"], name: t["exit"]["name"], number: typeof t["exit"]["number"] === "string" ? t["exit"]["number"] : null } : null;
    const exitM = typeof t["exitM"] === "number" ? t["exitM"] : null;
    const junction = j === null ? "" : `<a href="#${esc(junctionAnchor(j))}">${junctionNameHtml(lang, wholeJunction(j))}${j.number === null ? "" : ` (${nameHtml(j.number)})`}</a>`;
    const exit = j === null || exitM === null ? "" : ` · ${esc(fill(c.cities.exit, { junction: "\u0000", km: distanceText(lang, exitM) })).replace("\u0000", () => junction)}`;
    const website = typeof t["website"] === "string" ? t["website"] : null;
    const web = website === null ? "" : ` · <a href="${esc(website)}" target="_blank" rel="noopener noreferrer external" class="mw-ext" aria-label="${esc(`${c.cities.website} ${name}, ${c.cities.external}`)}">${esc(c.cities.website)}<span class="mw-ext__mark" aria-hidden="true"> ↗</span></a>`;
    const at = isObj(t["location"]) ? t["location"] : null;
    const map = at === null ? "" : mapPart(lang, at["lat"] as number, at["lon"] as number);
    const roads = arr(t["motorways"]).filter(isObj).map((m) => m["road"]).filter((x): x is string => typeof x === "string");
    const lamp = lampOn(r, t["lamp"] === "red" || t["lamp"] === "amber" || t["lamp"] === "green" ? t["lamp"] : null);
    const state = roads.length === 0 ? "" : `<span class="pcard__sub mwp-state">${esc(fill(BLOCKS_COPY[lang].place.neighbours.along, { roads: roads.join(", ") }))} · ${lampHtml(lang, lamp)}</span>`;
    const id = typeof t["ags"] === "string" ? t["ags"] : typeof t["id"] === "string" ? t["id"] : "";
    return `<li id="mw-city-${esc(id)}">${town}${cls}${exit}${web}${map}${state}</li>`;
  });
  const rule = `<p class="motorway__note">${esc(fill(c.cities.rule, { big: distanceText(lang, CITY_REACH_M.big), mid: distanceText(lang, CITY_REACH_M.mid), small: distanceText(lang, CITY_REACH_M.small) }))}</p>`;
  return cardHtml(lang, "cities", c.cards.kind.cities, rows.length, freshHtml(lang, r, now), listMore(lang, items) + rule, { foot: sourcesFoot(lang, staleOf(lang, r) + creditsOf(contextOf(lang, r))) });
}
