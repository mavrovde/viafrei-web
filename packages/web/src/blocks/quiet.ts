/**
 * THE one rule of "nothing is reported" (viafrei-web#358), on every kind of page and block. The sentence speaks for all the
 * page shows, so it is written only when
 *   - every answer the page shows came, is current and lacks no source;
 *   - the page lists no report, its own or another publisher's;
 *   - the lamp beside it gives no reason.
 * Otherwise the first thing that is known is said, in this order: what is counted, the lamp's reason, that a source is
 * missing, what else the page lists, that nothing listed is in force.
 */
import { type BlockRead, lacksSources } from "./common.js";
import { BLOCKS_COPY, plural } from "./copy.js";
import type { Lang } from "../site/pages.js";

const KINDS = ["closures", "jams", "warnings", "roadworks"] as const;
type ReportKind = (typeof KINDS)[number];
export type Reports = Readonly<Record<ReportKind, number>>;
export const NO_REPORTS: Reports = { closures: 0, jams: 0, warnings: 0, roadworks: 0 };

/** The card a kind of report belongs to; a kind without one of its own is a warning. */
const KIND_CARD: Readonly<Record<string, ReportKind>> = { closure: "closures", jam: "jams", roadworks: "roadworks" };
export const reportCard = (kind: unknown): ReportKind => KIND_CARD[String(kind)] ?? "warnings";
/** How many reports of each card there are among `kinds`. */
export const reportsOfKinds = (kinds: readonly unknown[]): Reports => kinds.map(reportCard).reduce((n, k) => ({ ...n, [k]: n[k] + 1 }), NO_REPORTS);

/** "1 closure, 2 traffic jams", zeros left out; null for none. */
export function reportsText(lang: Lang, n: Reports): string | null {
  const said = KINDS.filter((k) => n[k] > 0).map((k) => plural(lang, BLOCKS_COPY[lang].counts[k], n[k]));
  return said.length === 0 ? null : said.join(", ");
}

/** What a page knows before it may say that nothing is reported; each part null (or left out) where there is none. */
export type Known = {
  /** What it counts, in words. */
  readonly counts?: string | null;
  /** The lamp's first reason. */
  readonly reason?: string | null;
  /** A source, or a whole answer, is missing or old (`gapIn`). */
  readonly gap: boolean;
  /** What it lists beside what it counts. */
  readonly others?: string | null;
  /** That nothing listed is in force. */
  readonly idle?: string | null;
};

const filled = (x: string | null | undefined): string | null => (x === undefined || x === "" ? null : x);
const known = (lang: Lang, k: Known): string | null => filled(k.counts) ?? filled(k.reason) ?? (k.gap ? BLOCKS_COPY[lang].gap.note : null) ?? filled(k.others) ?? filled(k.idle);

/** Whether nothing at all is known, so that nothing is reported. */
export const isQuiet = (lang: Lang, k: Known): boolean => known(lang, k) === null;
/** What is known, or `nothing`, the page's own words for a place where nothing is reported. */
export const saidOr = (lang: Lang, k: Known, nothing: string): string => known(lang, k) ?? nothing;

/** Whether one of the answers a page rests on did not come (null), is old, or lacks a source; one it did not ask for (undefined) says nothing. */
export const gapIn = (...reads: readonly (BlockRead | null | undefined)[]): boolean => reads.some((r) => r === null || (r !== undefined && (r.stale || lacksSources(r))));
