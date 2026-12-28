/** How long the answers of a path are kept, and which paths are never kept: the rules and the choice among them. */
import type { ApiEnvelope, ApiGetPath } from "../client.js";
import { SETTINGS } from "../../lib/settings.js";
import { withoutFuel } from "../road-facts-kept.js";

/** How long a copy is served without asking (`freshMs`), and how old the last good copy may be when the API fails. */
export type CacheRule = {
  readonly freshMs: number;
  readonly maxStaleMs: number;
  /** The rule is for the reads whose parameters it names alone (one kind of a path); every other read of the path keeps the default. */
  readonly only?: Readonly<Record<string, string>>;
  /**
   * The answer's own Cache-Control is honoured (the bundled card read's, whose max-age is the shortest of its cards',
   * a short one while a card failed): a copy is fresh for its max-age when that is shorter than `freshMs`, and a
   * no-store answer is handed on but not kept. With `partsOf`, a no-store answer that has a part (a card that
   * answered 200) is kept all the same, for `freshMs`: the API says no-store for the whole bundle when one card is
   * unversioned (an empty answer credits no source, so it carries no ETag), and each card's single read is kept for
   * `freshMs` whatever it says, so the bundle never asks more often than its cards' single reads did. A no-store answer
   * with no part (every card failed) is not kept.
   */
  readonly honourCacheControl?: boolean;
  /**
   * With `honourCacheControl`, the fresh time of an answer that names no max-age of its own (a no-store bundle kept for
   * a part that answered): `freshMs` is then only the ceiling of an answer's own max-age. Absent: `freshMs`.
   */
  readonly bareFreshMs?: number;
  /**
   * The parts of an answer that answered (the bundled read's cards with status 200), by name. With it, the cache keeps
   * each part's last good answer beside the copy (`parts`): a part the newest answer failed is answered by the one an
   * earlier answer gave, with that answer's age. A held part never refreshes: it keeps the time of the answer it came
   * from, a revalidation (304) or a newer copy does not restart it, so it ages out at `maxStaleMs` and is dropped.
   */
  readonly partsOf?: (envelope: ApiEnvelope<unknown>) => Readonly<Record<string, unknown>>;
  /**
   * Held only as long as the answer itself says, counted from its generation (`ANSWER_HELD`): its max-age minus its
   * Age header (the time it has already spent in a cache between the API and the site), never a time of the site's
   * own on top. An answer that says no-store, names no max-age, or whose Age has reached its max-age is handed on and
   * not kept, and it ends any copy held before it (the newest replaces the old, never the other way round). A held
   * copy past its time is never served: no stale copy (`freshMs` and `maxStaleMs` are 0), a failed ask is an error.
   */
  readonly holdByAnswer?: true;
  /**
   * An evicted copy (the heap budget or the route's quota) is kept on the cache's stale shelf (`STALE_SHELF_BYTES`,
   * its own bytes beside the budget) until its stale time ends: the next read of the key asks again with its ETag, and
   * a read that fails answers it as stale, as if it had never been evicted. With a shelf of 0 bytes it has no effect.
   */
  readonly keepStale?: true;
  /**
   * A copy past its fresh time, within its stale time, answers at once and is asked for anew behind the page's back, one
   * ask at a time and as no request of its own. For facts that change in weeks: no view waits for their renewal.
   */
  readonly askBehind?: true;
};
/** A path whose answers are never kept: per visitor, or consent-gated. */
export type CachePolicy = CacheRule | "never";

export const DEFAULT_RULE: CacheRule = { freshMs: SETTINGS.apiDefaultFreshMs, maxStaleMs: SETTINGS.apiDefaultMaxStaleMs };

/**
 * Paths never kept, whatever the caller says:
 * - the key's own account (`/v1/key`);
 * - a visitor's watch (`/v1/watch`) and a visitor's refresh (`/v1/refreshes/{id}`);
 * - the API's live pressure word (`/v1/pressure`), which a copy would hide;
 * - the home's national fuel figures (`/v1/fuel/national`), read on every home view: private, no-store, and a kept
 *   copy would show a price past its time;
 * - the national fuel board (`/v1/fuel/board`) is no longer one (owner 2026-12-11, the data steward's FB8 amended the
 *   same day): it is held only as the API's answer says (`ANSWER_HELD`); under no-store it is read on every view, as
 *   since 2026-12-08;
 * - the fuel stations along a motorway (`/v1/motorways/{road}/fuel-options`), read for a person's view only: the same.
 */
export const NEVER_CACHED: ReadonlySet<ApiGetPath> = new Set<ApiGetPath>(["/v1/key", "/v1/watch", "/v1/refreshes/{id}", "/v1/pressure", "/v1/fuel/national", "/v1/motorways/{road}/fuel-options"]);
/**
 * Paths whose answer is cut on arrival, before anything holds or shares it, whatever the caller's rules say: what lies
 * on a Bundes- or Landesstraße lists filling stations, which are never stored; the rest is kept (`road-facts-kept.ts`).
 * A read of a visitor's own (`visitor`) is never held and has the answer whole.
 */
const CUT: Readonly<Partial<Record<ApiGetPath, (envelope: ApiEnvelope<unknown>) => ApiEnvelope<unknown>>>> = { "/v1/roads/{road}/facts": withoutFuel };
/** What may be held of a path's answer. */
export const keepable = (path: ApiGetPath, envelope: ApiEnvelope<unknown>): ApiEnvelope<unknown> => CUT[path]?.(envelope) ?? envelope;
/**
 * Paths held only as long as the API's answer says (`CacheRule.holdByAnswer`), whatever the caller's rules say: the
 * fuel page's national board (`/v1/fuel/board`; owner 2026-12-11, the data steward's FB8 amended the same day). The
 * API answers it no-store today, so today none is kept; once it says `private, max-age=N`, the one latest copy is held
 * for that max-age minus the answer's Age, and the keeper refreshes it ahead of its end (`home/national-keeper.ts`).
 * The operation takes no `lang`: its URL, so its key, is the same for every language, one copy for all.
 */
const ANSWER_HELD: Readonly<Partial<Record<ApiGetPath, CacheRule>>> = {
  "/v1/fuel/board": { freshMs: 0, maxStaleMs: 0, holdByAnswer: true },
};
/** The query parameter that carries a visitor's acceptance of the terms: a read with it is the visitor's own. */
export const CONSENT_PARAM = "accept_terms";

/** A path's cache class: `never` when no read of it is ever kept, `answer` when only as its answer says, `shared` when its reads may be. */
export function cacheClassOf(path: ApiGetPath): "shared" | "never" | "answer" {
  return NEVER_CACHED.has(path) ? "never" : ANSWER_HELD[path] !== undefined ? "answer" : "shared";
}

/** A cache's rules by path. */
type CacheRules = Readonly<Partial<Record<ApiGetPath, CachePolicy>>>;

/** Refuses a rule whose times do not fit together, naming its path. */
function checkRule(path: string, r: CacheRule): void {
  if (!(r.freshMs >= 0) || !(r.maxStaleMs >= r.freshMs) || (r.bareFreshMs !== undefined && !(r.bareFreshMs >= 0 && r.bareFreshMs <= r.maxStaleMs))) throw new Error(`api cache: the rule of ${path} needs 0 <= freshMs <= maxStaleMs`);
}

/** Refuses a cache's rules when the times of one do not fit together. */
export function checkRules(rules: CacheRules, defaultRule: CacheRule): void {
  checkRule("the default", defaultRule);
  for (const [p, r] of Object.entries<CachePolicy | undefined>(rules)) if (r !== undefined && r !== "never") checkRule(p, r);
}

/** The rule named for a path, whatever its parameters; undefined: none. `ANSWER_HELD` stands above the caller's rules. */
const ruleOf = (rules: CacheRules, path: ApiGetPath): CachePolicy | undefined => ANSWER_HELD[path] ?? rules[path];

/** A read's rule: its path's, unless that one is for other parameters (`CacheRule.only`), else the default. */
export function policyOf(rules: CacheRules, defaultRule: CacheRule, path: ApiGetPath, params: unknown): CachePolicy {
  const r = ruleOf(rules, path);
  if (r === undefined) return defaultRule;
  if (r === "never" || r.only === undefined) return r;
  const given = params as Readonly<Record<string, unknown>> | undefined;
  return Object.entries(r.only).every(([k, v]) => given?.[k] === v) ? r : defaultRule;
}

/** How long an evicted copy of a path may stay on the stale shelf, ms; undefined: its path keeps none (no `keepStale` rule). */
export function shelfStaleMsOf(rules: CacheRules, path: ApiGetPath): number | undefined {
  const r = ruleOf(rules, path);
  return r === undefined || r === "never" || r.keepStale !== true ? undefined : r.maxStaleMs;
}

/** Whether a read is its visitor's alone, never kept and never shared: said by the caller, by its consent, or by its path. */
export function isVisitorsOwn(path: ApiGetPath, params: unknown, visitor: boolean | undefined): boolean {
  const consent = (params as Readonly<Record<string, unknown>> | undefined)?.[CONSENT_PARAM] !== undefined;
  return visitor === true || consent || NEVER_CACHED.has(path);
}
