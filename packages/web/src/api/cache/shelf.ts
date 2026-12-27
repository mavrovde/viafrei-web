/** The stale shelf: evicted copies kept beside the budget until their stale time ends (`CacheRule.keepStale`). */
import { makeRoom } from "./heap.js";

type Shelved = { readonly bytes: number; readonly storedAt: number };

type Shelf<E extends Shelved> = {
  /** Keeps an evicted copy while it is within its route's stale time (`staleMs`; undefined: the route keeps none). */
  readonly put: (key: string, e: E, staleMs: number | undefined, now: number) => void;
  /** Takes a key's copy off the shelf, however old. */
  readonly take: (key: string) => E | undefined;
  readonly size: () => { readonly entries: number; readonly bytes: number; readonly capBytes: number };
};

/** Whether a copy is still within its route's stale time; never for a route that keeps no copy. */
export const withinStale = (e: Shelved, staleMs: number | undefined, now: number): boolean => staleMs !== undefined && now - e.storedAt <= staleMs;

/** A shelf of `capBytes`: at its cap it drops its oldest copies first, and a copy larger than all of it is not kept. */
export function createShelf<E extends Shelved>(capBytes: number): Shelf<E> {
  // least recently shelved first
  const copies = new Map<string, E>();
  let bytes = 0;
  const take = (key: string): E | undefined => {
    const e = copies.get(key);
    if (e === undefined) return undefined;
    copies.delete(key);
    bytes -= e.bytes;
    return e;
  };
  return {
    take,
    put: (key, e, staleMs, now) => {
      if (capBytes === 0 || e.bytes > capBytes || !withinStale(e, staleMs, now)) return;
      take(key);
      for (const [oldest] of makeRoom(copies, bytes + e.bytes - capBytes, () => true)) take(oldest);
      copies.set(key, e);
      bytes += e.bytes;
    },
    size: () => ({ entries: copies.size, bytes, capBytes }),
  };
}
