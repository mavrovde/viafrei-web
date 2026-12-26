/** The head under "reported now": the counts, the counts and delays per direction, the next planned closure. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, lacksSources } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { directionHtml, phaseOf, type Situation, whereHtml } from "../../blocks/entry.js";
import { freshHtml } from "../../blocks/motorway-card.js";
import { measuredHtml, measuredOf } from "../../blocks/motorway-measured.js";
import { MOTORWAY_STAND_FAMILY, standOf } from "../../home/germany-now.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { ampelHtml } from "./ampel.js";
import { withHtml } from "./card-parts.js";
import { type AutobahnSight, type Conditions, countsOf, type RoadStatusItem, SITUATION_CARD } from "./conditions.js";
import { isPlannedClosure, plannedSituation } from "./planned.js";
import { plannedWhat } from "./reports.js";
import type { Junction } from "./route.js";
import { timelineHtml } from "./timeline.js";

/**
 * The Ampel and "reported now": a kept answer past its life is said to be old and shows no lamp, no hour and no live
 * row (never an old state as current); a fresh one its lamp, its quiet line when nothing is reported, and today's hours.
 */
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
};

/** The main app's `motorwayCountsText`: "2 Sperrungen · 1 Stau · 4 Baustellen", the warnings only when there are some; no zero with a source missing (`gap`). */
function liveCountsText(lang: Lang, c: { readonly closures: number; readonly jams: number; readonly warnings: number; readonly roadworks: number }, gap = false): string {
  const n = BLOCKS_COPY[lang].mw.page.n;
  return (["closures", "jams", "warnings", "roadworks"] as const).filter((k) => c[k] > 0 || (k !== "warnings" && !gap)).map((k) => plural(lang, n[k], c[k])).join(" · ");
}

/**
 * The head line under "reported now" (prod 0.11.7's digest `liveHtml` head: `motorway__counts`, `headerHtml`,
 * `jamTotalsHtml`), from the conditions this page already read: the road-wide counts (of the whole works' time, so said as counted, in force and planned) with their sign; the counts per
 * direction and the jams' delay per direction, both only when the read holds every report the counts count (a split of
 * a part would be a guess); and the next planned full closure of `roadStatus`.
 */
export function liveHeadLine(lang: Lang, d: Conditions, cond: BlockRead, now: Date): string {
  if (d.roadWide === null) return "";
  const w = countsOf(d, now);
  const head = `<p class="motorway__counts"><strong>${esc(fill(BLOCKS_COPY[lang].mw.page.counted, { counts: liveCountsText(lang, w, lacksSources(cond)) }))}</strong> ${freshHtml(lang, cond, now)}</p>`;
  const byCard = { closures: 0, jams: 0, warnings: 0, roadworks: 0 };
  for (const s of d.situations) {
    const k = SITUATION_CARD(s);
    if (k !== null) byCard[k] += 1;
  }
  const whole = byCard.closures === w.closures && byCard.jams === w.jams && byCard.roadworks === w.roadworks;
  const dirOf = (s: Situation): string | null => (s.directionText === null || s.directionText.trim() === "" ? null : s.directionText.trim());
  return head + (whole ? byDirectionHtml(lang, d, dirOf, lacksSources(cond)) : "") + nextClosureHtml(lang, d, now) + (byCard.jams > 0 && byCard.jams === w.jams ? jamTotalsHtml(lang, d, dirOf) : "");
}

/** The counts per direction (the digest's `headerHtml`): only when two directions or more hold something. */
function byDirectionHtml(lang: Lang, d: Conditions, dirOf: (s: Situation) => string | null, gap: boolean): string {
  const c = BLOCKS_COPY[lang].mw.page;
  const by = new Map<string | null, { closures: number; jams: number; roadworks: number }>();
  for (const s of d.situations) {
    const k = SITUATION_CARD(s);
    if (k === null || k === "warnings") continue;
    const key = dirOf(s);
    const e = by.get(key) ?? { closures: 0, jams: 0, roadworks: 0 };
    e[k] += 1;
    by.set(key, e);
  }
  const rows = [...by].filter(([, e]) => e.closures + e.jams + e.roadworks > 0);
  if (rows.length < 2) return "";
  const lis = rows.map(([dir, e]) => `<li>${withHtml(c.direction, { counts: liveCountsText(lang, { ...e, warnings: 0 }, gap) }, "dir", dir === null ? esc(c.noDirection) : nameHtml(dir))}</li>`);
  return `<h3 class="motorway__h">${esc(c.byDirection)}</h3><ul class="motorway__dirs">${lis.join("")}</ul>`;
}

/** When a planned closure begins: the phase's own start where the answer states one. */
const beginOf = (x: RoadStatusItem): number => {
  const phase = phaseOf(x);
  return phase === null ? Date.parse(x.from ?? "") : (phase.from?.getTime() ?? Number.NaN);
};

/** The next planned full closure that has not begun: its lead and direction as the planned card names them, its start. */
function nextClosureHtml(lang: Lang, d: Conditions, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.page;
  let next: RoadStatusItem | null = null;
  for (const x of d.roadStatus?.items ?? []) {
    const t = x.status === "planned" && isPlannedClosure(x) ? beginOf(x) : Number.NaN;
    if (Number.isFinite(t) && t >= now.getTime() && (next === null || t < beginOf(next))) next = x;
  }
  if (next === null) return "";
  // the closure named as its entry names it (#449): its stretch and direction in the page's words, never the German title
  const s = plannedSituation(next, 0);
  const sub = (next.subtitle ?? "").trim();
  const where = s.position?.junctionFrom == null ? [plannedWhat(lang, next), ...(sub === "" ? [] : [nameHtml(sub)])].join(" · ") : [whereHtml(lang, s), directionHtml(lang, s)].filter((x) => x !== "").join(" · ");
  return `<p class="motorway__next">${withHtml(c.nextClosure, { t: berlinWhen(lang, new Date(beginOf(next)), now) }, "where", where)}</p>`;
}

/** The jams' delay per named direction (the digest's `jamTotalsHtml`). */
function jamTotalsHtml(lang: Lang, d: Conditions, dirOf: (s: Situation) => string | null): string {
  const c = BLOCKS_COPY[lang].mw.page;
  const by = new Map<string, { n: number; m: number }>();
  for (const s of d.situations) {
    const dir = s.kind === "jam" ? dirOf(s) : null;
    if (dir === null) continue;
    const e = by.get(dir) ?? { n: 0, m: 0 };
    e.n += 1;
    e.m += s.delayMin !== null && s.delayMin > 0 ? s.delayMin : 0;
    by.set(dir, e);
  }
  if (by.size === 0) return "";
  const lis = [...by].map(([dir, e]) => {
    const n = plural(lang, c.n.jams, e.n);
    return `<li>${e.m >= 1 ? withHtml(c.jamTotal, { m: e.m, n }, "dir", nameHtml(dir)) : withHtml(c.jamTotalNoDelay, { n }, "dir", nameHtml(dir))}</li>`;
  });
  return `<h3 class="motorway__h">${esc(c.jamTotalsHead)}</h3><ul class="motorway__dirs motorway__jam-totals">${lis.join("")}</ul>`;
}

export function liveHead(lang: Lang, i: LiveHeadInput, now: Date): string {
  const { road, d, cond, timeline, exit, search, unread, kept, chosen } = i;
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
    return ampelHtml(lang, road, old, cond, now, scope, sight) + `${head}<p class="motorway__note">${esc(note)}</p>`;
  }
  // quiet is the ROAD's (0.11.7's `live.state`): a chosen stretch with nothing on it still has the road-wide counts line,
  // which no stretch splits; only a road with nothing reported anywhere says the quiet line
  const w = countsOf(d, now);
  const gap = lacksSources(cond);
  const quiet = d.situations.length === 0 && w.closures + w.jams + w.warnings + w.roadworks === 0;
  return (
    ampelHtml(lang, road, i.ampel ?? d, cond, now, scope) +
    head +
    (quiet ? "" : liveHeadLine(lang, d, cond, now)) +
    (quiet && !gap ? `<p class="motorway__quiet">${esc(fill(c.quiet, { t: berlinWhen(lang, atOf(cond), now) }))}</p>` : "") +
    // a source that did not answer is said, and nothing here then says that there is no closure
    (gap ? `<p class="motorway__note">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : "") +
    // the measured state of the whole road, under the counts (0.11.7's place for it), a quiet road's too
    measuredHtml(lang, measuredOf(cond.data), now) +
    (exit === null ? timelineHtml(lang, timeline?.data) : "")
  );
}
