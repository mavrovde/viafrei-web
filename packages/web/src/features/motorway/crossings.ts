/** The card of the interchanges and of the motorways the road meets without one, each with that road's lamp. */
import { esc } from "@viafrei/design";
import { type BlockRead, lampOn } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import { mapPart } from "../../blocks/map-app.js";
import { cardHtml, freshHtml, unreadCard } from "../../blocks/motorway-card.js";
import { junctionAnchor } from "../../blocks/motorway-first.js";
import { pagedRows } from "../../lib/card-rows.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { madeOf, overviewOf } from "../../lib/sources-line.js";
import { creditsOfAnswer } from "../../shared/answer-credits.js";
import { fillHtml } from "../../shared/html.js";
import { arr, isObj } from "../../shared/json.js";
import { motorwayExitPath, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { lampHtml } from "./ampel.js";
import { COPY } from "./around-words.js";
import type { Lamp } from "./conditions.js";
import { CARD_FIRST } from "./layer-rows.js";
import { type Junction, junctionSlug } from "./route.js";

type Crossing = { readonly junction: Junction; readonly km: number | null; readonly roads: readonly { readonly road: string; readonly junction?: Junction | null; readonly lamp: Lamp | null }[] };

const kmText = (lang: Lang, m: number, digits = 1): string => `${numberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(m)} km`;

/** The other motorway's page at its own point of the interchange (today's `interchangePointPath`), or its whole page when that point is no named junction. */
function otherRoadHref(lang: Lang, y: { readonly road: string; readonly junction?: Junction | null }): string {
  const j = y.junction ?? null;
  return j === null || j.name.trim() === "" ? motorwayPath(lang, y.road) : motorwayExitPath(lang, y.road, junctionSlug(j));
}

/** One related motorway of `meta.related` (AroundRelated): the contact's kind, the other road, this road's junction there, the other's, its lamp. */
type Related = { readonly kind: "spur" | "joins" | "bridge" | "bridged"; readonly road: string; readonly exitId: string; readonly lamp: Lamp | null; readonly lampStale: boolean; readonly location: { readonly lat: number; readonly lon: number } | null; readonly otherExit: { readonly number: string | null; readonly name: string } | null; readonly gap: readonly [GapEnd, GapEnd] | null };

/** One end of an interruption (AroundCrossingExit): the junction as the interrupted motorway names it. */
type GapEnd = { readonly exitId: string; readonly name: string };

const RELATED_KINDS: readonly string[] = ["spur", "joins", "bridge", "bridged"];

/** The answer's related motorways (`meta.related`); none when the answer carries none. */
function relatedOf(r: BlockRead): readonly Related[] {
  return (r.meta.related ?? []).filter(isObj).flatMap((x): Related[] => {
    if (typeof x["kind"] !== "string" || !RELATED_KINDS.includes(x["kind"]) || typeof x["road"] !== "string" || typeof x["exitId"] !== "string") return [];
    const lamp = x["lamp"] === "red" || x["lamp"] === "amber" || x["lamp"] === "green" ? x["lamp"] : null;
    const loc = isObj(x["location"]) && typeof x["location"]["lat"] === "number" && typeof x["location"]["lon"] === "number" ? { lat: x["location"]["lat"], lon: x["location"]["lon"] } : null;
    const o = isObj(x["otherExit"]) && typeof x["otherExit"]["name"] === "string" ? { number: typeof x["otherExit"]["number"] === "string" ? x["otherExit"]["number"] : null, name: x["otherExit"]["name"] } : null;
    const ends = Array.isArray(x["gap"]) ? x["gap"].filter(isObj).flatMap((g): GapEnd[] => (typeof g["exitId"] === "string" && typeof g["name"] === "string" ? [{ exitId: g["exitId"], name: g["name"] }] : [])) : [];
    const [a, b] = ends;
    const gap = ends.length === 2 && a !== undefined && b !== undefined ? ([a, b] as const) : null;
    return [{ kind: x["kind"] as Related["kind"], road: x["road"], exitId: x["exitId"], lamp, lampStale: x["lampStale"] === true, location: loc, otherExit: o, gap }];
  });
}

/**
 * 0.11.7's related block (#1032, `relatedHtml`) after the crossings: each motorway the road meets without a Kreuz or
 * Dreieck, its badge linked to its page at its junction there, its lamp beside it, and the kind's sentence. A spur's or
 * a beginning's sentence names this road's junction there; an interruption's (bridge, bridged) names its two ends
 * (`gap`, as the interrupted motorway names them; whole from this road's junctions when they are this road's). A row
 * whose junctions the answer does not carry says only where its link leads.
 */
function relatedHtml(lang: Lang, road: string, rel: readonly Related[], junctions: readonly Junction[] | null): string {
  if (rel.length === 0) return "";
  const c = BLOCKS_COPY[lang].mw.crossings;
  const lis = rel.map((e) => {
    const href = otherRoadHref(lang, { road: e.road, junction: e.otherExit === null ? null : ({ ...e.otherExit } as Junction) });
    const badge = `<a class="shield" href="${esc(href)}" aria-label="${esc(fill(c.relatedLink, { road: e.road }))}" translate="no">${esc(e.road)}</a>`;
    const lamp = e.lampStale ? `<span class="mw-lamp mw-lamp--grey"><span class="mw-lamp__dot" aria-hidden="true"></span>${esc(fill(c.lamp, { lamp: COPY[lang].stale }))}</span>` : lampHtml(lang, e.lamp);
    const here = junctions?.find((j) => j.id === e.exitId) ?? null;
    const end = (g: GapEnd): string => {
      const own = junctions?.find((j) => j.id === g.exitId);
      return junctionNameHtml(lang, own === undefined ? g.name : wholeJunction(own));
    };
    const text =
      (e.kind === "spur" || e.kind === "joins") && here !== null
        ? fillHtml(c[e.kind], { junction: junctionNameHtml(lang, wholeJunction(here)) }, { road })
        : (e.kind === "bridge" || e.kind === "bridged") && e.gap !== null
          ? fillHtml(c[e.kind], { a: end(e.gap[0]), b: end(e.gap[1]) }, { road })
          : esc(fill(c.relatedLink, { road: e.road }));
    const map = e.location === null ? "" : mapPart(lang, e.location.lat, e.location.lon);
    return `<li class="mwrel__row mwrel--${e.kind}" id="mwrel-${esc(e.road.toLowerCase().replace(/[^a-z0-9]/gu, ""))}"><span class="mwc__other">${badge} ${lamp}</span> – ${text}${map}</li>`;
  });
  return `<h4 class="mwrel__h">${esc(c.relatedRows)}</h4>${pagedRows(lang, lis, '<ul class="pcard__list motorway__list mwrel__list">', CARD_FIRST)}`;
}

/** The interchanges and the motorways met there, each with that road's lamp; then the related motorways (`meta.related`). */
export function crossingsCard(lang: Lang, road: string, r: BlockRead | null, now: Date, filtered = false, junctions: readonly Junction[] | null = null): string {
  if (r === null) return unreadCard(lang, "crossings");
  const c = BLOCKS_COPY[lang].mw;
  const rows = arr(r.data) as readonly Crossing[];
  const related = relatedOf(r);
  const rel = relatedHtml(lang, road, related, junctions);
  // the lamps are made of every source of the answer, and no publisher's own figure is shown
  const credits = (rows.length + related.length === 0 ? overviewOf : madeOf)(creditsOfAnswer(lang, r));
  // a page cut to a stretch with none inside it is not "the road meets none": the card is only empty (today's #1049)
  if (rows.length === 0) return cardHtml(lang, "crossings", c.cards.kind.crossings, related.length, freshHtml(lang, r, now), (filtered ? "" : `<p class="pcard__note">${esc(fill(c.crossings.none, { road }))}</p>`) + rel + credits);
  const roads = new Set(rows.flatMap((x) => x.roads.map((y) => y.road)));
  const head = `<p class="motorway__counts mwc__head">${esc(plural(lang, c.crossings.interchanges, rows.length))} · ${esc(plural(lang, c.crossings.roads, roads.size))}</p>`;
  const items = rows.map((x) => {
    const others = x.roads
      // each road met is its own group, its shield beside its own lamp (0.11.7's rowHtml)
      .map((y) => `<span class="mwc__other"><a class="shield" href="${esc(otherRoadHref(lang, y))}" aria-label="${esc(fill(c.crossings.atJunction, { road: y.road }))}" translate="no">${esc(y.road)}</a> ${lampHtml(lang, lampOn(r, y.lamp))}</span>`)
      .join(" ");
    const no = x.junction.number === null ? "" : `<span class="motorway__no">${esc(x.junction.number)}</span> `;
    const km = x.km === null ? "" : ` <span class="motorway__km">${esc(fill(c.km, { km: kmText(lang, x.km, 0) }))}</span>`;
    // 0.11.7's row (`motorway-crossings-html.ts`): its link to the junction's row in the route ("im Verlauf", where the
    // page lists that junction), then its map links, or that it has no point ("keine Koordinaten", `mapOrNoCoords`)
    const inRoute = junctions?.some((j) => j.id === x.junction.id) === true ? ` · <a href="#${esc(junctionAnchor(x.junction))}">${esc(c.crossings.row)}</a>` : "";
    const map = mapPart(lang, x.junction.lat, x.junction.lon);
    const where = map === "" ? ` · <span class="motorway__nocoord">${esc(COPY[lang].around.noCoords)}</span>` : map;
    return `<li id="mwc-${esc(x.junction.id.replace(/[^A-Za-z0-9_-]/g, "-"))}">${no}${junctionNameHtml(lang, wholeJunction(x.junction))}${km} → ${others}${inRoute}${where}</li>`;
  });
  return cardHtml(lang, "crossings", c.cards.kind.crossings, rows.length + related.length, freshHtml(lang, r, now), head + pagedRows(lang, items, '<ul class="pcard__list motorway__list mwc__list">', CARD_FIRST) + rel, { foot: `<p class="motorway__note">${esc(c.crossings.note)}</p>${credits}` });
}

/** The crossings at the stretch's junctions; all of them without one. */
export function crossingsIn(crossings: BlockRead | null, stretch: ReadonlySet<string> | null): BlockRead | null {
  if (stretch === null || crossings === null) return crossings;
  return { ...crossings, data: (arr(crossings.data) as readonly Crossing[]).filter((x) => stretch.has(x.junction.id)) };
}
