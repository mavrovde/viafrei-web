/**
 * How long a read asked of viafrei-api now would wait there, as the API measures it itself (`GET /v1/pressure`,
 * `data.expectedWaitMs`): a part of "is the server busy" (`busy.ts`).
 *
 * Asked lazily: at most every `PRESSURE_MIN_INTERVAL_MS`, coalesced, bounded by `PRESSURE_TIMEOUT_MS`. A reading younger
 * than that is reused, and a page is refused only after two of them (`WEB_BUSY_AFTER_MS` is at least twice as long), except
 * while the server is still alert (`WEB_BUSY_ALERT_MS`); an older one is asked again and the request waits for that (bounded) answer, so a quiet site never acts
 * on a minute-old wait. An API that does not answer, or does not say how long (one before that field), is no wait: a
 * broken signal refuses nobody, and the site's own queue, where the API's slowness arrives, is measured beside it.
 */
import type { ApiGetPath } from "../generated/api-operations.js";
import { readDeadline } from "../lib/read-deadline.js";
import { isObj } from "../shared/json.js";
import { SETTINGS } from "../lib/settings.js";

export const PRESSURE_MIN_INTERVAL_MS = SETTINGS.pressureMinIntervalMs;
export const PRESSURE_TIMEOUT_MS = SETTINGS.pressureTimeoutMs;

type PressureFetch = (url: string, init: { signal: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;

type Pressure = { readonly waitMs: () => Promise<number> };

/** Where viafrei-api says how busy it is. */
export const API_PRESSURE_PATH = "/v1/pressure" satisfies ApiGetPath;

/** The wait out of an API answer, ms; 0 for an answer that names none. */
export function apiWaitMs(body: unknown): number {
  const data = isObj(body) ? body["data"] : null;
  const ms = isObj(data) ? data["expectedWaitMs"] : null;
  return typeof ms === "number" && Number.isFinite(ms) ? Math.max(ms, 0) : 0;
}

export function createPressure(o: { readonly baseUrl: string; readonly fetchImpl?: PressureFetch; readonly now?: () => number }): Pressure {
  const fetchImpl: PressureFetch = o.fetchImpl ?? ((url, init) => fetch(url, init));
  const now = o.now ?? (() => Date.now());
  let value = 0;
  let at = Number.NEGATIVE_INFINITY;
  let inflight: Promise<number> | null = null;
  const ask = async (): Promise<number> => {
    const deadline = readDeadline(PRESSURE_TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${o.baseUrl}${API_PRESSURE_PATH}`, { signal: deadline.signal });
      if (res.status !== 200) return 0;
      return apiWaitMs(JSON.parse(await res.text()));
    } catch {
      return 0;
    } finally {
      deadline.clear();
    }
  };
  return {
    waitMs: () => {
      if (now() - at < PRESSURE_MIN_INTERVAL_MS) return Promise.resolve(value);
      inflight ??= ask().then((v) => {
        value = v;
        at = now();
        inflight = null;
        return v;
      });
      return inflight;
    },
  };
}
