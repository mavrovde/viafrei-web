/** The card of the roads: the traffic messages around the place, the lorry networks, the city's traffic and the road context. */
import { cityTrafficHtml } from "../../blocks/city-traffic.js";
import { atOf, berlinWhen, type BlockRead, lacksSources, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { placeLorry } from "../../blocks/place-lorry.js";
import { roadContextHtml } from "../../blocks/road-context.js";
import { statingFamilies } from "../../blocks/road-statements.js";
import { TAGS } from "../../lib/dates.js";
import { listFormat } from "../../lib/intl-formats.js";
import { objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { rowNow } from "../situation/phase.js";
import type { Situation } from "../situation/situation.js";
import { cardList, type CardView, cardWords, failedView, lead, note, placeCard, watchWords } from "./card.js";
import type { Point } from "./cells.js";
import { ageOf, footOf, ring } from "./parts.js";
import { AUTOBAHN_CARD_FAMILIES, isShut, roadItems, roadMarks, roadNotesHtml, roadRowsOf } from "./road-rows.js";
import { PLACE_RINGS_M } from "./rules.js";

/** The three counted kinds, in the order the summary names them. */
const ROAD_KINDS = ["closures", "jams", "roadworks"] as const;
export type RoadCounts = Readonly<Record<(typeof ROAD_KINDS)[number], number>>;

/** What the circle holds: closures in force, jams with accidents, roadworks. */
export const roadCounts = (rows: readonly Situation[], now: Date): RoadCounts => ({
  closures: rows.filter((s) => s.kind === "closure" && rowNow(s, now) === "in_force").length,
  jams: rows.filter((s) => s.kind === "jam" || s.kind === "accident").length,
  roadworks: rows.filter((s) => s.kind === "roadworks").length,
});

/**
 * The card's summary: the kinds it counted first, in their order, each with its plural form, then the ring; the kinds it
 * did not count follow in one "none" clause ("2 ремонта в радиусе 5,0 km; перекрытий, пробок и аварий нет"), never with a
 * source missing (`gap`): the card then says so. Closures listed that are not in force are not counted, and then none is
 * said to be missing: `idle` is the sentence for a card that holds nothing else ("nothing in force is reported").
 * Nothing counted is one sentence for the ring.
 */
export function roadsSummary(lang: Lang, n: RoadCounts, d: string, gap = false, idle: string | null = null): string {
  const c = BLOCKS_COPY[lang].place;
  const around = fill(c.ring, { d });
  const some = ROAD_KINDS.filter((k) => n[k] > 0);
  const none = ROAD_KINDS.filter((k) => n[k] === 0 && !(k === "closures" && idle !== null));
  if (some.length === 0 && idle !== null) return idle;
  if (some.length === 0) return gap ? BLOCKS_COPY[lang].gap.note : fill(c.roads.allNone, { ring: around });
  const counts = some.map((k) => plural(lang, c.roads.n[k], n[k])).join(", ");
  const said = fill(c.roads.some, { counts, ring: around });
  if (none.length === 0 || gap) return said;
  // each zero kind's nouns (jams: jams and accidents), joined as the language lists them ("or"; "and" where its negation reads so)
  const kinds = listFormat(TAGS[lang], { style: "long", type: c.roads.list === "conjunction" ? "conjunction" : "disjunction" }).format(none.flatMap((k) => c.roads.zero[k]));
  return fill(c.roads.both, { some: said, none: fill(c.roads.none, { kinds }) });
}

/** The card's first line of an answer. */
function summaryOf(lang: Lang, r: BlockRead, rows: readonly Situation[], now: Date): string {
  const d = ring(lang, PLACE_RINGS_M.roads);
  const gap = lacksSources(r);
  if (rows.length === 0) return gap ? BLOCKS_COPY[lang].gap.note : fill(BLOCKS_COPY[lang].place.roads.clear, { d });
  const idle = rows.some((s) => s.kind === "closure" && rowNow(s, now) !== "in_force");
  return roadsSummary(lang, roadCounts(rows, now), d, gap, idle ? fill(BLOCKS_COPY[lang].mw.ampel.greenListed, { t: berlinWhen(lang, atOf(r), now) }) : null);
}

/** The sources that say something of their data at the place (`road-statements.ts`), but the operator's own and those of the road context, which have their own card and block. */
function statingRows(r: BlockRead): readonly { readonly sourceFamily: string }[] {
  const context = new Set(objs(r.meta.around?.["roadContext"]).map((x) => x["sourceFamily"]));
  return statingFamilies(r, (f) => AUTOBAHN_CARD_FAMILIES.has(f) || context.has(f)).map((sourceFamily) => ({ sourceFamily }));
}

/** `around`: the city's measured traffic and the road context, blocks of their own after the card's rows, also after its error. */
function roadsCard(lang: Lang, r: BlockRead | null, around: string, now: Date, page: string | null, at: Point | null, fold: boolean): CardView {
  const split = roadRowsOf(r, at);
  if (r === null || split === null) return failedView(lang, BLOCKS_COPY[lang].place.error, around);
  const rows = split.roads.map((x) => x.s);
  const said = summaryOf(lang, r, rows, now);
  const lorry = placeLorry(lang, r);
  const rest = lorry.html + staleHtml(lang, r, now) + around;
  // no row: every source the answer names is credited, unless the lorry networks' credits stand in the foot
  if (rows.length === 0) return { state: "none", body: lead(said) + rest, credits: footOf(lang, r, lorry.foot.length === 0 ? [] : statingRows(r), true, lorry) };
  const gapNote = BLOCKS_COPY[lang].gap.note;
  return {
    state: "rows",
    body: lead(said) + cardList(roadItems(lang, r, split.listed, page), fold) + (lacksSources(r) && said !== gapNote ? note(gapNote) : "") + roadNotesHtml(lang, split.listed) + rest,
    credits: footOf(lang, r, [...rows, ...statingRows(r)], true, lorry),
    attention: rows.some((s) => isShut(s, now)),
  };
}

export const ROADS = placeCard({
  ...cardWords("roads"),
  ...watchWords("roads"),
  icon: "🚧",
  refresh: "roads",
  asks: ["roads", "cityTraffic", "roadContext"],
  // a point's rows are not its Gemeinde's: only a place's own cards link their rows to its German page
  view: (reads, c) => roadsCard(c.lang, reads.roads, cityTrafficHtml(c.lang, reads.cityTraffic, c.now) + roadContextHtml(c.lang, reads.roadContext, c.now), c.now, c.slug, reads.at ?? null, c.fold),
  fresh: ({ roads }, c) => ageOf(roads, c),
  ringM: PLACE_RINGS_M.roads,
  map: { rank: 1, marks: ({ roads, at }, c) => roadMarks("roads", roadRowsOf(roads, at ?? null)?.listed, roads, c) },
});
