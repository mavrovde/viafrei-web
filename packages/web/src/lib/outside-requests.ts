/**
 * Process-lifetime work (a keeper's timer, the examples' passes, the trip's hourly sweep) runs outside every request's
 * scope. A timer keeps the async context it was created in: one started by the first request that needs it would
 * otherwise run every later tick as that request — its agent class (a verified crawler's longer waits,
 * `api/cache.ts` `crawlerWaitMs`) and its count of API problems (written into a request long answered).
 *
 * `outsideRequests(fn)` runs `fn` with every request scope of this process exited, so whatever `fn` schedules runs as
 * no request. A snapshot taken at module load would not do: Astro loads a module at its first use, inside a request.
 */
import { outsideAgentClass } from "./agent-class.js";
import { outsideApiProblems } from "./api-problems.js";

/** Runs `fn` (synchronously) as no request: no agent class, no count of API problems. */
export const outsideRequests = <T>(fn: () => T): T => outsideAgentClass(() => outsideApiProblems(fn));
