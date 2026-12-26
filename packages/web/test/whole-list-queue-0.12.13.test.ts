/**
 * web 0.12.13 (#208 review): a motorway's whole list (`?<card>=N`) behind a FULL limiter, its 16 permits held by other
 * pages' reads and a queue behind them. Prod 2026-12-16 on 0.12.12: each later page of A7's list waited at most the
 * cache's two seconds for a permit (wait and call together), was refused under the morning's queue, and the opened
 * cards stayed cut. Pinned:
 *  - the whole list's reads wait in their lane's queue through what is left of the list's own deadline
 *    (`CachedReadOptions.waitMs`), each call still ending at the cache's ceiling: when the permits come back in time,
 *    every page is read and no card is cut;
 *  - when they do not, the list stops at its deadline, truthfully: the cards are cut, each counts exactly the rows it
 *    lists, and links its whole list;
 *  - the bare page's one read still gives up at its own per-read timeout.
 * The whole list's budget is lowered to its minimum (2 s) and the cache's ceiling to 400 ms, so the waits stay short.
 */
import { vi } from "vitest";

vi.hoisted(() => {
  process.env["WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS"] = "2000";
});

import { afterEach, describe, expect, it } from "vitest";
import { all, first } from "@viafrei/design/testing";
import { createApiCache, createApiLimiter, type ApiLimiter } from "../src/api/cache.js";
import { fetchMotorwayPageFromApi } from "../src/features/motorway/read.js";
import { CUT_CARD_CLASS } from "../src/blocks/motorway-card-pager.js";
import { MOTORWAY_PAGER_PAGES_MAX, MOTORWAY_WHOLE_LIST_BUDGET_MS, readConditionsPages } from "../src/blocks/motorway-pager.js";
import { API_BASE, createApiMock, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Envelope = { data: Record<string, unknown> & { situations: Record<string, unknown>[] }; meta: { generatedAt: string } & Record<string, unknown> };
const conditions = (): Envelope => {
  const s = snapshotOf<Envelope>("getMotorwayConditions");
  if (s === undefined) throw new Error("no recorded getMotorwayConditions");
  return structuredClone(s);
};
const NOW = new Date(conditions().meta.generatedAt);
/** SYNTHETIC junctions of the A3. */
const EXITS = [
  { id: "lcl:118", number: "118", name: "AS Pocking", kind: "junction", state: "09", lat: 48.40123, lon: 13.30456 },
  { id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 },
];
const motorways = (): unknown => {
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  return { ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits: EXITS }] };
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
/** The conditions over three pages of the API's largest page: 230 situations, paged by their cursor. */
const ROWS = 230;
const condPage = (url: URL): MockReply => {
  const e = conditions();
  const s = e.data.situations;
  const xs = Array.from({ length: ROWS }, (_, k) => ({ ...s[k % s.length], id: `id-${String(k)}` }));
  const from = Number(url.searchParams.get("cursor") ?? "0");
  const limit = Number(url.searchParams.get("limit") ?? "20");
  e.data.situations = xs.slice(from, from + limit);
  const next = from + limit < xs.length ? String(from + limit) : null;
  e.meta = { ...e.meta, page: { limit, hasMore: next !== null, nextCursor: next } };
  return ok(e);
};

/** The cache's ceiling here: one call's deadline, and a person's whole wait. */
const CEIL = 400;
const PERMITS = 16;

let mocks: ApiMock[] = [];
afterEach(() => {
  mocks = [];
});
const setup = () => {
  const m = createApiMock({ respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: condPage } });
  mocks.push(m);
  const limiter = createApiLimiter(PERMITS);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, limiter, maxTimeoutMs: CEIL });
  return { m, limiter, cache };
};
/** Every permit taken by other pages' reads, and a queue of card reads behind them; all given back after `holdMs`. */
const fill = async (limiter: ApiLimiter, holdMs: number) => {
  const held = await Promise.all(Array.from({ length: PERMITS }, () => limiter.acquire("card", 1_000)));
  if (held.some((r) => r === null)) throw new Error("a permit was not granted");
  const queued = Array.from({ length: 8 }, () => limiter.acquire("card", 10_000).then((r) => r?.()));
  const freed = new Promise<void>((r) =>
    setTimeout(() => {
      for (const r1 of held) r1?.();
      r();
    }, holdMs),
  );
  return { done: Promise.all([freed, ...queued]) };
};
const condCalls = (m: ApiMock) => m.calls.filter((c) => c.operationId === "getMotorwayConditions").map((c) => c.url.searchParams.get("cursor"));
const KINDS = ["closures", "jams", "warnings", "roadworks"] as const;
/**
 * The sum of the cards' counts; `exact`, the cards whose count must equal the rows they list: a cut card (its count is
 * what it lists) and the opened one (every row listed); a whole card left closed lists its first rows behind its fold.
 */
const countsOf = (html: string, exact: (kind: string) => boolean): number => {
  let sum = 0;
  for (const kind of KINDS) {
    if (!html.includes(`id="mwk-${kind}"`)) continue;
    const n = Number(first(html, `#mwk-${kind} .mwk__n`)?.attrs["value"] ?? "0");
    if (exact(kind)) expect(n, kind).toBe(all(html, `#mwk-${kind} li`).length);
    sum += n;
  }
  return sum;
};
const openPage = (cache: ReturnType<typeof setup>["cache"]) =>
  fetchMotorwayPageFromApi("en", "A3", cache, { timeoutMs: CEIL, endsAt: Date.now() + CEIL, pages: MOTORWAY_PAGER_PAGES_MAX, paging: { open: { kind: "closures", pages: 99 } } }, () => NOW);

describe("web 0.12.13: the whole list behind a full limiter", () => {
  it("the permits come back past a person's wait, inside the whole list's deadline: every page is read, no card is cut", async () => {
    expect(MOTORWAY_WHOLE_LIST_BUDGET_MS).toBe(2_000);
    const { m, limiter, cache } = setup();
    // the junction list held (the page's own read, not the subject here)
    await cache.get("/v1/motorways", {}, { apiLang: "en" });
    const { done } = await fill(limiter, CEIL * 2);
    const t0 = Date.now();
    const r = await openPage(cache);
    const ms = Date.now() - t0;
    await done;
    expect(r.kind).toBe("page");
    const html = r.kind === "page" ? r.html : "";
    // every page of the list, past the ceiling's wait, inside the whole list's deadline
    expect(new Set(condCalls(m))).toEqual(new Set([null, "100", "200"]));
    expect(ms).toBeGreaterThan(CEIL);
    expect(ms).toBeLessThan(MOTORWAY_WHOLE_LIST_BUDGET_MS);
    expect(html).not.toContain(CUT_CARD_CLASS);
    expect(first(html, ".mwk__all")).toBeNull();
    // the opened card lists every row it counts; the counts are the whole road's
    expect(countsOf(html, (k) => k === "closures")).toBe(ROWS);
    // no call ever held a permit past the ceiling: the stub answers at once
    expect(limiter.stats().inFlight).toBe(0);
  });

  it("the permits come back only after the whole list's deadline: it stops there, truthfully, each card counting what it lists", async () => {
    const { m, limiter, cache } = setup();
    await cache.get("/v1/motorways", {}, { apiLang: "en" });
    // the list's first page held already: the later pages are the ones that queue
    await cache.get("/v1/motorways/{road}/conditions", { road: "A3", limit: 100 }, { apiLang: "en" });
    const { done } = await fill(limiter, MOTORWAY_WHOLE_LIST_BUDGET_MS + 600);
    const t0 = Date.now();
    const r = await openPage(cache);
    const ms = Date.now() - t0;
    expect(r.kind).toBe("page");
    const html = r.kind === "page" ? r.html : "";
    // it waited past a person's wait, and gave up at its own deadline, before the permits came back
    expect(ms).toBeGreaterThan(CEIL);
    expect(ms).toBeLessThan(MOTORWAY_WHOLE_LIST_BUDGET_MS + 300);
    // the later pages never reached the API
    expect(condCalls(m)).toEqual([null]);
    // the cards hold the first page's 100 rows, each counting exactly what it lists, cut, and linking the whole list
    expect(countsOf(html, (k) => (first(html, `#mwk-${k}`)?.attrs["class"] ?? "").includes(CUT_CARD_CLASS) || k === "closures")).toBe(100);
    expect(html).toContain(CUT_CARD_CLASS);
    expect(all(html, ".mwk__all a").length).toBeGreaterThan(0);
    await done;
  });

  it("the bare page's one read still gives up at its own per-read timeout behind the same full limiter", async () => {
    const { m, limiter, cache } = setup();
    const { done } = await fill(limiter, CEIL * 3);
    const t0 = Date.now();
    const r = await readConditionsPages(cache, "en", { road: "A3", limit: 20 }, 1, { timeoutMs: CEIL, first: true, endsAt: Date.now() + CEIL });
    expect(r).toBeNull();
    expect(Date.now() - t0).toBeLessThan(CEIL + 150);
    expect(condCalls(m)).toEqual([]);
    await done;
  });
});
