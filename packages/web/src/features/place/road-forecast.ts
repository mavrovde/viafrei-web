/** The forecast of slippery roads on the warnings card: what the nearest road-weather stations are forecast to have. */
import { esc } from "@viafrei/design";
import { ROAD_FORECAST_READ } from "../../api/trim.js";
import { berlinWhen, DWD_WARNINGS_FAMILY, instant, type BlockRead } from "../../blocks/common.js";
import { capital } from "../../blocks/context-block.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { junctionNameHtml } from "../../blocks/junction-name.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { PAGE_ROWS, pagedRows } from "../../lib/card-rows.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { list, note } from "./card.js";
import type { Row } from "./parts.js";

/** How many hours to come are listed for the nearest station. */
export const ROAD_WEATHER_HOURS = 6;
/** A road class from this one on is slippery: snow, hoar frost, freezing wet, black ice. */
const SLIPPERY_FROM = 3;
const HOUR_MS = 3_600_000;
/** A run older than this is said to be old; one older than a day is not shown. */
const OLD_MS = 4 * HOUR_MS;
const AHEAD_MS = 24 * HOUR_MS;

type Hour = { readonly at: Date; readonly runAt: Date | null; readonly rc: number | null; readonly ts: number | null; readonly air: number | null };

/** A station's hours from the current slot on (never a slot that is over), oldest first. */
function hoursOf(station: Row, now: Date): readonly Hour[] {
  const from = Math.floor(now.getTime() / 60_000) * 60_000;
  return objs(station["hours"])
    .flatMap((h) => {
      const at = instant(h["validAt"]);
      return at === null || at.getTime() < from ? [] : [{ at, runAt: instant(h["runAt"]), rc: num(h["roadCondition"]), ts: num(h["surfaceTempC"]), air: num(h["airTempC"]) }];
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** What the block says, in the page's words. */
export type RoadsAhead = {
  /** That it is a model's forecast, and of which run. */
  readonly head: string;
  /** Whether that run is old. */
  readonly old: boolean;
  /** The nearest station and its next hours. */
  readonly nearest: { readonly name: string; readonly hours: readonly { readonly when: string; readonly says: string }[] };
  /** Each station with its first slippery hour (null: none); empty when no station has one. */
  readonly stations: readonly { readonly name: string; readonly where: string; readonly slip: string | null }[];
  /** That none is slippery until then. */
  readonly none: string;
};

const degrees = (lang: Lang, v: number): string => numberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.round(v * 10) / 10).replace(/^-/, "−");

/** The forecast of a weather answer, a warning in force or none; null when no station has an hour to come, or the run is older than a day. */
export function roadsAheadOf(lang: Lang, r: BlockRead, now: Date): RoadsAhead | null {
  const c = BLOCKS_COPY[lang].mw.roadWeather;
  const stations = (isObj(r.data) ? objs(r.data["roadForecast"]) : []).slice(0, ROAD_FORECAST_READ).map((s) => ({ s, hours: hoursOf(s, now) }));
  const [nearest] = stations;
  const first = nearest?.hours[0];
  if (nearest === undefined || first === undefined) return null;
  const runAt = first.runAt ?? first.at;
  const age = now.getTime() - runAt.getTime();
  if (age > AHEAD_MS) return null;
  const until = new Date(now.getTime() + AHEAD_MS);
  const road = (rc: number | null): string => (rc === null ? c.clsNone : (c.cls[rc] ?? c.clsNone));
  const surface = (ts: number | null): string => (ts === null ? c.tempNone : fill(c.temp, { v: degrees(lang, ts) }));
  const slips = stations.map(({ s, hours }) => ({ s, slip: hours.find((h) => h.at <= until && h.rc !== null && h.rc >= SLIPPERY_FROM) }));
  return {
    head: fill(c.head, { t: berlinWhen(lang, runAt, now) }),
    old: age > OLD_MS,
    nearest: {
      name: str(nearest.s["name"]) ?? "",
      hours: nearest.hours.slice(0, ROAD_WEATHER_HOURS).map((h) => ({ when: berlinWhen(lang, h.at, now), says: `${h.air === null ? "" : `${fill(c.air, { v: degrees(lang, h.air) })} · `}${surface(h.ts)}, ${road(h.rc)}` })),
    },
    stations: slips.every((x) => x.slip === undefined)
      ? []
      : slips.map(({ s, slip }) => {
          const m = num(s["distanceM"]);
          const segment = s["segmentType"] === 2 ? c.segment.bridge : c.segment.road;
          return { name: str(s["name"]) ?? "", where: m === null ? segment : `${segment}, ${distanceText(lang, m)}`, slip: slip === undefined ? null : fill(c.slip, { t: berlinWhen(lang, slip.at, now), cls: road(slip.rc), temp: surface(slip.ts) }) };
        }),
    none: fill(c.noSlip, { t: berlinWhen(lang, until, now) }),
  };
}

export function roadsAheadHtml(lang: Lang, f: RoadsAhead): string {
  const c = BLOCKS_COPY[lang].mw.roadWeather;
  const hours = f.nearest.hours.map((h) => `<li><span class="num">${esc(h.when)}</span> ${esc(h.says)}</li>`);
  const stations = f.stations.map((s) => `<li>${nameHtml(s.name)} (${esc(s.where)}) · ${s.slip === null ? esc(f.none) : `<strong>${esc(s.slip)}</strong>`}</li>`);
  return (
    `<div><p class="pcard__subhead">${f.old ? `${esc(c.stale)} ` : ""}${esc(f.head)}</p>` +
    `<p class="pcard__note">${fillHtml(c.hoursHead, { station: junctionNameHtml(lang, f.nearest.name) })}</p>` +
    pagedRows(lang, hours, '<ul class="pcard__deps">', PAGE_ROWS, "pcard-warnings-hours-rest") +
    (stations.length === 0 ? note(`${capital(lang, f.none)}.`) : list(stations, "slippery") + note(c.slipNote)) +
    `${note(c.point)}</div>`
  );
}

const FIRST_ROAD_FORECAST = "dwd_road_forecast";
/**
 * The sources of the road forecast shown, as rows of the card's credits: those its stations name; while the API names
 * none, the DWD's forecast when the answer credits it, else every weather line of the answer but the warnings' own.
 */
export function forecastSources(r: BlockRead): readonly Row[] {
  const d = isObj(r.data) ? r.data : {};
  const named = objs(d["roadForecast"]).filter((x) => typeof x["sourceFamily"] === "string");
  if (named.length > 0) return named;
  const all = r.meta.attribution.filter((a) => a.domain === "weather").map((a) => a.family);
  if (all.includes(FIRST_ROAD_FORECAST)) return [{ sourceFamily: FIRST_ROAD_FORECAST }];
  const warned = new Set([DWD_WARNINGS_FAMILY, ...objs(d["warnings"]).map((w) => w["sourceFamily"])]);
  return all.filter((f) => !warned.has(f)).map((f) => ({ sourceFamily: f }));
}
