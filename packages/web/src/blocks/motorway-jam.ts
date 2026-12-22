/**
 * A jam row's detail (0.11.7's `trendHtml`, `usualHtml`, `howLongHtml`): whether it grows, whether a jam there is usual at
 * this hour, and how long past jams there lasted, each as the conditions the page already read state it
 * (`data.motorway.events[].jam`, joined to a report by the operator's site ids). A part the answer does not carry is left
 * out, never guessed; a jam of another publisher has none of them and gets no line.
 */
import { esc } from "@viafrei/design";
import { TAGS } from "../lib/dates.js";
import { numberFormat } from "../lib/intl-formats.js";
import type { Lang } from "../site/pages.js";
import { instant } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pad = (n: number): string => String(n).padStart(2, "0");

/** The operator's reports are named `autobahn:<site id>` by the conditions. */
const SITE_PREFIX = "autobahn:";

/** Each report's jam detail, by the report's id. */
export function jamsOf(data: unknown): ReadonlyMap<string, Obj> {
  const m = isObj(data) && isObj(data["motorway"]) ? data["motorway"]["events"] : null;
  const out = new Map<string, Obj>();
  for (const e of Array.isArray(m) ? m : []) {
    if (!isObj(e) || !isObj(e["jam"]) || !Array.isArray(e["siteIds"])) continue;
    for (const id of e["siteIds"]) if (typeof id === "string") out.set(`${SITE_PREFIX}${id}`, e["jam"]);
  }
  return out;
}

/** "wächst (vor 26 Min. ca. 1,7 km)": the minutes counted from the page's clock `at`. */
function trendText(lang: Lang, t: unknown, at: Date): string | null {
  const c = BLOCKS_COPY[lang].mw.jam;
  if (!isObj(t)) return null;
  const words = t["direction"] === "growing" ? c.growing : t["direction"] === "shrinking" ? c.shrinking : t["direction"] === "stable" ? c.stable : null;
  const [earlier, since] = [num(t["earlier"]), instant(t["earlierAt"])];
  if (words === null || earlier === null || since === null) return null;
  const km = (metres: number): string => `${numberFormat(TAGS[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(metres / 1000)} km`;
  const was = t["metric"] === "length" ? fill(c.about, { km: km(earlier) }) : t["metric"] === "delay" ? `+${String(Math.round(earlier / 60))} min` : null;
  return was === null ? null : fill(words, { was, m: Math.max(1, Math.round((at.getTime() - since.getTime()) / 60_000)) });
}

/** Whether a jam there is usual on this weekday in this hour, with the weeks it rests on. */
function usualText(lang: Lang, u: unknown): string | null {
  const c = BLOCKS_COPY[lang].mw.jam;
  if (!isObj(u)) return null;
  const words = u["verdict"] === "usual" ? c.usual : u["verdict"] === "unusual" ? c.unusual : null;
  const [weekday, hour, jw, w] = [num(u["weekday"]), num(u["hour"]), num(u["jamWeeks"]), num(u["weeks"])];
  const day = weekday === null ? undefined : c.weekdays[weekday - 1];
  if (words === null || day === undefined || hour === null || jw === null || w === null) return null;
  return fill(words, { day, from: pad(hour), to: pad((hour + 1) % 24), jw, w });
}

/** How long past jams there lasted on this kind of day, with the count of cases. */
function howLongText(lang: Lang, h: unknown): string | null {
  const c = BLOCKS_COPY[lang].mw.jam;
  if (!isObj(h)) return null;
  const kind = h["dayKind"] === "weekend" ? c.howLongKinds[1] : h["dayKind"] === "weekday" ? c.howLongKinds[0] : undefined;
  const [from, to, n, w] = [num(h["fromHours"]), num(h["toHours"]), num(h["cases"]), num(h["weeks"])];
  if (kind === undefined || from === null || to === null || n === null || w === null) return null;
  return from === to ? fill(c.howLongOne, { kind, h: to, n, w }) : fill(c.howLong, { kind, from, to, n, w });
}

/** The detail line of one jam, or "" when the answer carries none of it. */
export function jamHtml(lang: Lang, jam: Readonly<Obj> | undefined, at: Date): string {
  if (jam === undefined) return "";
  const parts = [trendText(lang, jam["trend"], at), usualText(lang, jam["usual"]), howLongText(lang, jam["howLong"])].filter((x) => x !== null);
  return parts.length === 0 ? "" : `<span class="motorway__jam">${esc(parts.join(" · "))}</span>`;
}
