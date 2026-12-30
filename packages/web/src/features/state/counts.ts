/** A Land's motorway reports as counts: by road, summed, in words, and the lamp above them. */
import type { StatusLamp } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, lacksSources, readAt } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { gapIn, type Known, reportsOfKinds, reportsText } from "../../blocks/quiet.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { reasonOfLamp } from "../motorway/ampel.js";
import { closureIdle, greenText, lampedNow } from "../situation/lamp.js";
import { rowNow } from "../situation/phase.js";

const KINDS = ["closures", "jams", "warnings", "roadworks"] as const;
type Kind = (typeof KINDS)[number];
export type KindCounts = Readonly<Record<Kind, number>>;
export type RoadCounts = KindCounts & { readonly road: string };

export const total = (c: KindCounts): number => KINDS.reduce((n, k) => n + c[k], 0);
const countsBy = (of: (kind: Kind) => number): KindCounts => ({ closures: of("closures"), jams: of("jams"), warnings: of("warnings"), roadworks: of("roadworks") });

/** The counts of an answer's row; null when one of them is missing. */
export function countsOf(v: unknown): KindCounts | null {
  if (!isObj(v)) return null;
  const counts = countsBy((k) => num(v[k]) ?? -1);
  return KINDS.every((k) => counts[k] >= 0) ? counts : null;
}

/** The `roads` of a Land's answer; null when the answer does not carry it. */
export function roadsOf(data: unknown): readonly RoadCounts[] | null {
  if (!isObj(data) || !Array.isArray(data["roads"])) return null;
  return data["roads"].flatMap((r) => {
    const counts = countsOf(r);
    const road = isObj(r) ? str(r["road"]) : null;
    return counts === null || road === null ? [] : [{ road, ...counts }];
  });
}

/** The Land's counts: the sum of its roads. */
export const landCountsOf = (roads: readonly RoadCounts[]): KindCounts => countsBy((k) => roads.reduce((n, r) => n + r[k], 0));

/** "Vollsperrungen: 1, Staus: 2", zeros left out; empty when nothing is in force. */
export function countsText(lang: Lang, c: KindCounts): string {
  const t = BLOCKS_COPY[lang].state;
  const nf = numberFormat(TAGS[lang], {});
  return KINDS.filter((k) => c[k] > 0)
    .map((k) => fill(t[k], { n: nf.format(c[k]) }))
    .join(", ");
}

/** The API's lamp as the page's: yellow is amber; anything else unknown. */
export function lampOf(v: unknown): StatusLamp {
  if (v === "red" || v === "amber" || v === "green") return v;
  return v === "yellow" ? "amber" : "unknown";
}

/** What the Land's motorways are now. `listing`: the answer states them and is still current; `gap`: a source is missing from it. */
export type LandNow = { /** What is known before the Land may be told quiet, in the page's language. */ readonly known: (lang: Lang) => Known; readonly roads: readonly RoadCounts[] | null; readonly counts: KindCounts | null; readonly lamp: StatusLamp; readonly listing: boolean; readonly gap: boolean };

/** The Land's motorways as the page's own read states them, judged at `now`: only a current answer lights the lamp. `also`: the other answers the page lists reports from. */
export function landNowOf(r: BlockRead, now: Date, also: readonly (BlockRead | null)[] = []): LandNow {
  const data = lampedNow(r.data, now, readAt(r));
  const roads = roadsOf(data);
  const listing = roads !== null && !r.stale;
  const counts = roads === null ? null : landCountsOf(roads);
  const rows = objs(isObj(data) ? data["situations"] : null);
  const gap = lacksSources(r);
  const known = (lang: Lang): Known => ({
    counts: counts === null ? null : countsText(lang, counts),
    reason: isObj(data) && Array.isArray(data["lampReasons"]) ? reasonOfLamp(lang, data as Parameters<typeof reasonOfLamp>[1], now) : null,
    gap: gap || gapIn(...also),
    others: reportsText(lang, reportsOfKinds(rows.filter((s) => rowNow(s, now) === "in_force").map((s) => s["kind"]))),
    idle: rows.some((s) => closureIdle(s, now)) ? fill(greenText(lang, rows, now), { t: berlinWhen(lang, atOf(r), now) }) : null,
  });
  return { known, roads, counts, lamp: listing && isObj(data) ? lampOf(data["lamp"]) : "unknown", listing, gap };
}
