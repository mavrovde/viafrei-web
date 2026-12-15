/**
 * #15: a motorway's stretch, direction and layer pages from viafrei-api: the address read in
 * the web against the API's junctions, the conditions asked for the stretch and carriageway, the canonical path (a 301
 * for another spelling, a 303 for the form), a layer choice leaving the other layers' cards out; the home's commute
 * card cut from the API's road page; a card's no-script pager (the API's cursor), a search, the type filter and the
 * charging filter (`listMotorwayCharging`'s proposed parameters) on a stretch; an old location-code stretch address.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache, type ApiCache, type CachedReadOptions } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { chargingAskOf, pagerPagesOf, readConditionsPages } from "../src/blocks/motorway-pager.js";
import { commuteRoute } from "../src/lib/commute.js";
import { legacyRedirect } from "../src/lib/legacy-redirects.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { API_BASE, createApiMock, exampleOf, type ApiMock, type MockReply } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const EXITS = [
  { id: "58:1:1", number: "1", name: "AS Südstadt", kind: "junction", state: "09", lat: 48.0, lon: 11.0, km: 0, order: 1 },
  { id: "58:1:2", number: "2", name: "AS Mittelort", kind: "junction", state: "09", lat: 48.5, lon: 11.1, km: 55.2, order: 2 },
  { id: "58:1:3", number: "3", name: "AK Kreuzfeld", kind: "interchange", state: "09", lat: 49.0, lon: 11.2, km: 110.4, order: 3 },
  { id: "58:1:4", number: "4", name: "AS Nordheim", kind: "junction", state: "09", lat: 49.5, lon: 11.3, km: 166.0, order: 4 },
];
const list = (): MockReply => {
  const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listMotorways");
  ex.data = [{ ...ex.data[0], road: "A3", name: "A3", exits: EXITS }];
  return { status: 200, body: ex };
};
const setup = (respond: Record<string, (url: URL) => MockReply> = {}, offered: readonly string[] = []) => {
  const m = createApiMock({ respond: { listMotorways: list, ...respond }, offered });
  mocks.push(m);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
  return { m, cache, api: { cache, catalogue: cache, timeoutMs: 2_000 } };
};
const condCalls = (m: ApiMock) => m.calls.filter((c) => c.operationId === "getMotorwayConditions").map((c) => Object.fromEntries(c.url.searchParams));

describe("the stretch, direction and layer pages from the API", () => {
  it("a canonical stretch with a direction: the conditions of that stretch and carriageway, a variant page at its own path", async () => {
    const { m, api } = setup();
    const a = await resolveMotorwayPage("de", "a3", "mittelort-to-kreuzfeld/towards-nordheim", new URLSearchParams(), api);
    expect(a).toMatchObject({ kind: "page", road: "A3", variant: true, path: "/de/autobahn/a3/mittelort-to-kreuzfeld/towards-nordheim" });
    // every page of the stretch's conditions at the API's largest page (the recorded answer names a next page, which repeats it)
    const q = { from_exit: "58:1:2", to_exit: "58:1:3", direction: "north", limit: "100", lang: "de" };
    expect(condCalls(m)).toEqual([q, { ...q, cursor: "20" }]);
  });

  it("another spelling is a 301 to the canonical path, the form a 303, a segment naming nothing the road's page; the layers kept", async () => {
    const { api } = setup();
    expect(await resolveMotorwayPage("de", "a3", "kreuzfeld-to-mittelort", new URLSearchParams("f=1&layer=parking"), api)).toEqual({ kind: "redirect", to: "/de/autobahn/a3/mittelort-to-kreuzfeld?f=1&layer=parking", status: 301 });
    expect(await resolveMotorwayPage("de", "a3", undefined, new URLSearchParams("from=mittelort&to=nordheim&dir=neg"), api)).toEqual({ kind: "redirect", to: "/de/autobahn/a3/mittelort-to-nordheim/towards-suedstadt", status: 303 });
    expect(await resolveMotorwayPage("de", "a3", "nowhere-to-elsewhere", new URLSearchParams(), api)).toEqual({ kind: "redirect", to: "/de/autobahn/a3", status: 301 });
  });

  it("a layer choice leaves the other layers' cards out; the whole road is asked unfiltered", async () => {
    const { m, api } = setup();
    const a = await resolveMotorwayPage("de", "a3", undefined, new URLSearchParams("f=1&layer=parking"), api);
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.variant).toBe(true);
    expect(condCalls(m)).toEqual([{ limit: "100", lang: "de" }, { limit: "100", cursor: "20", lang: "de" }]);
    expect(a.html).not.toContain('id="mwk-weather"');
  });
});

/** The conditions in pages of one situation each, three in all, each page naming the next by its cursor. */
const paged = (url: URL): MockReply => {
  const ex = exampleOf<{ data: Record<string, unknown>; meta: Record<string, unknown> }>("getMotorwayConditions");
  const n = Number(url.searchParams.get("cursor") ?? "0");
  const s0 = (ex.data["situations"] as readonly Record<string, unknown>[] | undefined)?.[0] ?? {};
  ex.data = { ...ex.data, situations: [{ ...s0, id: `s${String(n)}` }] };
  ex.meta = { ...ex.meta, page: n < 2 ? { limit: 1, hasMore: true, nextCursor: String(n + 1) } : { limit: 1, hasMore: false, nextCursor: null } };
  return { status: 200, body: ex };
};

describe("the stretch page's pager, search and filters from the API", () => {
  it("a ?<card>=N pager follows the conditions' cursor for N pages, at most the cap, every page's situations in one list", async () => {
    expect(pagerPagesOf(new URLSearchParams("jams=3"))).toBe(3);
    expect(pagerPagesOf(new URLSearchParams("jams=1&x=2"))).toBe(1);
    expect(pagerPagesOf(new URLSearchParams("closures=99"), 10)).toBe(10);
    const { m, cache } = setup({ getMotorwayConditions: paged });
    const r = await readConditionsPages(cache, "de", { road: "A3" }, 5);
    expect(condCalls(m)).toEqual([{ lang: "de" }, { cursor: "1", lang: "de" }, { cursor: "2", lang: "de" }]);
    expect(((r?.data as { situations: { id: string }[] }).situations).map((x) => x.id)).toEqual(["s0", "s1", "s2"]);
  });

  it("a page that repeats the rows before it ends the read: each situation once, no further page asked", async () => {
    // an answer naming a next page that holds only rows already read (a list that moved at the seam, or the recorded
    // answer, which repeats itself): the read stops there, never ten copies
    const same = (url: URL): MockReply => {
      const ex = exampleOf<{ data: Record<string, unknown>; meta: Record<string, unknown> }>("getMotorwayConditions");
      ex.meta = { ...ex.meta, page: { limit: 100, hasMore: true, nextCursor: String(Number(url.searchParams.get("cursor") ?? "0") + 100) } };
      return { status: 200, body: ex };
    };
    const { m, cache } = setup({ getMotorwayConditions: same });
    const r = await readConditionsPages(cache, "de", { road: "A3" }, 10);
    expect(condCalls(m)).toHaveLength(2);
    const ids = ((r?.data as { situations: { id: string }[] }).situations).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("review of #200: the later pages share one deadline, the request's or the first read's start plus timeoutMs", async () => {
    // a road whose every page holds new rows: unbounded, ten pages would be read one after another
    const fresh = (url: URL): MockReply => {
      const ex = exampleOf<{ data: { situations: Record<string, unknown>[] } & Record<string, unknown>; meta: Record<string, unknown> }>("getMotorwayConditions");
      const c = url.searchParams.get("cursor") ?? "0";
      ex.data = { ...ex.data, situations: ex.data.situations.map((x, i) => ({ ...x, id: `${c}-${String(i)}` })) };
      ex.meta = { ...ex.meta, page: { limit: 100, hasMore: true, nextCursor: String(Number(c) + 1) } };
      return { status: 200, body: ex };
    };
    const free = setup({ getMotorwayConditions: fresh });
    await readConditionsPages(free.cache, "de", { road: "A3" }, 10);
    expect(condCalls(free.m)).toHaveLength(10);
    // the request's deadline already spent: the first page alone
    const spent = setup({ getMotorwayConditions: fresh });
    await readConditionsPages(spent.cache, "de", { road: "A3" }, 10, { timeoutMs: 2000, endsAt: Date.now() - 1 });
    expect(condCalls(spent.m)).toHaveLength(1);
    // each page takes 400 ms of a 1000 ms deadline: the second is asked with what is left; past it less than the limiter's
    // least start (200 ms) is left, so no third
    const slow = setup({
      getMotorwayConditions: (url) => {
        const until = Date.now() + 400;
        while (Date.now() < until) {
          // the API is slow
        }
        return fresh(url);
      },
    });
    // each later page asked of the cache: its cursor and the deadline it was given
    const later: { cursor: unknown; timeoutMs: number | undefined }[] = [];
    const spied: ApiCache = {
      ...slow.cache,
      get: ((path: never, params: Record<string, unknown> | undefined, o: CachedReadOptions = {}) => {
        if (params?.["cursor"] !== undefined) later.push({ cursor: params["cursor"], timeoutMs: o.timeoutMs });
        return slow.cache.get(path, params as never, o);
      }) as ApiCache["get"],
    };
    await readConditionsPages(spied, "de", { road: "A3" }, 10, { timeoutMs: 1000 });
    expect(condCalls(slow.m)).toHaveLength(2);
    // the second page gets only what is left (under the 1000 ms), and no third is asked of the limiter at all
    expect(later).toHaveLength(1);
    expect(later[0]!.timeoutMs).toBeLessThan(1000);
    // the stretch page passes the request's deadline down (`MotorwayApiPath.endsAt`): spent, its first page alone
    const page = setup({ getMotorwayConditions: paged });
    await resolveMotorwayPage("de", "a3", "mittelort-to-kreuzfeld", new URLSearchParams(""), { ...page.api, endsAt: Date.now() - 1 });
    expect(condCalls(page.m).map((q) => q["cursor"] ?? "")).toEqual([""]);
  });

  it("web 0.12.10: the later pages the counts announce are asked at once, bounded, and taken only along the cursor chain", async () => {
    // SYNTHETIC: a road of `kept` situations, `limit` a page, the cursor the offset (as the API mints it) unless `jump`
    const road = (kept: number, jump = false) => (url: URL): MockReply => {
      const ex = exampleOf<{ data: { situations: Record<string, unknown>[] } & Record<string, unknown>; meta: Record<string, unknown> }>("getMotorwayConditions");
      const at = Number(url.searchParams.get("cursor") ?? "0");
      const limit = Number(url.searchParams.get("limit"));
      const s0 = ex.data.situations[0] ?? {};
      const rows = Array.from({ length: Math.max(0, Math.min(limit, kept - at)) }, (_, i) => ({ ...s0, id: `r${String(at + i)}` }));
      const end = at + rows.length;
      ex.data = { ...ex.data, situations: rows, counts: [{ sourceFamily: "roads_alpha", situations: kept }] };
      ex.meta = { ...ex.meta, page: end < kept ? { limit, hasMore: true, nextCursor: String(jump && at > 0 ? end + 1 : end) } : { limit, hasMore: false, nextCursor: null } };
      return { status: 200, body: ex };
    };
    // each later page asked of the cache: its cursor, and how many were in flight when it was asked
    const spy = (cache: ApiCache) => {
      const asked: string[] = [];
      let flying = 0;
      let most = 0;
      const spied: ApiCache = {
        ...cache,
        get: ((path: never, params: Record<string, unknown> | undefined, o: CachedReadOptions = {}) => {
          const c = params?.["cursor"];
          if (typeof c !== "string") return cache.get(path, params as never, o);
          asked.push(c);
          flying += 1;
          most = Math.max(most, flying);
          return cache.get(path, params as never, o).finally(() => {
            flying -= 1;
          });
        }) as ApiCache["get"],
      };
      return { spied, asked, most: () => most };
    };
    const ids = (r: BlockRead | null): string[] => ((r?.data as { situations: { id: string }[] }).situations).map((x) => x.id);
    const all = Array.from({ length: 7 }, (_, i) => `r${String(i)}`);
    // one after another (concurrency 1): the chain's list, one read in flight
    const one = setup({ getMotorwayConditions: road(7) });
    const serial = spy(one.cache);
    expect(ids(await readConditionsPages(serial.spied, "de", { road: "A3", limit: 2 }, 10, { concurrency: 1 }))).toEqual(all);
    expect(serial.most()).toBe(1);
    // at once: the same list, the pages 2..4 in flight together, none past the kept count (7 rows: cursors 2, 4, 6)
    const many = setup({ getMotorwayConditions: road(7) });
    const ahead = spy(many.cache);
    expect(ids(await readConditionsPages(ahead.spied, "de", { road: "A3", limit: 2 }, 10, { concurrency: 4 }))).toEqual(all);
    expect(ahead.most()).toBe(3);
    expect([...ahead.asked].sort()).toEqual(["2", "4", "6"]);
    // bounded: two at a time, still every page once
    const two = setup({ getMotorwayConditions: road(7) });
    const bounded = spy(two.cache);
    expect(ids(await readConditionsPages(bounded.spied, "de", { road: "A3", limit: 2 }, 10, { concurrency: 2 }))).toEqual(all);
    expect(bounded.most()).toBe(2);
    expect([...bounded.asked].sort()).toEqual(["2", "4", "6"]);
    // a chain that leaves the guesses after page 2 (its cursor 5, not 4): the guesses of 4 and 6 are not taken, the list
    // is the chain's, read on by its own cursors
    const odd = setup({ getMotorwayConditions: road(7, true) });
    const chain = setup({ getMotorwayConditions: road(7, true) });
    const guessed = ids(await readConditionsPages(odd.cache, "de", { road: "A3", limit: 2 }, 10, { concurrency: 4 }));
    expect(guessed).toEqual(["r0", "r1", "r2", "r3", "r5", "r6"]);
    expect(guessed).toEqual(ids(await readConditionsPages(chain.cache, "de", { road: "A3", limit: 2 }, 10, { concurrency: 1 })));
    // the request's deadline spent: no page is asked ahead
    const spent = setup({ getMotorwayConditions: road(7) });
    const none = spy(spent.cache);
    await readConditionsPages(none.spied, "de", { road: "A3", limit: 2 }, 10, { timeoutMs: 2000, endsAt: Date.now() - 1, concurrency: 4 });
    expect(condCalls(spent.m)).toHaveLength(1);
    expect(none.asked).toEqual([]);
    // the pager's cap holds: three pages asked, two of them later ones
    const capped = setup({ getMotorwayConditions: road(7) });
    const cap = spy(capped.cache);
    expect(ids(await readConditionsPages(cap.spied, "de", { road: "A3", limit: 2 }, 3, { concurrency: 4 }))).toEqual(all.slice(0, 6));
    expect([...cap.asked].sort()).toEqual(["2", "4"]);
  });

  it("the pager, a search and the type filter on a stretch are its page; an unknown key is a 301 to it, the view kept", async () => {
    const { m, api } = setup({ getMotorwayConditions: paged });
    const a = await resolveMotorwayPage("de", "a3", "mittelort-to-kreuzfeld", new URLSearchParams("jams=2&find=Kreuzfeld&show=jams"), api);
    expect(a).toMatchObject({ kind: "page", variant: true, path: "/de/autobahn/a3/mittelort-to-kreuzfeld" });
    // every page, whatever the pager asks (a card counts only what it lists, so the page lists all it reads)
    expect(condCalls(m).map((q) => q["cursor"] ?? "")).toEqual(["", "1", "2"]);
    expect(await resolveMotorwayPage("de", "a3", "mittelort-to-kreuzfeld", new URLSearchParams("show=jams&junk=1"), api)).toEqual({ kind: "redirect", to: "/de/autobahn/a3/mittelort-to-kreuzfeld?show=jams", status: 301 });
    // an exit page with a query is still its junction's page, as a variant (0.11.7: noindex, the bare exit page its canonical)
    expect(await resolveMotorwayPage("de", "a3", "exit-2-mittelort", new URLSearchParams("junk=1"), api)).toMatchObject({ kind: "page", variant: true, path: "/de/autobahn/a3/exit-2-mittelort" });
  });

  it("the charging filter asks listMotorwayCharging with its proposed parameters, values of no meaning dropped", async () => {
    expect(chargingAskOf(new URLSearchParams("ev_op=ionity&ev_kw=hpc,fast,xx&ev_plug=ccs2&ev_free=1&ev_term=open247"))).toEqual({ operator: "ionity", power_bands: "hpc,fast", connector: "ccs2", only_available: true, conditions: "open247" });
    expect(chargingAskOf(new URLSearchParams("ev_kw=zz"))).toEqual({});
    const { m, api } = setup({}, ["listMotorwayCharging.power_bands", "listMotorwayCharging.only_available"]);
    const a = await resolveMotorwayPage("de", "a3", undefined, new URLSearchParams("ev_kw=hpc&ev_free=1"), api);
    expect(a.kind).toBe("page");
    const asked = m.calls.filter((c) => c.operationId === "listMotorwayCharging").map((c) => Object.fromEntries(c.url.searchParams));
    // the card's read carries the filter; beside it, under a choice, the road's unfiltered read is the bar's circle
    // (prod 0.11.7's bar offered what the whole road held), and no other charging read is made
    expect(asked).toHaveLength(2);
    expect(asked).toContainEqual({ power_bands: "hpc", only_available: "true", lang: "de" });
    expect(asked).toContainEqual({ lang: "de" });
  });
});

describe("an old location-code stretch address (stretch-lcl)", () => {
  it("is a 301 to the stretch's path read against the API's junctions, the layers kept", async () => {
    const { cache } = setup();
    const r = await legacyRedirect(new URL("http://site.test/de/autobahn/a3?from=2&to=4&dir=pos&f=1&layer=parking"), { timeoutMs: 2_000 }, Date.now() + 2_000, cache);
    expect(r?.status).toBe(301);
    expect(r?.headers.get("location")).toBe("/de/autobahn/a3/mittelort-to-nordheim/towards-nordheim?f=1&layer=parking");
  });
});

describe("the commute card from the API's road page", () => {
  it("cuts the first block of the API's page; the road in the body, never kept", async () => {
    const { cache } = setup();
    const req = new Request("http://site.test/fragment/commute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ road: "A3", lang: "de" }) });
    const r = await commuteRoute(req, cache);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const html = await r.text();
    expect(html).toContain('id="commute-card"');
    expect(html).toContain('href="/de/autobahn/a3"');
  });
});
