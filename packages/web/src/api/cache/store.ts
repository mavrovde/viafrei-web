/** The copies a cache holds, within its heap budget: least recently used first out, pinned ones never. */
import type { ApiEnvelope, ApiGetPath } from "../client.js";
import type { Part } from "./held-answer.js";
import { makeRoom, type HeapBounds } from "./heap.js";
import type { CacheLines, StoreView } from "./lines.js";
import { createShelf, withinStale } from "./shelf.js";

/** One held copy. `path`: its route's template, for the route's quota and the minute line. */
export type Entry = { readonly envelope: ApiEnvelope<unknown>; readonly etag: string | null; readonly storedAt: number; readonly bytes: number; readonly freshMs: number; readonly path: ApiGetPath; readonly parts?: ReadonlyMap<string, Part> };
/** What the store keeps of it: a confirmed copy is dated anew in place, and pinned is the store's own word. */
type Held = { -readonly [K in keyof Entry]: Entry[K] } & { pinned?: true };

export type Store = {
  /** A key's copy in the cache, however old. */
  readonly peek: (key: string) => Entry | undefined;
  /** A key's copy, or its shelved one taken back into the cache while within its stale time. */
  readonly held: (key: string) => Entry | undefined;
  readonly put: (key: string, e: Entry) => void;
  readonly drop: (key: string) => void;
  /** A key's copy was used: it is the last to be evicted. */
  readonly touch: (key: string) => void;
  /** A key's copy is the API's answer still (a 304): dated anew, fresh for `freshMs`, and used. */
  readonly confirm: (key: string, storedAt: number, freshMs: number) => void;
  /** Pins a key: its answers are not evicted while the pinned ones stay within their share. */
  readonly pin: (key: string) => void;
  readonly pinned: () => number;
  readonly view: StoreView;
};

export function createStore(o: { readonly bounds: HeapBounds; readonly oldSpaceBytes: number; readonly shelfStaleMs: (path: ApiGetPath) => number | undefined; readonly now: () => number; readonly lines: CacheLines }): Store {
  const { bounds, lines, now } = o;
  const { budgetBytes, pinCapBytes, routeQuotaBytes } = bounds;
  // least recently used first
  const entries = new Map<string, Held>();
  const shelf = createShelf<Held>(bounds.shelfCapBytes);
  const routeBytes = new Map<ApiGetPath, number>();
  const pinnedKeys = new Set<string>();
  let bytes = 0;
  let pinnedBytes = 0;
  const view: StoreView = {
    cache: () => ({ entries: entries.size, bytes, budgetBytes, oldSpaceBytes: o.oldSpaceBytes }),
    shelf: shelf.size,
    pin: () => ({ pinnedBytes, capBytes: pinCapBytes }),
    held: () => entries.values(),
  };

  /** Counts an entry in (`1`) or out (`-1`). */
  const weigh = (e: Held, sign: 1 | -1): void => {
    bytes += sign * e.bytes;
    routeBytes.set(e.path, (routeBytes.get(e.path) ?? 0) + sign * e.bytes);
    if (e.pinned === true) pinnedBytes += sign * e.bytes;
  };
  const drop = (key: string): void => {
    const e = entries.get(key);
    if (e === undefined) return;
    entries.delete(key);
    weigh(e, -1);
  };
  const touch = (key: string): void => {
    const e = entries.get(key);
    if (e === undefined) return;
    entries.delete(key);
    entries.set(key, e);
  };
  // an evicted copy of a `keepStale` route, still within its stale time, goes to the shelf
  const evict = (leaving: readonly (readonly [string, Held])[], byQuota: boolean): number => {
    for (const [key, e] of leaving) {
      lines.evicted(now() - e.storedAt, byQuota);
      drop(key);
      shelf.put(key, e, o.shelfStaleMs(e.path), now());
    }
    return leaving.length;
  };
  const put = (key: string, entry: Entry): void => {
    const e: Held = { ...entry };
    drop(key);
    if (e.bytes > budgetBytes) return;
    if (pinnedKeys.has(key)) {
      if (pinnedBytes + e.bytes <= pinCapBytes) e.pinned = true;
      else lines.pinRefused(view);
    }
    let evicted = 0;
    // the route's quota first: its own least recently used entries make room; an entry larger than the quota is not kept
    if (routeQuotaBytes < budgetBytes) {
      if (e.bytes > routeQuotaBytes && e.pinned !== true) return;
      evicted += evict(makeRoom(entries, (routeBytes.get(e.path) ?? 0) + e.bytes - routeQuotaBytes, (x) => x.path === e.path && x.pinned !== true), true);
    }
    // then the budget: least recently used first; a pinned entry is never evicted
    evicted += evict(makeRoom(entries, bytes + e.bytes - budgetBytes, (x) => x.pinned !== true), false);
    shelf.take(key);
    entries.set(key, e);
    weigh(e, 1);
    if (evicted > 0) lines.evictionsOver(view);
  };
  return {
    peek: (key) => entries.get(key),
    held: (key) => {
      const e = entries.get(key);
      if (e !== undefined) return e;
      const back = shelf.take(key);
      if (back === undefined || !withinStale(back, o.shelfStaleMs(back.path), now())) return undefined;
      put(key, back);
      return entries.get(key);
    },
    put,
    drop,
    touch,
    confirm: (key, storedAt, freshMs) => {
      const e = entries.get(key);
      if (e === undefined) return;
      e.storedAt = storedAt;
      e.freshMs = freshMs;
      touch(key);
    },
    pin: (key) => {
      pinnedKeys.add(key);
    },
    pinned: () => [...entries.values()].filter((e) => e.pinned === true).length,
    view,
  };
}
