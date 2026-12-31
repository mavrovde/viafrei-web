/**
 * The first few of a long list, by an order the API does not give: it answers in its own (severity, road, id), a page at
 * a time, and keeps only the rows of at least so many hours when asked to. Taking the longest of the first pages says
 * something false once the list is longer than they are, so the read narrows instead of paging on:
 *
 *   - a page that is the whole list from `least` hours on, with as many rows of at least `least` hours as are shown, holds
 *     the longest; with fewer, the list is asked again from the shortest that counts;
 *   - a page that is cut already names as many long rows as are shown, and none of the longest is shorter than the last of
 *     them: the list is asked again from its hours on. Where that narrows nothing, the next page is read.
 *
 * At most `reads` reads. A list not read to that end is `cut`: it says that entries may be missing, never that there are
 * none, and is in the log (`list_cut`).
 */
import type { ApiGetPath } from "../api/client.js";
import { logLine } from "../lib/log.js";
import { isObj, nonEmpty, objs } from "../shared/json.js";
import type { BlockRead } from "./common.js";

type LongList = {
  /** The hours asked first, the fewest that count, and the most the API takes; all 0 for a list it narrows by no hours. */
  readonly first: number;
  readonly fewest: number;
  readonly most: number;
  /** How many rows are shown. */
  readonly shown: number;
  readonly reads: number;
  /** The hours of the rows that would be shown of these pages, the longest first: as the page itself counts and folds them. */
  readonly hoursOf: (pages: readonly BlockRead[]) => readonly number[];
};
/** The pages read (null: no answer and nothing kept); `cut`: rows that belong to the list may be missing. */
export type LongListRead = { readonly pages: readonly BlockRead[] | null; readonly cut: boolean };

/** Whole days only, so that two visitors ask the same. */
const wholeDays = (hours: number): number => Math.floor(hours / 24) * 24;

/** The hours to ask next: the same for the next page, null when the rows to show are all read. */
function nextHours(list: LongList, least: number, whole: boolean, hours: readonly number[]): number | null {
  const last = hours[list.shown - 1];
  if (whole) return least <= list.fewest || (last !== undefined && last >= least) ? null : list.fewest;
  return Math.max(least, Math.min(wholeDays(last ?? 0), list.most));
}

export async function readLongList(path: ApiGetPath, list: LongList, ask: (least: number, cursor: string | null) => Promise<BlockRead | null>): Promise<LongListRead> {
  const pages: BlockRead[] = [];
  let least = list.first;
  let cursor: string | null = null;
  for (let n = 0; n < list.reads; n += 1) {
    const page = await ask(least, cursor);
    // a first page not given is no answer; a later one leaves the pages read
    if (page === null) return { pages: pages.length === 0 ? null : pages, cut: true };
    pages.push(page);
    cursor = nonEmpty(page.meta.nextCursor);
    const next = nextHours(list, least, cursor === null, list.hoursOf(pages));
    if (next === null) return { pages, cut: false };
    if (next !== least) cursor = null;
    least = next;
  }
  logLine(40, { kind: "list_cut", key: path, count: list.reads }, "a list goes on past the last read: the rows shown may not be the ones meant");
  return { pages, cut: true };
}

/** The first of each key, in order. */
function firstOf<T>(xs: readonly T[], key: (x: T) => string): readonly T[] {
  const by = new Map<string, T>();
  for (const x of xs) if (!by.has(key(x))) by.set(key(x), x);
  return [...by.values()];
}
/** The credits of several answers, each once. */
export const creditsOfReads = (reads: readonly BlockRead[]): BlockRead["meta"]["attribution"] => firstOf(reads.flatMap((r) => r.meta.attribution), (a) => `${a.family}\n${a.text}`);
/** The situations of several pages, each once: a list read again from more hours on names the same rows. */
export const situationsOfReads = (reads: readonly BlockRead[]): readonly Readonly<Record<string, unknown>>[] =>
  firstOf(
    reads.flatMap((r) => (isObj(r.data) ? objs(r.data["situations"]) : [])),
    (x) => `${String(x["sourceFamily"])}\n${typeof x["id"] === "string" ? x["id"] : JSON.stringify(x)}`,
  );

/** The pages as the one answer a block is written from: every row once, with everything that has to stand beside it. */
export function asOneRead({ pages, cut }: LongListRead): (BlockRead & { readonly cut: boolean }) | null {
  const [first] = pages ?? [];
  if (pages === null || first === undefined) return null;
  if (pages.length === 1) return { ...first, cut };
  const metas = pages.map((p) => p.meta);
  const same = (x: string): string => x;
  const statements = firstOf(metas.flatMap((m) => m.statements ?? []), (s) => JSON.stringify(s));
  return {
    data: isObj(first.data) ? { ...first.data, situations: situationsOfReads(pages) } : first.data,
    meta: {
      ...first.meta,
      attribution: creditsOfReads(pages),
      notes: { condition: firstOf(metas.flatMap((m) => m.notes.condition), same), purpose: firstOf(metas.flatMap((m) => m.notes.purpose), same) },
      notesByFamily: Object.assign({}, ...metas.map((m) => m.notesByFamily)) as BlockRead["meta"]["notesByFamily"],
      warnings: firstOf(metas.flatMap((m) => m.warnings), (w) => `${w.code}\n${w.detail}`),
      ...(statements.length === 0 ? {} : { statements }),
      ...(first.meta.freshness === undefined ? {} : { freshness: firstOf(metas.flatMap((m) => m.freshness ?? []), (f) => f.family) }),
    },
    heldMs: Math.max(...pages.map((p) => p.heldMs)),
    stale: pages.some((p) => p.stale),
    cut,
  };
}
