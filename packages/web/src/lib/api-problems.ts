/**
 * The API's refusals one request met: each 429 and 503 a read of the site received, by the problem type the API gave
 * (`overloaded`: its admission under load; `rate-limited`: the key's rate gate; `other`: any other or none), and each
 * card read the site's own limiter could not start before its deadline (`limiter`, `api/cache.ts`).
 *
 * The counts ride an AsyncLocalStorage scope the middleware opens around the page's render, and are written on the
 * page's existing line (`route_5xx`, or `page_degraded` for a page that answered but met a refusal): no line of its
 * own per read, so a burst of refusals is one line per page, never a line per read, and never none. A read outside any
 * request (a timer's) records nothing here; its outcome is its caller's.
 *
 * Concurrent reads of one key share one API call (`api/cache.ts`), and that call runs in the scope of the request that
 * started it: when two requests coalesce on one read, only the first counts its refusal; the second's page serves the
 * same outcome (a stale copy or the card's error) without it on its line.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** The problem types told apart; anything else the API names is `other`. */
const API_PROBLEM_TYPES = ["overloaded", "rate-limited", "other"] as const;
type ApiProblemType = (typeof API_PROBLEM_TYPES)[number];
/** The statuses counted: the API's refusals. */
const API_PROBLEM_STATUSES = [429, 503] as const;
/** A queued read the limiter failed at its deadline, counted beside the API's refusals. */
export const LIMITER_PROBLEM = "limiter";
/**
 * Of the reads the limiter refused, those with no copy held to answer (`limiter_cold`: the block's error, or its
 * retry placeholder for a person) and those a held copy answered (`limiter_stale`: the block stood, older).
 */
export const LIMITER_COLD = "limiter_cold";
export const LIMITER_STALE = "limiter_stale";
/**
 * A block written after the page's first byte whose read failed (`lib/streamed-block.ts`): its degraded markup stands in
 * the page, so the render is never the copy a verified crawler's later misses get (`keepRendered` refuses any count).
 */
export const BLOCK_FAILED = "block_failed";

/**
 * A road page written without what lies on the road, as the facts could not be read (`blocks/road-page.ts`): it says so,
 * and is never the copy held for a verified crawler, as any page with a count.
 */
export const ROAD_FACTS_UNREAD = "road_facts_unread";

/**
 * What the limiter held when it failed a read, beside its `limiter` count (the most of each over the request's
 * failed reads): `limiter_no_time`, the failed reads that came with no wait left (refused at once, never queued: the
 * page's deadline was spent before them); `limiter_in_flight` and `limiter_queued`, the permits in flight and the reads
 * queued; `limiter_oldest_ms`, how long the oldest permit in flight had been held (an API call's whole time in this
 * process, from its start to its release: far above the API's own answer times, the permits are held here, not
 * there); `limiter_late_ms`, how much later than its deadline a queued read was failed (the process's event loop lag).
 */
export const LIMITER_DIAGNOSTICS = ["limiter_no_time", "limiter_in_flight", "limiter_queued", "limiter_oldest_ms", "limiter_late_ms"] as const;
type LimiterDiagnostic = (typeof LIMITER_DIAGNOSTICS)[number];

/** The key of one count: `"429 overloaded"`, `"503 other"`, `limiter`, or one of the limiter's diagnostics. */
type ApiProblemKey = `${(typeof API_PROBLEM_STATUSES)[number]} ${ApiProblemType}` | typeof LIMITER_PROBLEM | typeof LIMITER_COLD | typeof LIMITER_STALE | typeof BLOCK_FAILED | typeof ROAD_FACTS_UNREAD | LimiterDiagnostic;
const KEYS: ReadonlySet<string> = new Set<string>([LIMITER_PROBLEM, LIMITER_COLD, LIMITER_STALE, BLOCK_FAILED, ROAD_FACTS_UNREAD, ...LIMITER_DIAGNOSTICS, ...API_PROBLEM_STATUSES.flatMap((s) => API_PROBLEM_TYPES.map((t) => `${String(s)} ${t}`))]);
/** A key the log line may carry: one of the fixed vocabulary, nothing the API's body chose. */
export const isApiProblemKey = (k: string): k is ApiProblemKey => KEYS.has(k);

/**
 * The type of a problem body (RFC 9457): its `code`, else the last segment of its `type` URI, read as one of the
 * types told apart; `other` for any other, or for a body that is no problem.
 */
export function problemTypeOf(body: unknown): ApiProblemType {
  if (typeof body !== "object" || body === null) return "other";
  const b = body as Readonly<Record<string, unknown>>;
  const code = typeof b["code"] === "string" ? b["code"] : typeof b["type"] === "string" ? (b["type"].split("/").at(-1) ?? "") : "";
  return code === "overloaded" || code === "rate-limited" ? code : "other";
}

/** What a problem's `type` URI names (`…/problems/<name>`); null for a body that is no problem of the API's own catalogue. */
export function problemNameOf(body: unknown): string | null {
  const type = typeof body === "object" && body !== null ? (body as { readonly type?: unknown }).type : undefined;
  return typeof type === "string" ? (/\/problems\/([a-z0-9-]+)$/u.exec(type)?.[1] ?? null) : null;
}

/** The refusals of one request, counted while its render runs (`inApiProblems`) and read once its body is read. */
type ApiProblemCount = Map<ApiProblemKey, number>;
const scope = new AsyncLocalStorage<ApiProblemCount>();

/** A fresh count for one request. */
export const newApiProblems = (): ApiProblemCount => new Map();

/**
 * Runs `fn` with `count` as the request's count. The middleware runs the page's `next()` AND the read of its body in
 * it: Astro streams, so a layout's frontmatter (the home's, the news', the fuel pages') runs while the body is read,
 * after `next()` has resolved.
 */
export const inApiProblems = <T>(count: ApiProblemCount, fn: () => T): T => scope.run(count, fn);

/** Runs `fn` outside every request's count (`lib/outside-requests.ts`): what it schedules counts against none. */
export const outsideApiProblems = <T>(fn: () => T): T => scope.exit(fn);

/** Runs `fn` (a page's render) with a fresh count of its refusals. */
export const withApiProblems = <T>(fn: () => T): T => scope.run(newApiProblems(), fn);

/** Counts one refusal against the request this code runs for; nothing outside a request. */
export function noteApiProblem(key: ApiProblemKey): void {
  const m = scope.getStore();
  if (m !== undefined) m.set(key, (m.get(key) ?? 0) + 1);
}

/** Keeps the most `value` of a limiter diagnostic for the request this code runs for; nothing outside a request. */
export function noteApiMost(key: Exclude<LimiterDiagnostic, "limiter_no_time">, value: number): void {
  const m = scope.getStore();
  if (m !== undefined) m.set(key, Math.max(m.get(key) ?? 0, Math.round(value)));
}

/** The request this code runs for (its count, one object per request), or undefined outside one: the limiter's page (`createApiLimiter`). */
export const apiRequestNow = (): object | undefined => scope.getStore();

/** Whether a block of the request failed after its first byte (`BLOCK_FAILED`). */
export const blockFailedIn = (count: ApiProblemCount): boolean => (count.get(BLOCK_FAILED) ?? 0) > 0;

/** A count's refusals, or undefined for none. */
export function apiProblemsOf(count: ApiProblemCount | undefined): Readonly<Partial<Record<ApiProblemKey, number>>> | undefined {
  return count === undefined || count.size === 0 ? undefined : Object.fromEntries(count);
}

/** The refusals the current request met so far, or undefined for none (or no request). */
export const apiProblemsNow = (): Readonly<Partial<Record<ApiProblemKey, number>>> | undefined => apiProblemsOf(scope.getStore());
