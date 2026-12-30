/** The head under "reported now": the counts, the counts and delays per direction, the next planned closure. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, lacksSources } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { freshHtml } from "../../blocks/motorway-card.js";
import { measuredHtml, measuredOf } from "../../blocks/motorway-measured.js";
import { gapIn, isQuiet, NO_REPORTS, reportsText } from "../../blocks/quiet.js";
import { MOTORWAY_STAND_FAMILY, standOf } from "../../shared/answer-meta.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { phaseOf } from "../situation/phase.js";
import type { Situation } from "../situation/situation.js";
import { directionHtml, whereHtml } from "../situation/where.js";
import { ampelHtml } from "./ampel.js";
import { type AutobahnSight, type Conditions, countsOf, type RoadStatusItem, SITUATION_CARD } from "./conditions.js";
import { type Heard, heardText } from "./heard.js";
import { isPlannedClosure, plannedSituation } from "./planned.js";
import { plannedWhat } from "./reports.js";
import type { Junction } from "./route.js";
import { timelineHtml } from "./timeline.js";

/** What the head is written from. */
type LiveHeadInput = {
  readonly road: string;
  readonly d: Conditions;
  readonly cond: BlockRead;
  readonly timeline: BlockRead | null;
  readonly exit: Junction | null;
  /** The search box's slot, before the heading. */
  readonly search: string;
  /** Autobahn GmbH was never read for this road. */
  readonly unread: boolean;
  /** The answer is a kept one past its life. */
  readonly kept: boolean;
  /** A stretch or a direction the address chose: the Ampel judges that choice (the digest's `pageAmpel` scope). */
  readonly chosen: boolean;
  /** An exit page's junction's conditions: its Ampel's lamp and reasons. */
  readonly ampel?: Conditions | null;
  /** What the page lists beside the conditions' reports. */
  readonly heard: Heard;
};

/** The main app's `motorwayCountsText`: "2 Sperrungen · 1 Stau · 4 Baustellen", the warnings only when there are some; no zero with a source missing (`gap`). */
function liveCountsText(lang: Lang, c: { readonly closures: number; readonly jams: number; readonly warnings: number; readonly roadworks: number }, gap = false): string {
  const n = BLOCKS_COPY[lang].mw.page.n;
  return (["closures", "jams", "warnings", "roadworks"] as const).filter((k) => c[k] > 0 || (k !== "warnings" && !gap)).map((k) => plural(lang, n[k], c[k])).join(" · ");
}

/** What the reports hold, in all and per named direction (null: those that name none), the directions in the reports' order. */
type Tally = { readonly closures: number; readonly jams: number; readonly roadworks: number; /** The jams' stated delays together. */ readonly delayMin: number };
type DirectionTally = Tally & { readonly direction: string | null };
export function talliesOf(situations: readonly Situation[]): { readonly all: Tally; readonly byDirection: readonly DirectionTally[] } {
  const none: Tally = { closures: 0, jams: 0, roadworks: 0, delayMin: 0 };
  const plus = (t: Tally, s: Situation, card: "closures" | "jams" | "roadworks"): Tally => ({ ...t, [card]: t[card] + 1, delayMin: t.delayMin + (s.kind === "jam" ? Math.max(0, s.delayMin ?? 0) : 0) });
  let all = none;
  const by = new Map<string | null, Tally>();
  for (const s of situations) {
    const card = SITUATION_CARD(s);
    if (card === null || card === "warnings") continue;
    const direction = (s.directionText ?? "").trim() || null;
    all = plus(all, s, card);
    by.set(direction, plus(by.get(direction) ?? none, s, card));
  }
  return { all, byDirection: [...by].map(([direction, t]) => ({ ...t, direction })) };
}

/**
 * The head line under "reported now" (prod 0.11.7's digest `liveHtml` head: `motorway__counts`, `headerHtml`,
 * `jamTotalsHtml`), from the conditions this page already read: the road-wide counts (of the whole works' time, so said as counted, in force and planned) with their sign; the counts per
 * direction and the jams' delay per direction, both only when the read holds every report the counts count (a split of
 * a part would be a guess); and the next planned full closure of `roadStatus`.
 */
export function liveHeadLine(lang: Lang, d: Conditions, cond: BlockRead, now: Date, gap = lacksSources(cond)): string {
  if (d.roadWide === null) return "";
  const w = countsOf(d, now);
  const { all, byDirection } = talliesOf(d.situations);
  const wholeJams = all.jams === w.jams;
  const whole = wholeJams && all.closures === w.closures && all.roadworks === w.roadworks;
  return (
    `<p class="motorway__counts"><strong>${esc(fill(BLOCKS_COPY[lang].mw.page.counted, { counts: liveCountsText(lang, w, gap) }))}</strong> ${freshHtml(lang, cond, now)}</p>` +
    (whole ? byDirectionHtml(lang, byDirection, gap) : "") +
    nextClosureHtml(lang, nextClosureOf(d.roadStatus?.items ?? [], now), now) +
    (wholeJams ? jamTotalsHtml(lang, d.situations) : "")
  );
}

/** The counts per direction (the digest's `headerHtml`): only when two directions or more hold something. */
function byDirectionHtml(lang: Lang, by: readonly DirectionTally[], gap: boolean): string {
  if (by.length < 2) return "";
  const c = BLOCKS_COPY[lang].mw.page;
  const rows = by.map((t) => `<li>${fillHtml(c.direction, { dir: t.direction === null ? esc(c.noDirection) : nameHtml(t.direction) }, { counts: liveCountsText(lang, { ...t, warnings: 0 }, gap) })}</li>`);
  return `<h3 class="motorway__h">${esc(c.byDirection)}</h3><ul class="motorway__dirs">${rows.join("")}</ul>`;
}

/** The jams' delay per named direction (the digest's `jamTotalsHtml`). */
function jamTotalsHtml(lang: Lang, situations: readonly Situation[]): string {
  const c = BLOCKS_COPY[lang].mw.page;
  // counted of the jams alone, so the directions stand in the order of their first jam
  const rows = talliesOf(situations.filter((s) => s.kind === "jam")).byDirection.flatMap((t) => {
    if (t.direction === null) return [];
    const n = plural(lang, c.n.jams, t.jams);
    return [`<li>${t.delayMin >= 1 ? fillHtml(c.jamTotal, { dir: nameHtml(t.direction) }, { m: t.delayMin, n }) : fillHtml(c.jamTotalNoDelay, { dir: nameHtml(t.direction) }, { n })}</li>`];
  });
  return rows.length === 0 ? "" : `<h3 class="motorway__h">${esc(c.jamTotalsHead)}</h3><ul class="motorway__dirs motorway__jam-totals">${rows.join("")}</ul>`;
}

/** The next planned full closure that has not begun, with its start: the phase's own where the answer states one. */
export function nextClosureOf(items: readonly RoadStatusItem[], now: Date): { readonly item: RoadStatusItem; readonly begins: Date } | null {
  const beginOf = (x: RoadStatusItem): number => {
    const phase = phaseOf(x);
    return phase === null ? Date.parse(x.from ?? "") : (phase.from?.getTime() ?? Number.NaN);
  };
  const ahead = items.filter((x) => x.status === "planned" && isPlannedClosure(x)).map((item) => ({ item, t: beginOf(item) })).filter((x) => x.t >= now.getTime());
  const first = ahead.reduce<(typeof ahead)[number] | null>((a, x) => (a === null || x.t < a.t ? x : a), null);
  return first === null ? null : { item: first.item, begins: new Date(first.t) };
}
/** It is named as its entry names it (#449): its stretch and direction in the page's words, never the German title. */
function nextClosureHtml(lang: Lang, next: ReturnType<typeof nextClosureOf>, now: Date): string {
  if (next === null) return "";
  const s = plannedSituation(next.item, 0);
  const sub = (next.item.subtitle ?? "").trim();
  const where = s.position?.junctionFrom == null ? [plannedWhat(lang, next.item), sub === "" ? "" : nameHtml(sub)] : [whereHtml(lang, s), directionHtml(lang, s)];
  return `<p class="motorway__next">${fillHtml(BLOCKS_COPY[lang].mw.page.nextClosure, { where: where.filter((x) => x !== "").join(" · ") }, { t: berlinWhen(lang, next.begins, now) })}</p>`;
}

/**
 * The Ampel and "reported now": a kept answer past its life is said to be old and shows no lamp, no hour and no live
 * row (never an old state as current); a fresh one its lamp, its quiet line when nothing is reported, and today's hours.
 */
export function liveHead(lang: Lang, i: LiveHeadInput, now: Date): string {
  const { road, d, cond, timeline, exit, search, unread, kept, chosen, heard } = i;
  const c = BLOCKS_COPY[lang].mw.page;
  const scope = exit === null && !chosen ? "road" : "choice";
  const head = `${search}<h2 class="motorway__h2" id="motorway-now-t">${esc(c.now)}</h2>`;
  // today's page keeps its Ampel whatever the live state (its sight says the Autobahn GmbH is not read or old) and
  // only says so under "reported now"; a kept answer past its life states no lamp or reason of its own as current
  if (unread || cond.stale) {
    const at = new Date(standOf(cond.meta, MOTORWAY_STAND_FAMILY)?.at ?? cond.meta.generatedAt);
    const old: Conditions = kept ? { ...d, lamp: "amber", lampReasons: [] } : d;
    const sight: AutobahnSight = unread ? { state: "missing" } : { state: "stale", at };
    const note = unread ? c.liveError : fill(c.stale, { t: berlinWhen(lang, at, now) });
    return ampelHtml(lang, road, old, cond, now, scope, sight, exit === null) + `${head}<p class="motorway__note">${esc(note)}</p>`;
  }
  // quiet is the ROAD's (0.11.7's `live.state`): a chosen stretch with nothing on it still has the road-wide counts line,
  // which no stretch splits; only a road with nothing reported anywhere says the quiet line
  const w = countsOf(d, now);
  const { gap } = heard;
  const others = heardText(lang, heard);
  const quiet = d.situations.length === 0 && w.closures + w.jams + w.warnings + w.roadworks === 0;
  return (
    ampelHtml(lang, road, i.ampel ?? d, cond, now, scope, null, exit === null, { gap: gap || heard.weatherGap, others }) +
    head +
    // the counts of the whole road are the road's page's to say
    (quiet || exit !== null ? "" : liveHeadLine(lang, d, cond, now, gap)) +
    (quiet && isQuiet(lang, { gap, others }) ? `<p class="motorway__quiet">${esc(fill(c.quiet, { t: berlinWhen(lang, atOf(cond), now) }))}</p>` : "") +
    // a source that did not answer is said, and nothing here then says that there is no closure
    (gap ? `<p class="motorway__note">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : "") +
    // the measured state of the whole road, under the counts (0.11.7's place for it), a quiet road's too
    (exit === null ? measuredHtml(lang, measuredOf(cond.data), now) + timelineHtml(lang, timeline?.data, { gap: gap || gapIn(timeline), others: reportsText(lang, { ...NO_REPORTS, jams: w.jams + heard.reports.jams }) }) : "")
  );
}
