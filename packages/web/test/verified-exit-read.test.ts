/**
 * Prod 2026-12-22 (site 0.19.1): ten motorway exit pages answered a verified crawler 503 (`verified_refused`), each
 * about two seconds and a short queue wait after it began, with six of the crawler's eight seconds unused and no
 * refusal on its line. The path, pinned here on the route's own resolver: the page's own conditions read is ONE API
 * call that ends at the cache's ceiling (`WEB_API_MAX_TIMEOUT_MS`); unanswered, the read is null, the page has no
 * conditions (`renderMotorwayPage`: `unavailable`), and a client that is no person gets the 503 (`unavailableAnswer`),
 * which nothing held can replace on an exit page a crawler was never served. Since this change a verified crawler's
 * own read is asked again inside its budget (`api/cache/again.ts` `crawlerAgain`), so the page is the whole page, later.
 * Everyone else keeps today's answer: their budget is the two seconds the one call used.
 * No network: the contract mock answers, the first conditions call held until its deadline.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache, LIMITER_MIN_START_MS } from "../src/api/cache.js";
import type { ApiFetch } from "../src/api/client.js";
import { withAgentClass, type AgentClass } from "../src/lib/agent-class.js";
import { unavailableAnswer } from "../src/lib/degraded.js";
import { setLogSink } from "../src/lib/log.js";
import { resolveMotorwayPageStreamed } from "../src/lib/motorway-page.js";
import { withinBudget } from "../src/lib/page-budget.js";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";
import { API_BASE, createApiMock, snapshotOf } from "./api-mock.js";

/** The cache's call ceiling here, and the budgets around it: a person's is the ceiling, a crawler's four of them. */
const CEILING = LIMITER_MIN_START_MS + 200;
const CRAWLER_BUDGET = CEILING * 4;
const EXIT = "exit-115-passau-nord";
const CONDITIONS = /^\/v1\/motorways\/A3\/conditions$/u;

/** SYNTHETIC: the recorded road with one junction of the A3, the exit this page is about (as `motorway-page-13.test.ts`). */
const motorways = (): unknown => {
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  return { ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits: [{ id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 }] }] };
};

/** The mock API with the road's FIRST conditions call never answered (it ends when the cache gives it up). */
function apiMissingOnce(): { readonly fetch: ApiFetch; readonly conditionsCalls: () => number } {
  const m = createApiMock({ respond: { listMotorways: () => ({ status: 200, body: motorways() }) } });
  let n = 0;
  const fetch: ApiFetch = (raw, init) => {
    if (!CONDITIONS.test(new URL(raw).pathname) || n++ > 0) return m.fetch(raw, init);
    return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
  };
  return { fetch, conditionsCalls: () => n };
}

/** The exit page as its route resolves it for a request of class `cls`, its budget opened now. */
async function exitPage(cls: AgentClass | null, fetch: ApiFetch) {
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: fetch, env: {}, maxTimeoutMs: CEILING });
  return withAgentClass(cls, async () => {
    const endsAt = Date.now() + (cls === "search" ? CRAWLER_BUDGET : CEILING);
    const { timeoutMs } = withinBudget({ timeoutMs: CEILING }, endsAt);
    const a = await resolveMotorwayPageStreamed("de", "a3", EXIT, new URLSearchParams(), { cache, catalogue: cache, timeoutMs, endsAt });
    return a.kind === "page" ? { kind: a.kind, head: a.head, late: await a.late } : { kind: a.kind };
  });
}

let restore: (() => void) | undefined;
afterEach(() => restore?.());

describe("a verified crawler's exit page whose conditions call got no answer (prod 2026-12-22)", () => {
  it("is the whole page, the read asked again inside the crawler's budget, and the missed call is logged", async () => {
    const lines: Record<string, unknown>[] = [];
    restore = setLogSink((l) => void lines.push(JSON.parse(l) as Record<string, unknown>));
    const api = apiMissingOnce();
    const t0 = Date.now();
    const a = await exitPage("search", api.fetch);
    expect(a.kind).toBe("page");
    // later than one call's ceiling, inside the crawler's budget
    expect(Date.now() - t0).toBeGreaterThanOrEqual(CEILING - 20);
    expect(Date.now() - t0).toBeLessThan(CRAWLER_BUDGET);
    expect(api.conditionsCalls()).toBe(2);
    // the document is the page a crawler gets on a good day: its head and its cards from the conditions read
    if (a.kind !== "page" || a.head === undefined || a.late === undefined) throw new Error("no page");
    expect(a.head).toContain('id="road-status"');
    expect(a.late.html).toContain('id="exit-ways"');
    expect(lines.filter((l) => l["kind"] === "crawler_read_again").map((l) => [l["level"], l["key"]])).toEqual([[40, "/v1/motorways/road/conditions"]]);
  }, 20_000);

  it("everyone else keeps today's answer: the one call spent the budget, the page is unavailable (a person's waiting page, any other client's 503)", async () => {
    for (const cls of [null, "crawler"] as const) {
      const api = apiMissingOnce();
      expect(await exitPage(cls, api.fetch), String(cls)).toEqual({ kind: "unavailable" });
      expect(api.conditionsCalls(), String(cls)).toBe(1);
    }
    const person = unavailableAnswer("de", new Request("http://127.0.0.1/de/autobahn/a3/exit-115-passau-nord", { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36" } }));
    expect([person.status, person.headers.get("x-robots-tag"), person.headers.get("x-vf-degraded")]).toEqual([200, "noindex", "1"]);
    const bot = unavailableAnswer("de", new Request("http://127.0.0.1/de/autobahn/a3/exit-115-passau-nord", { headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)", [VERIFIED_BOT_HEADER]: "1" } }));
    expect([bot.status, bot.headers.get("retry-after") !== null, bot.headers.get("x-vf-degraded")]).toEqual([503, true, "1"]);
  }, 20_000);
});
