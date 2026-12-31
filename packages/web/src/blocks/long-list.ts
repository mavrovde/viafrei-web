/**
 * A list longer than one answer of the API: read to its end, or as far as the page's choice among it needs, or said to be
 * incomplete. The API answers a page at a time in its own order (severity, road, id). Taking the longest of the first
 * pages says something false once the list is longer than they are, so a list the API narrows by hours is narrowed: the
 * first page already names as many long rows as are shown, and none of the longest is shorter than the last of them, so
 * the list is asked again from its hours on. Where that narrows nothing, and for a list without hours, the next page is
 * read.
 *
 * One exception: a row folded of two sources that state different ends has the end of the source that goes first, and of
 * a list asked from more hours on only the other source's longer row may come. The rows read before stand beside it, so
 * it is wrong only where the row of the source that goes first is on no page read.
 *
 * At most `reads` reads, all within one time (`WEB_LONG_LIST_MS`, or the caller's if that is shorter; the first read alone
 * has the caller's whole time, as the page has nothing without it), and none started with too little of it left. A list
 * not read to that end is `cut`: the page says that entries may be missing, never that there are none.
 */
import { LIMITER_MIN_START_MS } from "../api/cache.js";
import type { ApiGetPath } from "../api/client.js";
import { logLine } from "../lib/log.js";
import { budgetLeft } from "../lib/page-budget.js";
import { SETTINGS } from "../lib/settings.js";
import { isObj, nonEmpty, objs } from "../shared/json.js";
import { type BlockRead, readAt } from "./common.js";

/** The most hours the API narrows a list by (`min_duration_h`, `min_age_h`). */
const MOST_HOURS = 8760;

export type LongList = {
  readonly reads: number;
  /** The time of a caller's read. */
  readonly timeoutMs?: number | undefined;
  /** For a list the API narrows by hours: the fewest that count, how many rows are shown, and the hours of those rows of the pages read, the longest first, as the page itself counts and folds them. */
  readonly narrow?: { readonly fewest: number; readonly shown: number; readonly hoursOf: (pages: readonly BlockRead[]) => readonly number[] };
};
/** One read of the list: from so many hours on (null: a list without), from a page's cursor, in its time. */
type AskPage = (q: { readonly hours: number | null; readonly cursor: string | null; readonly time: { readonly timeoutMs?: number } }) => Promise<BlockRead | null>;
/** The pages read (null: no answer and nothing kept); `cut`: rows that belong to the list may be missing. */
export type LongListRead = { readonly pages: readonly BlockRead[] | null; readonly cut: boolean };

/** The hours the longest rows shown have at least, in whole days, so that two visitors ask the same; the same hours where that narrows nothing. */
function narrowed(n: NonNullable<LongList["narrow"]>, hours: number, pages: readonly BlockRead[]): number {
  const last = n.hoursOf(pages)[n.shown - 1] ?? 0;
  return Math.max(hours, Math.min(Math.floor(last / 24) * 24, MOST_HOURS));
}

export async function readLongList(path: ApiGetPath, list: LongList, ask: AskPage): Promise<LongListRead> {
  const endsAt = Date.now() + Math.min(SETTINGS.longListMs, list.timeoutMs ?? Number.POSITIVE_INFINITY);
  const pages: BlockRead[] = [];
  let hours = list.narrow?.fewest ?? null;
  let cursor: string | null = null;
  let time: { readonly timeoutMs?: number } = list.timeoutMs === undefined ? {} : { timeoutMs: list.timeoutMs };
  while (pages.length < list.reads) {
    const page = await ask({ hours, cursor, time });
    // a first page not given is no answer; a later one leaves the pages read
    if (page === null) return { pages: pages.length === 0 ? null : pages, cut: true };
    pages.push(page);
    cursor = nonEmpty(page.meta.nextCursor);
    if (cursor === null) return { pages, cut: false };
    const next = list.narrow === undefined || hours === null ? null : narrowed(list.narrow, hours, pages);
    if (next !== hours) cursor = null;
    hours = next;
    const left = budgetLeft(endsAt);
    if (left <= LIMITER_MIN_START_MS) break;
    time = { timeoutMs: left };
  }
  logLine(40, { kind: "list_cut", key: path, count: pages.length }, "a list goes on past the last read: the page says that entries may be missing");
  return { pages, cut: true };
}

/** One of each key, in the order of its first; `better`: whether a later one takes the place of the one held. */
function oneOf<T>(xs: readonly T[], key: (x: T) => string, better: (x: T, held: T) => boolean = () => false): readonly T[] {
  const by = new Map<string, T>();
  for (const x of xs) {
    const held = by.get(key(x));
    if (held === undefined || better(x, held)) by.set(key(x), x);
  }
  return [...by.values()];
}
/** The credits of several answers, each once. */
export const creditsOfReads = (reads: readonly BlockRead[]): BlockRead["meta"]["attribution"] => oneOf(reads.flatMap((r) => r.meta.attribution), (a) => `${a.family}\n${a.text}`);

/** The situations of several pages, each once, as the page read last states it (a page may be a kept one, minutes old); one without an id is never merged. */
export function situationsOfReads(reads: readonly BlockRead[]): readonly unknown[] {
  const rows = reads.flatMap((r) => {
    const at = readAt(r).getTime();
    return isObj(r.data) ? objs(r.data["situations"]).map((x) => ({ x, at })) : [];
  });
  const keyed = rows.map((r, i) => ({ ...r, key: typeof r.x["id"] === "string" ? `${String(r.x["sourceFamily"])}\n${r.x["id"]}` : String(i) }));
  return oneOf(keyed, (r) => r.key, (r, held) => r.at > held.at).map((r) => r.x);
}

/** When a family's data is from; one that is not known counts as the oldest. */
const dataTime = (f: { readonly dataAsOf: string | null }): number => Date.parse(f.dataAsOf ?? "") || 0;

/**
 * The pages as the one answer a block is written from: every row once, with everything that has to stand beside it. The
 * API credits on each page the sources of that page's rows, so a page's credits, notes and statements come with its rows.
 */
export function asOneRead({ pages, cut }: LongListRead): (BlockRead & { readonly cut: boolean }) | null {
  const [first] = pages ?? [];
  if (pages === null || first === undefined) return null;
  if (pages.length === 1) return { ...first, cut };
  // its time and its age belong together (`atOf`), and the list is as old as its oldest page
  const oldest = pages.reduce((a, b) => (b.heldMs > a.heldMs ? b : a));
  const metas = pages.map((p) => p.meta);
  const same = (x: string): string => x;
  const statements = oneOf(metas.flatMap((m) => m.statements ?? []), (s) => JSON.stringify(s));
  const freshness = oneOf(metas.flatMap((m) => m.freshness ?? []), (f) => f.family, (f, held) => dataTime(f) < dataTime(held));
  return {
    data: isObj(first.data) ? { ...first.data, situations: situationsOfReads(pages) } : first.data,
    meta: {
      ...first.meta,
      generatedAt: oldest.meta.generatedAt,
      asOf: oldest.meta.asOf,
      attribution: creditsOfReads(pages),
      notes: { condition: oneOf(metas.flatMap((m) => m.notes.condition), same), purpose: oneOf(metas.flatMap((m) => m.notes.purpose), same) },
      notesByFamily: Object.assign({}, ...metas.map((m) => m.notesByFamily)) as BlockRead["meta"]["notesByFamily"],
      warnings: oneOf(metas.flatMap((m) => m.warnings), (w) => `${w.code}\n${w.detail}`),
      ...(statements.length === 0 ? {} : { statements }),
      ...(freshness.length === 0 ? {} : { freshness }),
    },
    heldMs: oldest.heldMs,
    stale: pages.some((p) => p.stale),
    cut,
  };
}
