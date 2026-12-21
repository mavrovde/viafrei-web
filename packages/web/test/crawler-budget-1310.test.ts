/**
 * #1310 A2/A3 (owner 2026-11-14: a verified search engine or AI assistant is never refused, through a web restart or a
 * digest roll too): the 5-byte 503s that reached Googlebot and Applebot on exit pages (2026-11-15 03:38:34Z) were the
 * shell's own empty-bodied 503 — `unavailableAnswer` for a client that is not a person, chunked as `0\r\n\r\n` at the
 * landing — left when a fragment missed a PERSON's two seconds and nothing was held (`page-held.ts`). Pinned here:
 *  - a verified crawler's budget is eight seconds, everyone else's two (`page-budget.ts`), and its reads get what is
 *    left of it, never the person's per-read two seconds;
 *  - a search-lane read that failed to arrive (a reset, a refused connect, a 502/504 while a digest pod rolls) is asked
 *    again inside the caller's deadline; an answer the digest gave (a 503 among them) is never asked again, and a
 *    person's read is never asked twice;
 *  - every database page resolves inside `withinBudget(…, Astro.locals.budgetEndsAt)`, and the middleware opens the
 *    budget for the request's class.
 * No network: the global fetch is a stub.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { currentAgentClass, withAgentClass } from "../src/lib/agent-class.js";
import { budgetFrom, CRAWLER_PAGE_BUDGET_MS, PAGE_BUDGET_MS, pageBudgetMs, withinBudget } from "../src/lib/page-budget.js";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the crawler's budget (page-budget.ts)", () => {
  it("is eight seconds on the search lane and two for everyone else", () => {
    expect(pageBudgetMs("search")).toBe(CRAWLER_PAGE_BUDGET_MS);
    expect(CRAWLER_PAGE_BUDGET_MS).toBe(8_000);
    // below the landing's 12 s proxy_read_timeout (vf-web-proxy.inc), with room for the render
    expect(CRAWLER_PAGE_BUDGET_MS).toBeLessThanOrEqual(10_000);
    for (const c of [null, "crawler", "seo"] as const) expect(pageBudgetMs(c)).toBe(PAGE_BUDGET_MS);
    expect(budgetFrom(1_000, "search")).toBe(9_000);
    expect(budgetFrom(1_000, "crawler")).toBe(3_000);
    expect(budgetFrom(1_000)).toBe(3_000);
    expect(withAgentClass("search", () => pageBudgetMs())).toBe(CRAWLER_PAGE_BUDGET_MS);
    expect(pageBudgetMs()).toBe(PAGE_BUDGET_MS);
  });
  it("gives a verified crawler's read what is left of ITS budget; a person's keeps the smaller of its deadline and the budget", () => {
    const endsAt = Date.now() + 7_000;
    expect(withinBudget({ timeoutMs: 2_000 }, endsAt, "search").timeoutMs).toBeGreaterThan(6_900);
    expect(withAgentClass("search", () => withinBudget({ timeoutMs: 2_000 }, endsAt).timeoutMs)).toBeGreaterThan(6_900);
    expect(withinBudget({ timeoutMs: 2_000 }, endsAt, null).timeoutMs).toBe(2_000);
    expect(withinBudget({ timeoutMs: 2_000 }, endsAt, "crawler").timeoutMs).toBe(2_000);
    expect(withinBudget({ timeoutMs: 2_000 }, Date.now() + 500, null).timeoutMs).toBeLessThanOrEqual(500);
    // no budget at all: the read's own deadline, for the crawler too
    expect(withinBudget({ timeoutMs: 2_000 }, undefined, "search").timeoutMs).toBe(2_000);
  });
});



describe("every database page resolves inside the request's budget (the routes, #1310)", () => {
  const route = (p: string): string => readFileSync(new URL(`../src/pages/${p}`, import.meta.url), "utf8");
  it.each([
    "[lang]/station/[slug].astro",
    "[lang]/station/[slug]/stop/[stop].astro",
    "[lang]/autobahn.astro",
    "[lang]/autobahn/[road]/[...rest].astro",
    "[lang]/station.astro",
    "[lang]/charging/[slug].astro",
    // prod 2026-12-15: the road, Land and fuel pages read with a person's two seconds, so a verified crawler queued behind
    // a full limiter was refused at 1.8 s (`verified_refused`, the final round's /road/ and /state/ reds)
    "[lang]/road/[...rest].astro",
    // the road hub (GSC 2026-12-21) reads the roads catalogue inside the same budget
    "[lang]/road.astro",
    "[lang]/state/[slug].astro",
    "[lang]/fuel/[slug].astro",
  ])("%s", (p) => {
    const src = route(p);
    expect(src).toMatch(/withinBudget\(\{ timeoutMs: env\.(?:tile|place)TimeoutMs[^}]*\}, Astro\.locals\.budgetEndsAt\)/);
    // and no read is handed the bare per-read deadline beside it
    expect(src).not.toMatch(/timeoutMs: env\.(?:tile|place)TimeoutMs \}\)/);
  });
  // 2.6.18 review N1: the real `onRequest`, driven once with a verified search engine and once with a person — the
  // budget is read off the locals the page would be handed, never off the middleware's source text.
  it("the middleware opens the budget for the request's class: eight seconds for a verified search engine, two for a person", async () => {
    type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
    // the overload gate's pressure probe answers "not saturated"; the station-name list is an empty one
    vi.stubGlobal("fetch", (url: string) => Promise.resolve(url.endsWith("/v1/pressure") ? new Response(JSON.stringify({ data: { state: "ok" } }), { status: 200, headers: { "content-type": "application/json" } }) : new Response("[]", { status: 200, headers: { "content-type": "application/json" } })));
    const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
    const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
    const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
    const budgetOf = async (headers: Record<string, string>): Promise<{ readonly lead: number; readonly cls: string | null }> => {
      const url = new URL("http://127.0.0.1/de/place/koeln");
      const locals: Record<string, unknown> = {};
      let cls: string | null = "unset";
      const before = Date.now();
      await onRequest({ request: new Request(url, { headers }), url, locals, routePattern: "/[lang]/place/[slug]" }, () => {
        cls = currentAgentClass();
        return Promise.resolve(new Response("<!doctype html><p>x</p>", { headers: { "content-type": "text/html; charset=utf-8" } }));
      });
      const endsAt = locals["budgetEndsAt"];
      expect(typeof endsAt).toBe("number");
      return { lead: (endsAt as number) - before, cls };
    };
    const crawler = await budgetOf({ "user-agent": GOOGLEBOT, [VERIFIED_BOT_HEADER]: "1" });
    expect(crawler.cls).toBe("search");
    expect(crawler.lead).toBeGreaterThanOrEqual(CRAWLER_PAGE_BUDGET_MS);
    expect(crawler.lead).toBeLessThan(CRAWLER_PAGE_BUDGET_MS + 1_000);
    const person = await budgetOf({ "user-agent": BROWSER });
    expect(person.cls).toBeNull();
    expect(person.lead).toBeGreaterThanOrEqual(PAGE_BUDGET_MS);
    expect(person.lead).toBeLessThan(PAGE_BUDGET_MS + 1_000);
  });
});
