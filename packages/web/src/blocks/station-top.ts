/**
 * The home's "stations now" block from viafrei-api (viafrei-web#13), the main app's `renderStationTop` in the site:
 * the stations with the most cancelled and late departures, service alerts and lifts out of service now, each chip
 * naming what it counts ("label: number", so no language needs a plural); the station search; the link to every
 * station with their count; the sources.
 *
 * It reads GET /v1/affected-stations with its row fields `slug` and `displayName`, and the count from
 * GET /v1/catalogue/stations. Each outcome says itself: no answer is the
 * block's error state (the site's own, `stationTopError`); a row without a slug is named but not linked; without the catalogue the link carries no count.
 * Whether the real-time departures are live is read off the answer's stand (its freshest delivering feed, `meta.freshness`), not off its rows, as the main
 * app reads its newest real-time check: a quiet hour with live feeds counts nothing and is still live.
 */
import { restRow, rowsFold } from "../lib/card-rows.js";
import { esc } from "@viafrei/design";
import type { ApiCache, CachedReadOptions } from "../api/cache.js";
import { numberFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import { pathFor, type Lang } from "../site/pages.js";
import { stationPath } from "../site/stations.js";
import { t } from "../i18n/index.js";
import { searchForm, stationTopError } from "../lib/station-top.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { atOf, berlinWhen, contextOf, creditsOf, readBlock, sourcesFoot, type BlockRead } from "./common.js";
import { standOf as answerStand } from "../home/germany-now.js";
import type { BlockHtml } from "./motorway-top.js";

export const STATION_TOP_DESK = 10;
export const AFFECTED_PATH = "/v1/affected-stations" as const;
export const CATALOGUE_PATH = "/v1/catalogue/{kind}" as const;

export type StationTopRow = { readonly name: string; readonly slug: string | null; readonly cancelled: number; readonly late: number; readonly alerts: number; readonly liftsOut: number };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/** The rows with a name; the counts a row lacks are zero. */
export function stationTopRows(data: unknown): readonly StationTopRow[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((x): StationTopRow[] => {
    if (!isObj(x)) return [];
    const name = text(x["displayName"]) ?? text(x["name"]);
    if (name === null) return [];
    return [{ name, slug: text(x["slug"]), cancelled: count(x["cancelled"]), late: count(x["late"]), alerts: count(x["alerts"]), liftsOut: count(x["liftsOut"]) }];
  });
}

/** One station's chips, each naming what it counts. */
export function stationChips(lang: Lang, r: StationTopRow): string {
  const c = BLOCKS_COPY[lang].stationTop;
  const n = (x: number): string => numberFormat(TAGS[lang]).format(x);
  const chip = (kind: string, words: string, x: number): string => (x > 0 ? `<span class="sttop__chip" data-kind="${kind}">${esc(fill(words, { n: n(x) }))}</span>` : "");
  return chip("cancelled", c.cancelled, r.cancelled) + chip("late", c.late, r.late) + chip("alerts", c.alerts, r.alerts) + chip("lifts", c.lifts, r.liftsOut);
}

/** The catalogue's count from GET /v1/catalogue/stations; null without one. */
export function totalOf(r: BlockRead | null): number | null {
  const n = r !== null && isObj(r.data) ? r.data["total"] : undefined;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : null;
}

/** The answer's stand in Berlin time (its freshest delivering feed's, `answerStand`), or null when it carries none that parses. */
function standOf(lang: Lang, r: BlockRead): string | null {
  const s = answerStand(r.meta);
  return s === null ? null : berlinWhen(lang, new Date(s.at), atOf(r));
}

/** The lead over the list: lifts only or not, with the stand or without a live answer. */
function leadOf(c: (typeof BLOCKS_COPY)[Lang]["stationTop"], liftsOnly: boolean, stand: string | null): string {
  if (liftsOnly) return stand === null ? c.noLive : fill(c.liftsOnly, { t: stand });
  return stand === null ? c.leadAlerts : fill(c.lead, { t: stand });
}

/** One station's list item; past the phone's count it shows on the desk only. */
function stationTopItem(lang: Lang, x: StationTopRow, i: number): string {
  const inner = `<span class="sttop__n" translate="no">${esc(x.name)}</span><span class="sttop__c">${stationChips(lang, x)}</span>`;
  const card = x.slug === null ? `<span class="sttop">${inner}</span>` : `<a class="sttop" href="${esc(stationPath(lang, x.slug))}">${inner}</a>`;
  return `<li${restRow(i)}>${card}</li>`;
}

/** The block from the stations' read (null: no answer and nothing kept) and the catalogue's count (null: unknown). */
export function renderStationTop(lang: Lang, r: BlockRead | null, total: number | null): BlockHtml {
  const c = BLOCKS_COPY[lang].stationTop;
  const rows = r === null ? [] : stationTopRows(r.data).filter((x) => x.cancelled + x.late + x.alerts + x.liftsOut > 0);
  const liftsOnly = rows.length > 0 && rows.every((x) => x.cancelled + x.late + x.alerts === 0);
  const open = `<section class="station-top" id="station-top" aria-labelledby="station-top-t"><h2 class="station-top__h" id="station-top-t">${esc(liftsOnly ? c.headLifts : c.head)}</h2>`;
  const ctaText = total === null ? t(lang, "now.stationTop.all") : fill(c.cta, { n: numberFormat(TAGS[lang]).format(total) });
  const all = `<p class="station-top__cta"><a class="btn btn--primary" href="${esc(pathFor("stations", lang))}">${esc(ctaText)} →</a></p>`;
  if (r === null) return { html: stationTopError(lang), state: "error" };
  const search = searchForm(lang);
  // the main app's sources foot, as the motorway block beside it in the heat strip (`motorway-top.ts`): the lines a person
  // must see stand (`mustShow`), the rest in "Quellen und Lizenzen" under one line naming every publisher (FS3). The API's
  // answer credits every family its counts read (six lines on the equal world), which open stood 327 px in the strip's
  // narrow column (#1180 AC 5)
  const foot = `<footer class="station-top__foot">${sourcesFoot(lang, creditsOf(contextOf(lang, r)))}</footer>`;
  const stand = standOf(lang, r);
  if (rows.length === 0) {
    const quiet = stand === null ? c.noneNoLive : fill(c.none, { t: stand });
    return { html: `${open}<p class="station-top__none">${esc(quiet)}</p>${search}${all}${foot}</section>`, state: r.stale ? "stale" : "empty" };
  }
  const lead = leadOf(c, liftsOnly, stand);
  const lis = rows.slice(0, STATION_TOP_DESK).map((x, i) => stationTopItem(lang, x, i));
  return {
    html: `${open}<p class="station-top__lead">${esc(lead)}</p><ol class="station-top__list" id="station-top-list" aria-label="${esc(liftsOnly ? c.listLabelLifts : c.listLabel)}">${lis.join("")}</ol>${rowsFold(lang, lis.length, "station-top-list")}${search}${all}${foot}</section>`,
    state: r.stale ? "stale" : "ok",
  };
}

/** The two reads in parallel through the site cache, written as the block. */
export async function fetchStationTopFromApi(lang: Lang, cache: ApiCache, o: Pick<CachedReadOptions, "timeoutMs"> = {}): Promise<BlockHtml> {
  const [stations, catalogue] = await Promise.all([readBlock(cache, lang, AFFECTED_PATH, { limit: STATION_TOP_DESK }, o), readBlock(cache, lang, CATALOGUE_PATH, { kind: "stations", limit: 1 }, o)]);
  return renderStationTop(lang, stations, totalOf(catalogue));
}
