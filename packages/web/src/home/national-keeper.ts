/**
 * The home's national reads kept fresh ahead of their expiry (prod 2026-12-11: the home showed 8 of 9 tiles in error
 * while crawler bursts on station and charging pages filled the site cache's heap budget and the limiter's permits;
 * its `/v1/germany`, `/v1/germany/now` and `/v1/motorways` copies were evicted by the LRU, and every home view then
 * waited on a full limiter for them and was refused).
 *
 * - The keeper pins its own keys in the site cache (`ApiCache.pin`): the home's three reads, each with the home's own
 *   query, in the language each is asked in (`apiLangFor`: `/v1/germany/now` in the page's own, the two others in de or
 *   en), and the fuel board's one key (`watchHeld`): 27 keys at most, never a motorway page's `/v1/motorways?road=…` or
 *   any other page's. The pinned entries are capped at their share of the budget (`PIN_SHARE_PERCENT`).
 * - Every half of `KEEP_AHEAD_MS` it looks at each key, and asks the API only for a copy with `KEEP_AHEAD_MS` or less
 *   of its fresh time left (`CachedReadOptions.aheadMs`), in the page's own lane, through the cache's single flight.
 *   A copy is therefore asked again with at least half of `KEEP_AHEAD_MS` of its fresh time to spare, and never expires
 *   between looks; one with more left costs no call. While that ask runs, a visitor gets the held copy and waits on no
 *   permit. One look asks at most `KEEP_AT_ONCE` keys at once, so homes in many languages never fill the limiter.
 * - Steady state, defaults (fresh 30 s, ahead 10 s, a look every 5 s): each key is asked once its copy is 20–25 s old,
 *   2.4 to 3 calls a minute, in the limiter's `first` lane: at most 18 a minute for a German and an English home, 78
 *   for homes in all 22 languages (18 with `WEB_API_OWN_LANGUAGE` at 0).
 * - Failure mode (the API down or refusing): while a key's copy is not fresh, the keeper asks it at most once per fresh
 *   time (`backoffMs`, default the default rule's 30 s), not at every look: at most 2 calls a minute per key.
 *   (Before its copy expires, an ask that failed is made again at the next look: at most 2 more.)
 *
 * - The fuel page's national board (`/v1/fuel/board`, owner 2026-12-11; `watchHeld`) is held only as the API's answer
 *   says (`ANSWER_HELD`): for its max-age minus its Age, the one latest copy, the newest replacing the old. The keeper
 *   pins it and asks it only while a copy is held (`ApiCache.holds`), ahead of that copy's end like the home's reads;
 *   an answer that may not be held (no-store, as the API answers today) leaves none, so the keeper asks nothing and
 *   every fuel page view reads the board itself, as before. The operation takes no `lang`: one copy for every language.
 *   At a max-age of 60 s, asked once its copy has `KEEP_AHEAD_MS` or less left: about one call a minute, while held.
 *
 * Freshness stays the API's: a failed ask leaves the copy as it was, so it goes stale and then to error by the cache's
 * rule (`DEFAULT_RULE.maxStaleMs`) when the API does not answer; nothing is made fresh that the API did not say. A
 * language no home was rendered in for `maxStaleMs` is no longer asked (its pins stay: 27 keys at most).
 */
import { DEFAULT_RULE, type ApiCache } from "../api/cache.js";
import type { ApiGetPath, ApiLang } from "../api/client.js";
import { apiLangFor, apiLangOf } from "../api/client.js";
import { outsideRequests } from "../lib/outside-requests.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { NOW_PATH } from "./germany-now.js";
import { MOTORWAYS_PATH, NATIONAL_PATH } from "./national.js";

/** A copy with this much or less of its fresh time left is asked again; the keeper looks every half of it. */
export const KEEP_AHEAD_MS = SETTINGS.homeKeepAheadMs;

/** How many reads one look asks at once. */
const KEEP_AT_ONCE = SETTINGS.homeKeepAtOnce;

export type NationalKeeper = {
  /** A home was rendered in `lang` with these needs: its keys are pinned and kept fresh from now on. */
  readonly watch: (lang: Lang, needs: readonly string[], timeoutMs: number) => void;
  /**
   * A page read `path` (no parameters), held only as its answer says (`ANSWER_HELD`): pinned, and from now on asked
   * ahead of its copy's end while a copy is held; never while none is (under no-store the page reads it, as before).
   */
  readonly watchHeld: (path: ApiGetPath, timeoutMs: number) => void;
  /** One look: each kept key asked again when its copy is near its end (the timer's; tests call it). One at a time. */
  readonly tick: () => Promise<void>;
  /** The homes kept now, each by its reads. */
  readonly kept: () => readonly string[];
  /** The looks made so far (a tick while one runs joins it). */
  readonly rounds: () => number;
  readonly stop: () => void;
};

type HomeRead = { readonly path: ApiGetPath; readonly params: never; readonly apiLang: ApiLang };
type Watched = { readonly reads: readonly HomeRead[]; readonly timeoutMs: number; seenAt: number };

/** The home's three reads in the site language `lang`, as `fetchTilesFromApi` reads them (the same keys). */
const homeReads = (lang: Lang, needs: string): readonly HomeRead[] => [
  { path: NATIONAL_PATH, params: undefined as never, apiLang: apiLangOf(lang) },
  { path: NOW_PATH, params: { needs } as never, apiLang: apiLangFor(NOW_PATH, lang) },
  { path: MOTORWAYS_PATH, params: undefined as never, apiLang: apiLangOf(lang) },
];
const keyOf = (r: HomeRead): string => `${r.apiLang}|${r.path}|${JSON.stringify(r.params ?? null)}`;

/**
 * A keeper of `cache`'s national reads. `aheadMs` (default `KEEP_AHEAD_MS`) is how much fresh time a copy may have
 * left before it is asked again; the keeper looks every `aheadMs / 2`. `forgetMs` (default the default rule's
 * `maxStaleMs`) is how long a language is kept after its last home view. `timer: false` leaves the looks to the caller.
 */
export function createNationalKeeper(cache: ApiCache, o: { readonly aheadMs?: number; readonly forgetMs?: number; readonly backoffMs?: number; readonly atOnce?: number; readonly now?: () => number; readonly timer?: boolean } = {}): NationalKeeper {
  const aheadMs = o.aheadMs ?? KEEP_AHEAD_MS;
  const backoffMs = o.backoffMs ?? DEFAULT_RULE.freshMs;
  if (!(backoffMs > 0)) throw new Error("national keeper: the back-off must be above zero");
  // a key whose last ask left no fresh copy, and when it was asked: not asked again before `backoffMs` has passed
  const failedAt = new Map<string, number>();
  const forgetMs = o.forgetMs ?? DEFAULT_RULE.maxStaleMs;
  if (!(aheadMs > 0) || !(forgetMs > 0)) throw new Error("national keeper: the ahead time and the forget time must be above zero");
  const now = o.now ?? Date.now;
  const watched = new Map<string, Watched>();
  // the reads held only as their answer says (`watchHeld`), by path
  const held = new Map<ApiGetPath, { readonly timeoutMs: number; seenAt: number }>();
  let running: Promise<void> | null = null;
  let rounds = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  const round = async (): Promise<void> => {
    rounds++;
    const t = now();
    for (const [k, w] of watched) if (t - w.seenAt > forgetMs) watched.delete(k);
    for (const [p, h] of held) if (t - h.seenAt > forgetMs) held.delete(p);
    const ask = async (k: string, path: ApiGetPath, params: never, o: { readonly apiLang?: ApiLang; readonly timeoutMs: number }): Promise<void> => {
      const at = failedAt.get(k);
      if (at !== undefined && now() - at < backoffMs) return;
      const asked = now();
      const a = await cache.get(path, params, { ...o, aheadMs });
      if (a.state === "fresh") failedAt.delete(k);
      else failedAt.set(k, asked);
    };
    // languages that share a read (`en` for most of them) ask it once
    const due = new Map([...watched.values()].flatMap((w) => w.reads.map((read) => [keyOf(read), { read, timeoutMs: w.timeoutMs }] as const)));
    const asks = [
      ...[...due].map(([k, { read, timeoutMs }]) => () => ask(k, read.path, read.params, { apiLang: read.apiLang, timeoutMs })),
      // a held-by-answer read only while a copy is held: no copy (a no-store answer) is the page's own read, as before
      ...[...held].filter(([p]) => cache.holds(p, undefined, {})).map(([p, h]) => () => ask(`held|${p}`, p, undefined as never, { timeoutMs: h.timeoutMs })),
    ];
    const lane = async (): Promise<void> => {
      for (let next = asks.shift(); next !== undefined; next = asks.shift()) await next();
    };
    await Promise.all(Array.from({ length: Math.min(o.atOnce ?? KEEP_AT_ONCE, asks.length) }, lane));
  };
  const startTimer = (): void => {
    if (timer === null && o.timer !== false) {
      // started by the first home view, but its ticks are no request's: not its class, not its problem count
      timer = outsideRequests(() => setInterval(() => void tick(), Math.max(1, Math.floor(aheadMs / 2))));
      timer.unref?.();
    }
  };
  // one look at a time: a tick while one runs is that look
  const tick = (): Promise<void> => {
    running ??= round().finally(() => {
      running = null;
    });
    return running;
  };
  return {
    watch: (lang, needs, timeoutMs) => {
      const reads = homeReads(lang, needs.join(","));
      const key = reads.map(keyOf).join(" ");
      const had = watched.get(key);
      if (had !== undefined) had.seenAt = now();
      else {
        watched.set(key, { reads, timeoutMs, seenAt: now() });
        for (const r of reads) cache.pin(r.path, r.params, { apiLang: r.apiLang });
      }
      startTimer();
    },
    watchHeld: (path, timeoutMs) => {
      const had = held.get(path);
      if (had !== undefined) had.seenAt = now();
      else {
        held.set(path, { timeoutMs, seenAt: now() });
        cache.pin(path, undefined, {});
      }
      startTimer();
    },
    tick,
    kept: () => [...watched.keys(), ...[...held.keys()].map((p) => `held|${p}`)],
    rounds: () => rounds,
    stop: () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
      watched.clear();
      held.clear();
      failedAt.clear();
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
