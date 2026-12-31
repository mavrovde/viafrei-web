/** The figures of the first block and of the chips, off the page's answers. */
import { atOf, berlinWhen, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { gapIn } from "../../blocks/quiet.js";
import { arr, isObj, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { StationChips } from "./chips.js";
import { type Departure, departuresOf } from "./departures.js";
import { stationFirstHtml } from "./first.js";
import { liftCountsOf } from "./lifts.js";
import { reportsNear, roadsAheadOnly } from "./roads.js";
import { headerOf, platformsOf, type StationSections } from "./sections.js";

/** The station's lamp on a page kept past its life: a green one is yellow for its limited sight, and no line stands green. */
function oldAmpelOf(a: unknown): unknown {
  if (!isObj(a)) return a;
  const lines = arr(a["lines"]).filter((l) => !isObj(l) || l["lamp"] !== "green");
  const reasons = arr(a["reasons"]);
  const said = reasons.some((x) => isObj(x) && x["kind"] === "sight");
  return { ...a, lamp: a["lamp"] === "green" ? "yellow" : a["lamp"], lines, reasons: said ? reasons : [...reasons, { kind: "sight" }] };
}

/** The first screen's figures from the reads (`stationFirstHtml` writes it): the lamp, the Stand, the lifts, the alerts, the departures. */
export function firstHtml(lang: Lang, page: BlockRead, s: StationSections, lifts: BlockRead | null, now: Date, board: BlockRead | null, cards: { readonly board: string; readonly lifts: string; readonly alerts: string }, lead: string, roads?: BlockRead | null, at: Parameters<typeof reportsNear>[2] = null): string {
  const asOf = Date.parse(str(s["rail_ampel"]?.["asOf"]) ?? "");
  const stand = fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, Number.isNaN(asOf) ? atOf(page) : new Date(asOf), now) });
  const alerts = s["service_alerts"]?.["alerts"];
  return stationFirstHtml(
    lang,
    {
      slug: headerOf(s).slug,
      ampel: page.stale ? oldAmpelOf(s["rail_ampel"]?.["railAmpel"]) : s["rail_ampel"]?.["railAmpel"],
      stand,
      lifts: liftCountsOf(lifts),
      alerts: Array.isArray(alerts) ? alerts.length : null,
      roads: reportsNear(roads ?? null, now, at),
      roadsAhead: roads != null && roadsAheadOnly(roads, now, at) ? berlinWhen(lang, atOf(roads), now) : null,
      gap: gapIn(page, lifts, board, roads) || !Array.isArray(alerts),
      departures: boardDeparturesOf(board),
      hasPlatforms: platformsOf(s).length > 0,
      cards,
      lead,
    },
    now,
  );
}

/** The board's departures; null when it could not be read. */
const boardDeparturesOf = (board: BlockRead | null): readonly Departure[] | null => (board !== null && isObj(board.data) && Array.isArray(board.data["departures"]) ? departuresOf(board.data["departures"]) : null);

/**
 * The chips over the live cards (today's `stationChipsOf`): the page's alerts, the board's cancelled, the lifts out of
 * service, the platforms step-free now of those the inventory assessed (only when it assessed one), the board's Stand.
 */
export function chipsOf(page: BlockRead, s: StationSections, lifts: BlockRead | null, board: BlockRead | null): StationChips {
  const alerts = s["service_alerts"]?.["alerts"];
  const deps = boardDeparturesOf(board);
  const assessed = platformsOf(s).filter((p) => {
    const f = isObj(p["facts"]) ? p["facts"]["stepFree"] : null;
    return typeof f === "boolean" || (typeof f === "string" && f !== "unknown");
  }).length;
  const sf = s["step_free_now"]?.["stepFreeNow"];
  const ok = isObj(sf) && Array.isArray(sf["platforms"]) ? sf["platforms"].length : null;
  return {
    alertsGap: gapIn(page),
    liftsGap: gapIn(lifts),
    alerts: Array.isArray(alerts) ? alerts.length : null,
    cancelled: deps === null ? null : deps.filter((d) => d.cancelled).length,
    liftsOut: liftCountsOf(lifts)?.out ?? null,
    stepFree: ok === null || assessed === 0 ? null : { now: ok, of: assessed },
    liveAt: board === null ? null : atOf(board),
  };
}
