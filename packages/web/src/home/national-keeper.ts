/**
 * The home's national reads kept fresh ahead of their expiry (prod 2026-12-11: the home showed 8 of 9 tiles in error
 * while crawler bursts on station and charging pages filled the site cache's heap budget and the limiter's permits;
 * its `/v1/germany`, `/v1/germany/now` and `/v1/motorways` copies were evicted by the LRU, and every home view then waited on a full
 * limiter for them and was refused).
 *
 * Two parts, one rule each:
 * - the site cache never evicts these paths (`ApiCacheOptions.pinned`, `HOME_PINNED`): one key per language and
 *   needs, a few kilobytes each;
 * - one keeper per cache asks the API again, ahead of expiry, for every language a home was rendered in: every half of
 *   the default fresh time, each key at most once at a time (the cache's own single flight, `ahead`), in the page's
 *   own lane. A visitor then finds a fresh copy and takes no permit for it.
 *
 * Freshness stays the API's: a failed ask leaves the copy as it was, so it goes stale and then to error by the
 * cache's rule (`DEFAULT_RULE.maxStaleMs`) when the API does not answer; nothing is made fresh that the API did not
 * say. A language no home was rendered in for `maxStaleMs` is no longer kept.
 */
import { DEFAULT_RULE, type ApiCache } from "../api/cache.js";
import type { ApiGetPath } from "../api/client.js";
import { apiLangOf } from "../api/client.js";
import type { Lang } from "../site/pages.js";
import { NOW_PATH } from "./germany-now.js";
import { MOTORWAYS_PATH, NATIONAL_PATH } from "./national.js";

/**
 * The home's national reads: never evicted from the site cache. `/v1/motorways` (the reports tile) is among them: in
 * the site cache only the home reads it (the search's motorway list is its own cache's).
 */
export const HOME_PINNED: ReadonlySet<ApiGetPath> = new Set<ApiGetPath>([NATIONAL_PATH, NOW_PATH, MOTORWAYS_PATH] as ApiGetPath[]);

export type NationalKeeper = {
  /** A home was rendered in `lang` with these needs: keep its reads fresh from now on. */
  readonly watch: (lang: Lang, needs: readonly string[], timeoutMs: number) => void;
  /** One round: each kept language's reads asked again (the timer's; tests call it directly). */
  readonly tick: () => Promise<void>;
  /** The languages kept now. */
  readonly kept: () => readonly string[];
  readonly stop: () => void;
};

type Watched = { readonly lang: Lang; readonly needs: string; readonly timeoutMs: number; seenAt: number };

/**
 * A keeper of `cache`'s national reads. `intervalMs` (default half the default fresh time) is how often it asks;
 * `forgetMs` (default the default rule's `maxStaleMs`) is how long a language is kept after its last home view.
 * `timer: false` leaves the rounds to the caller (tests).
 */
export function createNationalKeeper(cache: ApiCache, o: { readonly intervalMs?: number; readonly forgetMs?: number; readonly now?: () => number; readonly timer?: boolean } = {}): NationalKeeper {
  const intervalMs = o.intervalMs ?? Math.floor(DEFAULT_RULE.freshMs / 2);
  const forgetMs = o.forgetMs ?? DEFAULT_RULE.maxStaleMs;
  if (!(intervalMs > 0) || !(forgetMs > 0)) throw new Error("national keeper: the interval and the forget time must be above zero");
  const now = o.now ?? Date.now;
  const watched = new Map<string, Watched>();
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const round = async (): Promise<void> => {
    const t = now();
    for (const [k, w] of watched) if (t - w.seenAt > forgetMs) watched.delete(k);
    await Promise.all(
      [...watched.values()].flatMap((w) => [
        cache.get(NATIONAL_PATH as ApiGetPath, undefined, { apiLang: apiLangOf(w.lang), timeoutMs: w.timeoutMs, ahead: true }),
        cache.get(NOW_PATH as ApiGetPath, { needs: w.needs } as never, { apiLang: apiLangOf(w.lang), timeoutMs: w.timeoutMs, ahead: true }),
        cache.get(MOTORWAYS_PATH as ApiGetPath, undefined, { apiLang: apiLangOf(w.lang), timeoutMs: w.timeoutMs, ahead: true }),
      ]),
    );
  };
  // one round at a time: a round still running when the next is due is not doubled
  const tick = (): Promise<void> => {
    running ??= round().finally(() => {
      running = null;
    });
    return running;
  };
  return {
    watch: (lang, needs, timeoutMs) => {
      const key = `${apiLangOf(lang)}|${needs.join(",")}`;
      const had = watched.get(key);
      if (had !== undefined) had.seenAt = now();
      else watched.set(key, { lang, needs: needs.join(","), timeoutMs, seenAt: now() });
      if (timer === null && o.timer !== false) {
        timer = setInterval(() => void tick(), intervalMs);
        timer.unref?.();
      }
    },
    tick,
    kept: () => [...watched.keys()],
    stop: () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
      watched.clear();
    },
  };
}

const keepers = new WeakMap<ApiCache, NationalKeeper>();
/** The one keeper of `cache` (the site cache's, for the life of the process). */
export function nationalKeeperOf(cache: ApiCache): NationalKeeper {
  let k = keepers.get(cache);
  if (k === undefined) {
    k = createNationalKeeper(cache);
    keepers.set(cache, k);
  }
  return k;
}
