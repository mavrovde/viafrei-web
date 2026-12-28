/**
 * #1279: a verified crawler (Googlebot, Bingbot, OAI-SearchBot, ClaudeBot) got a 503 on a small town's place page
 * whose cards were late and of which nothing was held (`verified_refused`, ~1 200 ms): the deferred page took its name
 * from the place index alone, which lists only the Gemeinden of 10 000 people or more. The digest now gives every
 * Gemeinde's name beside its slug's key (`Place-Label`); the API's place catalogue asked with `min_population=0` lists every
 * Gemeinde, so the late page takes its name from there and is the deferred 200 for every Gemeinde.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiCache, type ApiCache } from "../src/api/cache.js";
import { PLACE_PAGE_BUDGET_MS, PLACE_PAGE_CARDS_MS, resolvePlacePage, type PlacePageAnswer } from "../src/lib/place-page.js";
import { DEFAULT_PLACE_TIMEOUT_MS } from "../src/lib/env.js";
import { API_BASE, RELEASE_A, createApiMock } from "./api-mock.js";
import { catalogueOf } from "./place-api-fake.js";

const hang = (init: { signal?: AbortSignal | null }) => new Promise<never>((_, reject) => init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));

/** The API whose overview of every place hangs; the catalogue lists Köln and, when `brackel`, the small Gemeinde Brackel. */
const api = (brackel: boolean): ApiCache => {
  const rows: [string, string, string][] = [["koeln", "Köln", "05315000"], ...(brackel ? [["brackel", "Brackel", "03353005"] as [string, string, string]] : [])];
  const mock = createApiMock({ offered: RELEASE_A, fields: "all", respond: { listCatalogue: catalogueOf(rows) } });
  const fetchImpl: typeof mock.fetch = (url, init) => (String(url).includes("/overview") ? hang(init as { signal?: AbortSignal }) : mock.fetch(url, init));
  return createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} });
};
const prod = (c: ApiCache) => ({ api: c, index: c, timeoutMs: DEFAULT_PLACE_TIMEOUT_MS });
const within = async (p: Promise<PlacePageAnswer>, ms: number): Promise<PlacePageAnswer | null> => {
  let out: PlacePageAnswer | null = null;
  void p.then((a) => (out = a));
  await vi.advanceTimersByTimeAsync(ms);
  return out;
};

describe("#1279: a small town's page with late cards is the deferred 200, named by the place catalogue", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("a small Gemeinde the catalogue lists (min_population=0) is the page with its cards loading, inside the cards' wait", async () => {
    const a = await within(resolvePlacePage("cs", "brackel", prod(api(true))), PLACE_PAGE_CARDS_MS + 50);
    expect(a).toMatchObject({ state: "current", slug: "brackel", place: { label: "Brackel", slug: "brackel" } });
    // owner 2026-12-22: the late block (the page loads itself again once), no placeholder for the filler
    expect((a as Extract<PlacePageAnswer, { state: "current" }>).place.html).toContain('id="place-late"');
  });

  it("guard: a place the catalogue does not name leaves the page as before — unavailable inside the budget", async () => {
    expect(await within(resolvePlacePage("de", "brackel", prod(api(false))), PLACE_PAGE_BUDGET_MS + 10)).toEqual({ state: "untold" });
  });
});
