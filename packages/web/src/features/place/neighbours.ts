/** The card of the neighbouring towns. */
import { type BlockRead, lampOn, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { SETTINGS } from "../../lib/settings.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, str } from "../../shared/json.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { isPlaceSlug, placePath } from "../../site/places.js";
import { cardList, type CardView, cardWords, failedView, lead, note, placeCard } from "./card.js";
import { footOf, isLamp, type Lamp, lampHtml, ring } from "./parts.js";
import { esc } from "@viafrei/design";

/** The reach a town's motorways are read within, by its size (today's site's `CITY_REACH`): a Großstadt's, a Mittelstadt's, any other's. */
export const MOTORWAY_REACH_M = { large: SETTINGS.motorwayReachLargeM, mid: SETTINGS.motorwayReachMidM, small: SETTINGS.motorwayReachSmallM } as const;

export function motorwayReachM(population: number | null): number {
  if (population !== null && population >= 100_000) return MOTORWAY_REACH_M.large;
  return population !== null && population >= 20_000 ? MOTORWAY_REACH_M.mid : MOTORWAY_REACH_M.small;
}

/**
 * A neighbour's state line (today's `placeStateHtml`): its motorways and their worst lamp, or that none is within its
 * reach. `roads` null (its motorways were not read): no line, never "no motorway" (today's `neighboursPiece`).
 */
function neighbourState(lang: Lang, roads: readonly string[] | null, lamp: Lamp | null, population: number | null): string {
  const n = BLOCKS_COPY[lang].place.neighbours;
  if (roads === null) return "";
  if (roads.length === 0) return `<span class="pcard__sub mwp-state">${esc(fill(n.alongNone, { d: distanceText(lang, motorwayReachM(population)) }))}</span>`;
  const links = roads.map((x) => `<a href="${esc(motorwayPath(lang, x))}" translate="no">${esc(x)}</a>`).join(", ");
  return `<span class="pcard__sub mwp-state">${esc(fill(n.along, { roads: "\u0000" })).replace("\u0000", () => links)} · ${lampHtml(lang, lamp)}</span>`;
}

/** A neighbour's motorways; null when the answer holds no list of them (they were not read). */
function roadsOf(t: Readonly<Record<string, unknown>>): string[] | null {
  const m = t["motorways"];
  if (!Array.isArray(m)) return null;
  return m
    .filter(isObj)
    .map((x) => str(x["road"]))
    .filter((x): x is string => x !== null && /^A\d{1,3}$/u.test(x));
}

/** How many neighbouring towns a place page names in its first block (`WEB_PLACE_FIRST_TOWNS`). */
const FIRST_TOWNS = SETTINGS.placeFirstTowns;

/** A neighbour's name, linked to its page where it has one. */
function townHtml(lang: Lang, t: Readonly<Record<string, unknown>>): string {
  const name = str(t["name"]) ?? "";
  const slug = str(t["slug"]);
  return slug !== null && isPlaceSlug(slug) ? `<a href="${esc(placePath(lang, slug))}" translate="no">${esc(name)}</a>` : nameHtml(name);
}

/**
 * The line of a place page's first block that says where the place lies (viafrei-web#358): its nearest neighbours, linked,
 * each with its distance. Nothing without one: the card below says why.
 */
export function nearTownsHtml(lang: Lang, r: BlockRead | null): string {
  const near = (r !== null && Array.isArray(r.data) ? r.data.filter(isObj) : [])
    .flatMap((t) => (num(t["distanceM"]) === null ? [] : [{ t, m: num(t["distanceM"]) ?? 0 }]))
    .sort((a, b) => a.m - b.m)
    .slice(0, FIRST_TOWNS);
  if (near.length === 0) return "";
  return `<p class="pagefirst__towns">${esc(BLOCKS_COPY[lang].place.title.neighbours)}: ${near.map(({ t, m }) => `${townHtml(lang, t)} ${esc(distanceText(lang, m))}`).join(", ")}</p>`;
}

/** The neighbouring towns, each with its motorways and its lamp there (`listNeighbouringPlaces`). */
function neighboursCard(lang: Lang, r: BlockRead | null, now: Date, fold = false): CardView {
  const c = BLOCKS_COPY[lang].place;
  const n = c.neighbours;
  if (r === null || !Array.isArray(r.data)) return failedView(lang, n.unread);
  const rows = r.data.filter(isObj);
  const d = ring(lang, 60_000);
  if (rows.length === 0) return { state: "none", body: lead(fill(n.none, { d })) + staleHtml(lang, r, now), credits: footOf(lang, r, rows) };
  const items = rows.map((t) => {
    const pop = num(t["population"]);
    const size = pop === null ? "" : pop >= 100_000 ? n.big : pop >= 20_000 ? n.mid : "";
    const clsName = pop !== null && pop >= 100_000 ? "mwcity__cls mwcity__cls--big" : "mwcity__cls";
    const cls = size === "" ? "" : ` <span class="${clsName}">${esc(size)}</span>`;
    const dist = num(t["distanceM"]);
    const lamp = lampOn(r, isLamp(t["lamp"]) ? t["lamp"] : null);
    const loc = isObj(t["location"]) ? t["location"] : {};
    return `<li>${townHtml(lang, t)}${cls}${dist === null ? "" : ` · ${esc(distanceText(lang, dist))}`}${mapPart(lang, num(loc["lat"]), num(loc["lon"]))}${neighbourState(lang, roadsOf(t), lamp, pop)}</li>`;
  });
  // a state not read is said apart, never shown as "no motorway" (today's `neighboursPiece` and its `stateRead`)
  const notes = rows.every((t) => roadsOf(t) !== null) ? n.note : n.stateUnread;
  return { state: "rows", body: lead(fill(n.lead, { d })) + cardList(items, fold) + note(notes) + staleHtml(lang, r, now), credits: footOf(lang, r, rows) };
}

export const NEIGHBOURS = placeCard({
  ...cardWords("neighbours"),
  icon: "🏙",
  refresh: "byHand",
  asks: ["neighbours"],
  view: ({ neighbours }, c) => (neighbours === undefined ? null : neighboursCard(c.lang, neighbours, c.now, c.fold)),
  placeOnly: true,
});
