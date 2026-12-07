/**
 * The API's refusals one request met: each 429 and 503 a read of the site received, by the problem type the API gave
 * (`overloaded`: its admission under load; `rate-limited`: the key's rate gate; `other`: any other or none), and each
 * card read the site's own limiter could not start before its deadline (`limiter`, `api/cache.ts`).
 *
 * The counts ride an AsyncLocalStorage scope the middleware opens around the page's render, and are written on the
 * page's existing line (`route_5xx`, or `page_degraded` for a page that answered but met a refusal): no line of its
 * own per read, so a burst of refusals is one line per page, never a line per read, and never none. A read outside any
 * request (a timer's) records nothing here; its outcome is its caller's.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** The problem types told apart; anything else the API names is `other`. */
export const API_PROBLEM_TYPES = ["overloaded", "rate-limited", "other"] as const;
export type ApiProblemType = (typeof API_PROBLEM_TYPES)[number];
/** The statuses counted: the API's refusals. */
export const API_PROBLEM_STATUSES = [429, 503] as const;
/** A queued read the limiter failed at its deadline, counted beside the API's refusals. */
export const LIMITER_PROBLEM = "limiter";

/** The key of one count: `"429 overloaded"`, `"503 other"`, or `limiter`. */
export type ApiProblemKey = `${(typeof API_PROBLEM_STATUSES)[number]} ${ApiProblemType}` | typeof LIMITER_PROBLEM;
const KEYS: ReadonlySet<string> = new Set<string>([LIMITER_PROBLEM, ...API_PROBLEM_STATUSES.flatMap((s) => API_PROBLEM_TYPES.map((t) => `${String(s)} ${t}`))]);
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

const scope = new AsyncLocalStorage<Map<ApiProblemKey, number>>();

/** Runs `fn` (a page's render) with a fresh count of its refusals. */
export const withApiProblems = <T>(fn: () => T): T => scope.run(new Map(), fn);

/** Counts one refusal against the request this code runs for; nothing outside a request. */
export function noteApiProblem(key: ApiProblemKey): void {
  const m = scope.getStore();
  if (m !== undefined) m.set(key, (m.get(key) ?? 0) + 1);
}

/** The refusals the current request met so far, or undefined for none (or no request). */
export function apiProblemsNow(): Readonly<Partial<Record<ApiProblemKey, number>>> | undefined {
  const m = scope.getStore();
  return m === undefined || m.size === 0 ? undefined : Object.fromEntries(m);
}
