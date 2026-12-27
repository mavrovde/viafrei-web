/**
 * The road's conditions (`getMotorwayConditions`) as a motorway page reads them: which reports stand on which card, what the
 * road-wide counts are, which planned closures have begun, and how current the operator's reading is.
 */
import { type BlockRead, readAt } from "../../blocks/common.js";
import { MOTORWAY_STAND_FAMILY } from "../../shared/answer-meta.js";
import { arr, isObj } from "../../shared/json.js";
import { closureIdle, lampedNow } from "../situation/lamp.js";
import { phaseOf, rowNow } from "../situation/phase.js";
import type { Situation } from "../situation/situation.js";
import type { PlacedReport, RoadCounts } from "./junctions.js";
import { nearestJunction } from "./layer-rows.js";
import { plannedSituation } from "./planned.js";
import type { Junction } from "./route.js";

export type Lamp = "red" | "amber" | "green";

type LampReason = { readonly reason: string; readonly lamp: Lamp; readonly count: number };

/** A `roadStatus` item as viafrei-api states it: `title` and `subtitle` are nullable there, so they are here. */
export type RoadStatusItem = { /** What the entry is called: closure, roadworks or restriction. */ readonly term?: string;  readonly sourceFamily?: string; readonly publicationId?: string | null; /** The validity windows touching the days read, the next first. */ readonly windowStarts?: readonly (string | null)[]; readonly windowEnds?: readonly (string | null)[]; readonly status: string; readonly title: string | null; readonly subtitle: string | null; readonly from: string | null; readonly to: string | null; readonly lat?: number | null; readonly lon?: number | null; /** As a situation's (viafrei-api#553). */ readonly wordsPhase?: Situation["wordsPhase"] };

/**
 * The conditions as `conditionsOf` admits them. viafrei-api states `roadWide` null exactly when its `motorway` is: it
 * holds no Autobahn GmbH reading of the road. Today's page then has no tick of the road in its window and writes the
 * page as quiet, with the last Autobahn GmbH read as its Stand (the main app's `liveOf`: no tick, read at all → quiet),
 * so this page does the same (`quietOf`), never "unavailable".
 */
export type Conditions = {
  readonly lamp: Lamp;
  /** The Stand of each attributed source family (viafrei-api's `sourceStamps`); the Autobahn GmbH's dates a quiet road. */
  readonly sourceStamps?: readonly SourceStamp[];
  readonly lampReasons: readonly LampReason[];
  /** The sources the lamp read, by group, each fresh or not (viafrei-api's `sight`); any not fresh is the `limited_sight` reason. */
  readonly sight?: readonly { readonly group: string; readonly state: string }[];
  readonly situations: readonly (Situation & { readonly kind: string })[];
  readonly roadWide: { readonly jams: number; readonly warnings: number; readonly closures: number; readonly roadworks: number; /** The police and Land messages the lamp read, by kind. */ readonly police?: { readonly jams: number; readonly closures: number } } | null;
  readonly roadStatus: { readonly windowEnd: string | null; readonly items: readonly RoadStatusItem[] } | null;
};

type SourceStamp = { readonly family: string; readonly lastCheckedAt: string | null; readonly possiblyStale: boolean };

/**
 * The time a planned closure of the road's status is closed for now, when it has begun since the API's read (`read`):
 * its phase, else the validity window that has opened (night works hold the start of the whole works), else its own
 * start. Null for every other item: one still to come, works that close nothing (`term`), and one whose start the read
 * already knew. That one is planned for another reason: outside its windows, or from a source that states plans alone.
 */
function begunPlan(x: RoadStatusItem, read: Date, now: Date): { readonly from: string; readonly until: string | null } | null {
  if (x.status !== "planned" || x.term !== "closure") return null;
  const phase = phaseOf(x);
  const starts = x.windowStarts ?? [];
  const times = phase !== null ? [{ from: phase.from?.toISOString() ?? null, until: phase.until?.toISOString() ?? null }]
    : starts.length > 0 ? starts.map((from, i) => ({ from, until: x.windowEnds?.[i] ?? null }))
    : [{ from: x.from, until: x.to }];
  for (const t of times) {
    const at = Date.parse(t.from ?? "");
    if (at > read.getTime() && at <= now.getTime() && rowNow({ validity: t }, now) === "in_force") return { from: t.from!, until: t.until };
  }
  return null;
}

/** Whether a report is the planned item's own row: a traffic message's id ends in its publisher's id of it (`datex:<source>:<publicationId>`). */
const isRowOf = (s: unknown, x: RoadStatusItem): boolean =>
  isObj(s) && typeof s["id"] === "string" && typeof x.publicationId === "string" && x.publicationId !== "" && s["id"].startsWith("datex:") && s["id"].endsWith(`:${x.publicationId}`)
  && [s["sourceFamily"], ...arr(s["alsoFrom"])].includes(x.sourceFamily);

/**
 * The answer with the planned closures of its road status that have begun since the read taken out of the plans: each is
 * its own row of the reports, or, where the answer lists none, stands there as one written from the plan, in force.
 */
function plansBegun(answer: unknown, read: Date, now: Date): unknown {
  if (!isObj(answer) || !isObj(answer["roadStatus"]) || !Array.isArray(answer["situations"])) return answer;
  const items = arr(answer["roadStatus"]["items"]) as readonly RoadStatusItem[];
  const begun = items.flatMap((x) => { const time = begunPlan(x, read, now); return time === null ? [] : [{ x, time }]; });
  if (begun.length === 0) return answer;
  const given = arr(answer["situations"]);
  const rows = begun.filter(({ x }) => !given.some((s) => isRowOf(s, x))).map(({ x, time }, i) => ({ ...plannedSituation(x, i), ...(phaseOf(x) === null ? { validity: time } : {}), announced: true }));
  return { ...answer, situations: [...given, ...rows], roadStatus: { ...answer["roadStatus"], items: items.filter((x) => !begun.some((b) => b.x === x)) } };
}

export function conditionsOf(r: BlockRead, now: Date): Conditions | null {
  const v = lampedNow(plansBegun(r.data, readAt(r), now), now, readAt(r));
  if (!isObj(v) || (v["lamp"] !== "red" && v["lamp"] !== "amber" && v["lamp"] !== "green") || !(isObj(v["roadWide"]) || v["roadWide"] === null)) return null;
  return quietOf(cardedOf(v as unknown as Conditions));
}

/**
 * An answer without the road's Autobahn GmbH reading (`roadWide` null) is the quiet road today's page writes: no live
 * row, no count, no reason drawn from a row; the limited-sight reason stays, as it keeps today's lamp from green.
 */
const quietOf = (d: Conditions): Conditions => (d.roadWide === null ? { ...d, situations: [], lampReasons: d.lampReasons.filter((x) => x.reason === "limited_sight") } : d);

/** Today's sight of the Autobahn GmbH (`sightOf`): read but possibly out of date (with its Stand), or not read at all. */
export type AutobahnSight = { readonly state: "stale"; readonly at: Date } | { readonly state: "missing" };

/**
 * The road's read as today's page judges it (the main app's `liveOf`). With the road's Autobahn GmbH reading
 * (`roadWide`), the answer itself. Without it: Autobahn GmbH read at all → quiet, its Stand the last Autobahn GmbH read
 * (the family's `sourceStamps` entry, never the answer's own time); possibly out of date → stale, no current claim;
 * never read → unknown (`unread`): no quiet line, no FAQ, no Stand — never a "no" that was not read.
 */
export function roadReadOf(cond: BlockRead, d: Conditions): { readonly cond: BlockRead; readonly unread: boolean } {
  if (d.roadWide !== null) return { cond, unread: false };
  const stamp = (d.sourceStamps ?? []).find((s) => s.family === "autobahn" && s.lastCheckedAt !== null);
  if (stamp?.lastCheckedAt === undefined || stamp.lastCheckedAt === null) return { cond: { ...cond, stale: true }, unread: true };
  const at = stamp.lastCheckedAt;
  // the Stand is that read alone: it stands as the answer's only freshness entry, so no other family's instant is shown
  const freshness = [{ family: MOTORWAY_STAND_FAMILY, dataAsOf: at, stale: stamp.possiblyStale }];
  return { cond: { ...cond, meta: { ...cond.meta, generatedAt: at, asOf: at, freshness }, heldMs: 0, stale: cond.stale || stamp.possiblyStale }, unread: false };
}

/**
 * The counts the page says of the road, as the lamp counts them: the road operator's road-wide ones with the jams and
 * closures of the police and Land messages beside them (the API leaves out a message of an event the operator reports).
 * A kind both hold none of, though its card lists a report in force, is one at least: the first line said "nothing
 * reported" under a red lamp, over a listed closure. None without the road's reading.
 */
export function countsOf(d: Conditions, now: Date): RoadCounts & { readonly warnings: number } {
  if (d.roadWide === null) return { closures: 0, jams: 0, warnings: 0, roadworks: 0 };
  const { police, ...w } = d.roadWide;
  const least = (card: SituationCard, n: number): number => (n === 0 && d.situations.some((s) => SITUATION_CARD(s) === card && rowNow(s, now) === "in_force") ? 1 : n);
  return { closures: least("closures", w.closures + (police?.closures ?? 0)), jams: least("jams", w.jams + (police?.jams ?? 0)), warnings: least("warnings", w.warnings), roadworks: least("roadworks", w.roadworks) };
}

type SituationCard = "closures" | "jams" | "roadworks" | "warnings";

/**
 * A report's card, or null for none (0.11.7's `listsOf`): the closures are the Autobahn GmbH closure list's (the count
 * `roadWide.closures` gives) and the blocked works; a closure from another of its lists is on no card, as 0.11.7 showed
 * it nowhere. The ramp closures (`closure_entry_exit`) are on none either: 0.11.7 never read that list (it read the
 * warning, roadworks and closure lists alone). A situation that states no list (another publisher, or an answer before
 * Release B) keeps its closure on the card.
 */
export const SITUATION_CARD = (s: { readonly kind: string; readonly blocked: boolean; readonly autobahnList?: string | null }): SituationCard | null =>
  s.autobahnList === "closure_entry_exit"
    ? null
    : s.kind === "closure"
    ? s.autobahnList === undefined || s.autobahnList === null || s.autobahnList === "closure"
      ? "closures"
      : null
    : s.kind === "jam"
      ? "jams"
      : s.kind === "roadworks"
        ? s.blocked
          ? "closures"
          : "roadworks"
        : "warnings";

/** The read's situations a card holds: a closure on no card is dropped on admission, before anything counts, places or maps it. */
const cardedOf = (d: Conditions): Conditions => (d.situations.every((s) => SITUATION_CARD(s) !== null) ? d : { ...d, situations: d.situations.filter((s) => SITUATION_CARD(s) !== null) });

export const CARD_ORDER = ["closures", "jams", "warnings", "roadworks"] as const;

const ROW_PREFIX = { closures: "c", jams: "j", roadworks: "r", warnings: "x" } as const;

/**
 * An exit page's live rows (#901's one rule, 0.11.7's `inStretch` with lo = hi = the junction): the reports and the
 * announced items whose nearest junction is the page's, the road-wide counts the kept rows' own; a row with no point
 * is no row of any junction.
 */
export function stretchConditionsOf(d: Conditions, js: readonly Junction[], id: string, now: Date): Conditions {
  const ours = (at: { readonly lat: number; readonly lon: number } | null): boolean => nearestJunction(js, at)?.id === id;
  const situations = d.situations.filter((s) => ours(s.location));
  const n = (card: SituationCard): number => situations.filter((s) => SITUATION_CARD(s) === card && !closureIdle(s, now)).length;
  const roadWide = d.roadWide === null ? null : { closures: n("closures"), jams: n("jams"), warnings: n("warnings"), roadworks: n("roadworks") };
  const point = (x: RoadStatusItem): { lat: number; lon: number } | null => (typeof x.lat === "number" && typeof x.lon === "number" ? { lat: x.lat, lon: x.lon } : null);
  const roadStatus = d.roadStatus === null ? null : { ...d.roadStatus, items: d.roadStatus.items.filter((x) => ours(point(x))) };
  return { ...d, situations, roadWide, roadStatus };
}

/** Every report with its card and its row's anchor, in the cards' order: the rows, the map's marks and the questions read one list. */
export function placedOf(d: Conditions): PlacedReport[] {
  return CARD_ORDER.flatMap((card) => d.situations.filter((s) => SITUATION_CARD(s) === card).map((s, i) => ({ s, card, anchor: `mw-${ROW_PREFIX[card]}${String(i)}` })));
}
