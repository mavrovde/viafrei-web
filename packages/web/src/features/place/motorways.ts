/** The card of the motorways near the place, with the operator's messages on them. */
import { esc } from "@viafrei/design";
import { type BlockRead, lampOn, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { nearbyStrategies, NO_STRATEGIES, strategiesHtml, strategyFamilies } from "../../blocks/motorway-strategies.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, objOf, objs, str } from "../../shared/json.js";
import { motorwayExitPath, motorwayPath } from "../../site/motorways.js";
import { type Lang, pathFor } from "../../site/pages.js";
import { exitSlug } from "../../site/slug.js";
import { cardList, type CardView, cardWords, failedView, lead, list, placeCard, watchWords } from "./card.js";
import { ageOf, footLines, isLamp, type Lamp, lampHtml, locationMap, ring } from "./parts.js";
import { isShut, roadItems, roadMarks, roadNotesHtml, roadRowsOf } from "./road-rows.js";
import { PLACE_RINGS_M } from "./rules.js";

/** A motorway near the place, at its nearest junction. */
type MotorwayLine = {
  readonly road: string;
  /** Null: one without a name. */
  readonly junction: string | null;
  readonly metres: number;
  readonly location: unknown;
  /** The junction's page; null for one of the answer's own list of junctions, which are not those the motorway pages know. */
  readonly exit: string | null;
};

/** The nearest motorways, nearest first: those the answer states, each at its nearest junction, else those of the junctions it lists. */
export function motorwayLines(lang: Lang, data: Readonly<Record<string, unknown>>): readonly MotorwayLine[] {
  const nearestOf = (rows: readonly { readonly road: unknown; readonly j: Readonly<Record<string, unknown>> | null }[], paged: boolean): readonly MotorwayLine[] => {
    const nearest = new Map<string, MotorwayLine>();
    for (const { road: stated, j } of rows) {
      const [road, junction, metres] = [str(stated), str(j?.["name"]), num(j?.["distanceM"])];
      if (road === null || metres === null || !/^A\d{1,3}$/u.test(road)) continue;
      if (metres >= (nearest.get(road)?.metres ?? Infinity)) continue;
      nearest.set(road, { road, junction, metres, location: j?.["location"], exit: paged && junction !== null ? motorwayExitPath(lang, road, exitSlug({ no: str(j?.["number"]), name: junction })) : null });
    }
    return [...nearest.values()].sort((a, b) => a.metres - b.metres);
  };
  const stated = nearestOf(objs(data["motorways"]).map((m) => ({ road: m["road"], j: objOf(m["junction"]) })), true);
  return stated.length > 0 ? stated : nearestOf(objs(data["junctions"]).map((j) => ({ road: j["road"], j })), false);
}

/**
 * The lamp of a motorway listed, the road's own: the contract states none of the junction. Null (grey) when the answer
 * states none for it; undefined from an answer that carries no motorways, so that none is shown.
 */
export function lampOfRoad(r: BlockRead, road: string): Lamp | null | undefined {
  const rows = isObj(r.data) ? r.data["motorways"] : null;
  if (!Array.isArray(rows)) return undefined;
  const lamp = objOf(objs(rows).find((m) => m["road"] === road)?.["motorway"])?.["lamp"];
  return lampOn(r, isLamp(lamp) ? lamp : null);
}

function lineItem(lang: Lang, r: BlockRead, l: MotorwayLine): string {
  const name = l.junction === null ? esc(BLOCKS_COPY[lang].facts.unnamed.details) : nameHtml(l.junction);
  const junction = l.exit === null ? name : `<a href="${esc(l.exit)}">${name}</a>`;
  const lamp = lampOfRoad(r, l.road);
  return `<li><a class="shield" href="${esc(motorwayPath(lang, l.road))}" translate="no">${esc(l.road)}</a> · ${junction} · ${esc(distanceText(lang, l.metres))}${locationMap(lang, l.location)}${lamp === undefined ? "" : ` · ${lampHtml(lang, lamp)}`}</li>`;
}

/** The way to all reports on the nearest motorway, then to the index of every one. */
function linksHtml(lang: Lang, nearest: string): string {
  const c = BLOCKS_COPY[lang].place.motorways;
  return `<p class="pcard__links"><a href="${esc(motorwayPath(lang, nearest))}">${esc(fill(c.pageLink, { road: nearest }))}</a> · <a href="${esc(pathFor("motorways", lang))}">${esc(c.indexLink)}</a></p>`;
}

/** A block of the card beside its list, with the credit lines it owes and whether it asks for attention. */
type NearBlock = { readonly html: string; readonly credits: string; readonly urgent: boolean };
/** The operator's messages near the place, off the road read: they stand here and not on the roads card. */
function messagesNear(lang: Lang, roads: BlockRead | null, page: string | null, now: Date): NearBlock {
  const rows = roadRowsOf(roads, now)?.motorways ?? [];
  if (roads === null || rows.length === 0) return { html: "", credits: "", urgent: false };
  const html = `<div class="pcard__near"><p class="pcard__subhead">${esc(BLOCKS_COPY[lang].place.motorways.near)}</p>${list(roadItems(lang, roads, rows, page), "near")}</div>`;
  return { html: html + roadNotesHtml(lang, rows), credits: footLines(lang, roads, rows.map((x) => x.s), false), urgent: rows.some((x) => isShut(x.s, now)) };
}

function motorwaysCard(lang: Lang, r: BlockRead | null, now: Date, roads: BlockRead | null, page: string | null, fold: boolean): CardView {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["junctions"])) return failedView(lang);
  const c = BLOCKS_COPY[lang].place;
  const d = ring(lang, PLACE_RINGS_M.nearby);
  const messages = messagesNear(lang, roads, page, now);
  // the operator's switched strategies on the motorways listed; an old answer states none as in force
  const switched = r.stale ? NO_STRATEGIES : nearbyStrategies(r.data["motorways"], now);
  const strategyRows = [...strategyFamilies(switched)].map((sourceFamily) => ({ sourceFamily }));
  const credits = footLines(lang, r, [...objs(r.data["junctions"]), ...strategyRows]) + messages.credits;
  const lines = motorwayLines(lang, r.data);
  const [first] = lines;
  if (first === undefined) return { state: "none", body: lead(fill(c.none, { d, list: c.title.motorways })) + messages.html + staleHtml(lang, r, now), credits, attention: messages.urgent };
  const strategies = strategiesHtml(lang, switched, r, now, true);
  return {
    state: "rows",
    body: lead(fill(c.motorways.lead, { d })) + cardList(lines.map((l) => lineItem(lang, r, l)), fold) + messages.html + (strategies === "" ? "" : `<div class="pcard__near">${strategies}</div>`) + staleHtml(lang, r, now) + linksHtml(lang, first.road),
    credits,
    attention: messages.urgent,
  };
}

export const MOTORWAYS = placeCard({
  ...cardWords("motorways"),
  ...watchWords("motorways"),
  icon: "🛣",
  refresh: "roads",
  asks: ["nearby", "roads"],
  view: ({ nearby, roads }, c) => motorwaysCard(c.lang, nearby, c.now, roads, c.slug, c.fold),
  fresh: ({ nearby }, c) => ageOf(nearby, c),
  map: { rank: 2, marks: ({ roads }, c) => roadMarks("motorways", roadRowsOf(roads, c.now)?.motorways, roads, c) },
});
