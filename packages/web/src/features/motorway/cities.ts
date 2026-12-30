/** The card of the towns at the road's exits (`listMotorwayPlaces`). */
import { overviewOf } from "../../lib/sources-line.js";
import { esc } from "@viafrei/design";
import { type BlockRead, contextOf, lampOn } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import { mapPart } from "../../blocks/map-app.js";
import { cardHtml, freshHtml } from "../../blocks/motorway-card.js";
import { junctionAnchor } from "../../blocks/motorway-first.js";
import { pointOf } from "../../blocks/osm-near.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { creditsOf } from "../../shared/credit-lines.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { anyText, num, objOf, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import type { Row } from "./along-parts.js";
import { lampHtml } from "./ampel.js";
import { staleOf } from "./card-parts.js";
import type { Lamp } from "./conditions.js";
import { listMore } from "./layer-rows.js";

/** The reach a town's class takes from its exit (today's `CITY_REACH`, the API's rule): big 15 km, mid 8 km, others 3 km. */
const CITY_REACH_M = { big: 15_000, mid: 8_000, small: 3_000 } as const;

type Town = {
  /** What its row's anchor is named by. */
  readonly id: string;
  readonly name: string;
  readonly slug: string | null;
  readonly size: "big" | "mid" | null;
  readonly exit: { readonly junction: { readonly id: string; readonly name: string; readonly number: string | null }; readonly metres: number } | null;
  readonly website: string | null;
  readonly at: { readonly lat: number; readonly lon: number } | null;
  /** The motorways it is along. */
  readonly roads: readonly string[];
  readonly lamp: Lamp | null;
};
function townOf(t: Row): Town {
  const [exit, metres] = [objOf(t["exit"]), num(t["exitM"])];
  const [id, name] = [anyText(exit?.["id"]), anyText(exit?.["name"])];
  return {
    id: anyText(t["ags"]) ?? anyText(t["id"]) ?? "",
    name: anyText(t["name"]) ?? "",
    slug: anyText(t["slug"]),
    size: t["class"] === "big" || t["class"] === "mid" ? t["class"] : null,
    exit: id === null || name === null || metres === null ? null : { junction: { id, name, number: anyText(exit?.["number"]) }, metres },
    website: anyText(t["website"]),
    at: pointOf(t["location"]),
    roads: objs(t["motorways"]).flatMap((m) => anyText(m["road"]) ?? []),
    lamp: t["lamp"] === "red" || t["lamp"] === "amber" || t["lamp"] === "green" ? t["lamp"] : null,
  };
}
/** The towns, each once at its nearest exit: the big and middle ones first, then the others, in the road's order. */
export function townsAtExitsOf(data: unknown): readonly Town[] {
  const rows = objs(data);
  return [...rows.filter((t) => t["class"] !== "small"), ...rows.filter((t) => t["class"] === "small")].map(townOf);
}

/** The town's page, its class, its exit (linked to its route row) and how far it lies from it, its own website, its map link, and the motorways it is along with its lamp. */
function townHtml(lang: Lang, t: Town, lamp: Lamp | null): string {
  const c = BLOCKS_COPY[lang].mw.cities;
  const parts = [
    t.slug === null ? nameHtml(t.name) : `<a href="${esc(placePath(lang, t.slug))}" translate="no">${esc(t.name)}</a>`,
    t.size === "big" ? ` <span class="mwcity__cls mwcity__cls--big">${esc(c.big)}</span>` : t.size === "mid" ? ` <span class="mwcity__cls">${esc(c.mid)}</span>` : "",
  ];
  if (t.exit !== null) {
    const { junction: j, metres } = t.exit;
    const link = `<a href="#${esc(junctionAnchor(j))}">${junctionNameHtml(lang, wholeJunction(j))}${j.number === null ? "" : ` (${nameHtml(j.number)})`}</a>`;
    parts.push(` · ${fillHtml(c.exit, { junction: link }, { km: distanceText(lang, metres) })}`);
  }
  if (t.website !== null) parts.push(` · <a href="${esc(t.website)}" target="_blank" rel="noopener noreferrer external" class="mw-ext" aria-label="${esc(`${c.website} ${t.name}, ${c.external}`)}">${esc(c.website)}<span class="mw-ext__mark" aria-hidden="true"> ↗</span></a>`);
  parts.push(mapPart(lang, t.at?.lat, t.at?.lon));
  if (t.roads.length > 0) parts.push(`<span class="pcard__sub mwp-state">${esc(fill(BLOCKS_COPY[lang].place.neighbours.along, { roads: t.roads.join(", ") }))} · ${lampHtml(lang, lamp)}</span>`);
  return `<li id="mw-city-${esc(t.id)}">${parts.join("")}</li>`;
}

/** The card, with the reach rule under the list. A read that failed says so; none in reach says that. */
export function citiesCard(lang: Lang, road: string, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  if (r === null) return cardHtml(lang, "cities", c.cards.kind.cities, null, "", `<p class="motorway__error">${esc(c.cities.unread)}</p>`);
  const towns = townsAtExitsOf(r.data);
  if (towns.length === 0) return cardHtml(lang, "cities", c.cards.kind.cities, 0, freshHtml(lang, r, now), `<p class="pcard__note">${esc(fill(c.cities.none, { road }))}</p>`);
  const rule = `<p class="motorway__note">${esc(fill(c.cities.rule, { big: distanceText(lang, CITY_REACH_M.big), mid: distanceText(lang, CITY_REACH_M.mid), small: distanceText(lang, CITY_REACH_M.small) }))}</p>`;
  return cardHtml(lang, "cities", c.cards.kind.cities, towns.length, freshHtml(lang, r, now), listMore(lang, towns.map((t) => townHtml(lang, t, lampOn(r, t.lamp)))) + rule, { foot: overviewOf(staleOf(lang, r) + creditsOf(contextOf(lang, r))) });
}
