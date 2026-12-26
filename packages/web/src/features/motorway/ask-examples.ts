/** The example questions of the assistant block, answered from the page's own rows, each with the credit its sources owe. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, contextOf, sourcesFoot } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { ownHeadline, publishedHeadline } from "../situation/headline.js";
import { closureIdle } from "../situation/lamp.js";
import { phaseOf } from "../situation/phase.js";
import type { Situation } from "../situation/situation.js";
import { familiesOfSituation } from "../situation/sources.js";
import { titleHtml } from "../situation/title.js";
import { directionHtml, whereHtml } from "../situation/where.js";
import { junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import type { RoadJunction } from "../../blocks/motorway-first.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { wayOf } from "../../home/report-text.js";
import { creditLinesFor } from "../../shared/answer-credits.js";
import { inlineCredits, oncePerText } from "../../shared/credit-lines.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { creditTextOf } from "../../site/summary-credit.js";
import { banOf, banSentences } from "./ban.js";
import { FAST_KW, type fastChargingOf } from "./charging.js";
import { type PlacedReport, type RoadCounts, roadLengthKm } from "./junctions.js";
import type { truckSpaceOf } from "./parking.js";
import { isPlannedClosure, plannedSituation } from "./planned.js";
import { citedHtml, rulesAttribution } from "./rules.js";

/** A planned full closure of the coming days (`roadStatus`, status planned). */
type PlannedItem = { readonly term?: string; readonly sourceFamily?: string; readonly title: string | null; readonly subtitle: string | null; readonly from: string | null; readonly wordsPhase?: Situation["wordsPhase"] };

/** "When is the next lorry ban on the A7?", answered from the outlook (today's `lorryBan` example); none without an answer or a sentence. */
function banExample(lang: Lang, i: AskInput, now: Date): QA[] {
  const o = banOf(i.ban);
  const said = o === null ? [] : banSentences(lang, o, now);
  return said.length === 0 ? [] : [{ q: fillHtml(BLOCKS_COPY[lang].mw.ask.qBan, { road: nameHtml(i.road) }), a: esc(said.join(" ")), by: rulesSource(lang, i.cond) }];
}

/** How many example questions the block shows (today's page's `ASK_EXAMPLES`). */
const ASK_EXAMPLES = 3;

/** The days the planned closures' question names (today's page's `PLANNED_DAYS`). */
const PLANNED_DAYS = 7;

/** `foot`: the credits of an answer from many sources as a card's foot shows them, in place of the source line. */
export type QA = { readonly q: string; readonly a: string; /** Its source line (`inlineCredits`); "" for no line. */ readonly by: string; readonly foot?: string };

/** The most sources an example names whole in its source line. */
const SOURCES_IN_LINE = 2;

/** What an example owes the answer's `families`: their texts, each once, in its source line; past `SOURCES_IN_LINE` the publishers' names in view and the lines behind the cards' fold. */
function sourcesOf(lang: Lang, r: BlockRead, families: ReadonlySet<string>): Pick<QA, "by" | "foot"> {
  const by = oncePerText(r.meta, r.meta.attribution.filter((a) => families.has(a.family)).map((a) => ({ ...a, text: creditTextOf(a) })));
  if (by.length > SOURCES_IN_LINE) return { by: "", foot: sourcesFoot(lang, creditLinesFor(lang, r, families)) };
  return { by: inlineCredits(contextOf(lang, r), by) };
}

/** The source line of `family`; "" when the answer does not credit it. */
const sourceOf = (lang: Lang, r: BlockRead | null, family: string): string => (r === null ? "" : inlineCredits(contextOf(lang, r), r.meta.attribution.filter((a) => a.family === family).slice(0, 1)));

/** The source line of the rules of the road, which are our own reading of the law. */
const rulesSource = (lang: Lang, cond: BlockRead): string => inlineCredits(contextOf(lang, cond), [rulesAttribution()]);

export type AskInput = {
  readonly road: string;
  readonly cond: BlockRead;
  readonly list: BlockRead | null;
  readonly counts: RoadCounts;
  readonly reports: readonly PlacedReport[];
  readonly planned: readonly PlannedItem[] | null;
  readonly junctions: readonly RoadJunction[] | null;
  /** The free lorry space to name (`truckSpaceOf`), its read; null when there is none. */
  readonly truck?: ReturnType<typeof truckSpaceOf>;
  readonly parking?: BlockRead | null;
  /** The fast chargers to name (`fastChargingOf`), their read; null when there is none. */
  readonly fast?: ReturnType<typeof fastChargingOf>;
  readonly charging?: BlockRead | null;
  /** The lorry ban's outlook (`getLorryBanOutlook`); absent or null: no ban example. */
  readonly ban?: BlockRead | null;
};

/**
 * The examples in today's page's order (`askExamplesOf`): the jams and the closures over a fresh read, the planned
 * closures, a free lorry space (an operator's fresh reading), a fast charger (`FAST_KW`), the lorry ban's outlook, the
 * route, the rescue lane, the first `ASK_EXAMPLES`.
 */
export function askExamples(lang: Lang, i: AskInput, now: Date): readonly QA[] {
  const c = BLOCKS_COPY[lang].mw.ask;
  const road = nameHtml(i.road);
  const out: QA[] = [...liveExamples(lang, i, now), ...plannedExample(lang, i, now), ...siteExamples(lang, i, now), ...banExample(lang, i, now), ...routeExample(lang, i)];
  out.push({ q: fillHtml(c.qRescue, { road }), a: citedHtml(BLOCKS_COPY[lang].mw.rules.rescue), by: rulesSource(lang, i.cond) });
  return out.slice(0, ASK_EXAMPLES);
}

/** Where a report is, as an example says it: its stretch, else the places of its publisher's headline (`titleHtml`), else ViaFrei's own headline, else its direction; "" for none. */
function exampleWhere(lang: Lang, s: Situation): string {
  const w = whereHtml(lang, s);
  if (w !== "") return w;
  const title = titleHtml(lang, publishedHeadline(s));
  if (title !== "") return title;
  const own = ownHeadline(lang, s);
  if (own !== null) return esc(own);
  return wayOf(s.directionText) === null ? "" : directionHtml(lang, s);
}

/** An answer's sentence without its example ("First: {where}", "for example {where}"): from the count to the time, as every language writes it. */
export const withoutExample = (sentence: string): string => sentence.replace(/(\{(?:jams|closures)\})[^{}]*\{where\}/u, "$1");

/** The jams and the closures, over a fresh read. */
function liveExamples(lang: Lang, i: AskInput, now: Date): QA[] {
  if (i.cond.stale) return [];
  const c = BLOCKS_COPY[lang].mw.ask;
  const n = BLOCKS_COPY[lang].mw.page.n;
  const road = nameHtml(i.road);
  const t = berlinWhen(lang, atOf(i.cond), now);
  // the counts are the road operator's and those of every publisher whose reports the card lists
  const by = (card: PlacedReport["card"]): Pick<QA, "by" | "foot"> => sourcesOf(lang, i.cond, new Set(["autobahn", ...i.reports.filter((r) => r.card === card).flatMap((r) => familiesOfSituation(r.s))]));
  const out: QA[] = [];
  const jam = i.reports.find((r) => r.card === "jams");
  if (i.counts.jams > 0 && jam !== undefined) {
    const where = exampleWhere(lang, jam.s);
    const delay = jam.s.delayMin !== null && jam.s.delayMin >= 1 ? " " + esc(fill(c.delay, { m: jam.s.delayMin })) : "";
    out.push({ q: fillHtml(c.qJams, { road }), a: where === "" ? fillHtml(withoutExample(c.aJams), {}, { jams: plural(lang, n.jams, i.counts.jams), t }) : fillHtml(c.aJams, { where: where + delay }, { jams: plural(lang, n.jams, i.counts.jams), t }), ...by("jams") });
  }
  // the example of "is it closed now" is one that is closed now
  const closures = i.reports.filter((r) => r.card === "closures" && !closureIdle(r.s, now));
  const closure = closures.find((r) => r.s.kind === "closure") ?? closures[0];
  if (i.counts.closures > 0 && i.reports.some((r) => r.card === "closures")) {
    const where = closure === undefined ? "" : exampleWhere(lang, closure.s);
    out.push({ q: fillHtml(c.qClosures, { road }), a: where === "" ? fillHtml(withoutExample(c.aClosures), {}, { closures: plural(lang, n.closures, i.counts.closures), t }) : fillHtml(c.aClosures, { where }, { closures: plural(lang, n.closures, i.counts.closures), t }), ...by("closures") });
  }
  return out;
}

/** The next planned closure. */
function plannedExample(lang: Lang, i: AskInput, now: Date): QA[] {
  const closures = i.planned?.filter(isPlannedClosure) ?? [];
  const p = closures[0];
  if (p === undefined) return [];
  const c = BLOCKS_COPY[lang].mw.ask;
  const t = berlinWhen(lang, atOf(i.cond), now);
  // the closure named by its stretch and direction in the page's words (#449), as its entry names it; a title without
  // a stretch keeps today's words
  const ps = plannedSituation(p, 0);
  const lead = p.title === null || p.title.trim() === "" ? esc(BLOCKS_COPY[lang].mw.kind.closure) : nameHtml(p.title);
  const what =
    ps.position?.junctionFrom == null ? ((p.subtitle ?? "") === "" ? lead : `${lead} · ${nameHtml(p.subtitle ?? "")}`) : [whereHtml(lang, ps), directionHtml(lang, ps)].filter((x) => x !== "").join(" · ");
  const phase = phaseOf(p);
  const begins = phase === null ? (p.from === null ? null : new Date(p.from)) : phase.from;
  const s = begins === null ? t : berlinWhen(lang, begins, now);
  return [{ q: fillHtml(c.qPlanned, { road: nameHtml(i.road) }, { d: PLANNED_DAYS }), a: fillHtml(c.aPlanned, { where: what }, { planned: plural(lang, c.plannedN, closures.length), s, t }), by: sourceOf(lang, i.cond, p.sourceFamily ?? "autobahn") }];
}

/** A free lorry space and a fast charger, each with its junction. */
function siteExamples(lang: Lang, i: AskInput, now: Date): QA[] {
  const c = BLOCKS_COPY[lang].mw.ask;
  const road = nameHtml(i.road);
  const out: QA[] = [];
  const at = (j: { readonly name: string } | null): string => (j === null ? "" : "(" + fillHtml(BLOCKS_COPY[lang].mw.parking.at, { junction: junctionNameHtml(lang, j.name) }) + ")");
  const truck = i.truck ?? null;
  if (truck !== null && i.parking !== undefined && i.parking !== null) {
    const name = nameHtml(truck.name ?? BLOCKS_COPY[lang].place.parking.kind.truck);
    out.push({ q: fillHtml(c.qTruck, { road }), a: fillHtml(c.aTruck, { name, where: at(truck.junction) }, { n: truck.free, t: berlinWhen(lang, truck.at, now) }), ...sourcesOf(lang, i.parking, truck.families) });
  }
  const fast = i.fast ?? null;
  if (fast !== null && i.charging !== undefined && i.charging !== null) {
    const vars = { n: plural(lang, c.sites, fast.n), kw: FAST_KW, max: fast.maxKw, t: berlinWhen(lang, atOf(i.charging), now) };
    out.push({ q: fillHtml(c.qCharge, { road }), a: fillHtml(c.aCharge, { name: nameHtml(fast.label), where: at(fast.junction) }, vars), ...sourcesOf(lang, i.charging, fast.families) });
  }
  return out;
}

/** The route: from its first junction to its last. */
function routeExample(lang: Lang, i: AskInput): QA[] {
  const js = i.junctions ?? [];
  const a = js[0];
  const b = js.at(-1);
  if (a === undefined || b === undefined || js.length <= 1) return [];
  const c = BLOCKS_COPY[lang].mw.ask;
  const road = nameHtml(i.road);
  const km = roadLengthKm(js);
  const along = km === null ? "" : ` ${esc(fill(c.aRouteKm, { km: distanceText(lang, km * 1000) }))}`;
  return [{ q: fillHtml(c.qRoute, { road }), a: fillHtml(c.aRoute, { road, a: junctionNameHtml(lang, wholeJunction(a)), b: junctionNameHtml(lang, wholeJunction(b)) }, { n: plural(lang, BLOCKS_COPY[lang].mw.page.n.junctions, js.length) }) + along, by: sourceOf(lang, i.list, "bast_lcl") }];
}
