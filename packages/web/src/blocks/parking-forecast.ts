/**
 * The publisher's own forecast of how full a car park is (viafrei-web#309, `listParkingOptions` with `include=forecast`):
 * the line a row of the parking card carries after its measured value, never in its place. It is named the publisher's
 * forecast, with the hours it is for and the edition it is from. The one place that reads this part of the answer.
 */
import { esc } from "@viafrei/design";
import { dateTimeFormat } from "../lib/intl-formats.js";
import type { Lang } from "../site/pages.js";
import type { BlockRead } from "./common.js";
import { credits, dayOf, wordOf, type Obj } from "./context-block.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { isObj, objs, str } from "../shared/json.js";

type Band = { readonly from: number; readonly to: number; readonly cls: string };
const DAY_MIN = 1440;
/** How many stretches of hours the line names: the one now and the next one. */
const STRETCHES = 2;

const minutesOf = (v: unknown): number | null => {
  const m = typeof v === "string" ? /^([01]\d|2[0-4]):([0-5]\d)$/u.exec(v) : null;
  return m === null ? null : Number(m[1]) * 60 + Number(m[2]);
};
const clock = (min: number): string => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const berlinMinute = (now: Date): number => {
  const [h, m] = dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(now).split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** The forecast's bands from the one `now` lies in, neighbours of one class as one stretch; none when no band holds `now`. */
function stretchesAt(f: Obj, now: Date): readonly Band[] {
  const at = berlinMinute(now);
  const bands = objs(f["bands"]).flatMap((b): Band[] => {
    const from = minutesOf(b["fromTime"]);
    const end = minutesOf(b["toTime"]);
    const cls = str(b["class"]);
    return from === null || end === null || cls === null ? [] : [{ from, to: end <= from ? end + DAY_MIN : end, cls }];
  });
  const first = bands.findIndex((b) => (at >= b.from && at < b.to) || (at + DAY_MIN >= b.from && at + DAY_MIN < b.to));
  const out: Band[] = [];
  for (const b of first < 0 ? [] : bands.slice(first)) {
    const last = out.at(-1);
    if (last !== undefined && last.to % DAY_MIN !== b.from % DAY_MIN) break;
    if (last?.cls === b.cls) out[out.length - 1] = { ...last, to: last.to + (b.to - b.from) };
    else out.push(b);
  }
  return out.slice(0, STRETCHES);
}

/** The forecast of a row that is shown: its words and its source; null without one for this hour, or without its credit. */
function forecastOf(lang: Lang, r: BlockRead, x: Obj, now: Date): { readonly text: string; readonly family: string } | null {
  const f = isObj(x["forecast"]) ? x["forecast"] : null;
  if (f === null || !credits(r, f["sourceFamily"])) return null;
  const w = BLOCKS_COPY[lang].place.city.forecast;
  const [here, next] = stretchesAt(f, now);
  const cls = wordOf(w.cls, here?.cls ?? null);
  const stand = dayOf(lang, f["validFrom"]);
  if (here === undefined || cls === null || stand === null) return null;
  const hours = (b: Band): string => `${clock(b.from)}–${clock(b.to)}`;
  const later = next === undefined ? null : wordOf(w.cls, next.cls);
  const said = later === null || next === undefined ? cls : `${cls}; ${hours(next)}: ${later}`;
  return { text: fill(w.line, { band: hours(here), cls: said, stand }), family: f["sourceFamily"] };
}

/** The line under a row's own words; "" for a row without a forecast. */
export function forecastHtml(lang: Lang, r: BlockRead, x: Obj, now: Date): string {
  const f = forecastOf(lang, r, x, now);
  return f === null ? "" : ` <span class="pcard__sub" data-forecast>${esc(f.text)}</span>`;
}

/** The sources of the forecasts these rows show, as rows of a card's credits. */
export const forecastFamilies = (lang: Lang, r: BlockRead, rows: readonly Obj[], now: Date): readonly { readonly sourceFamily: string }[] =>
  rows.flatMap((x) => {
    const f = forecastOf(lang, r, x, now);
    return f === null ? [] : [{ sourceFamily: f.family }];
  });
