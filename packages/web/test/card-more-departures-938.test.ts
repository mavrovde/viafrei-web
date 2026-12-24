/**
 * #938 E1 in the shell: a stop's next departures go through the ONE card fragment route `/fragment/more`
 * (`card=departures`, English words) — the stop, its point and the cursor validated here (#938 B3), read from
 * viafrei-api's `/v1/stop-boards` (row #14), answered no-store and noindex; the card refresh keeps a
 * stop's opened steps; and the pager script is unchanged — no new script carries the steps.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { DEPARTURES_MORE_HEADERS, DEPARTURES_STEPS_MAX, DEPARTURES_STEPS_PER_REQUEST, cardMoreRoute, carriesDeparturesFold, carriesPager, departuresFold, openDeparturesSteps, placeOpenOf } from "../src/lib/card-more.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock, problem, snapshotOf, type MockReply } from "./api-mock.js";
import { renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { REFRESH_JS } from "../src/lib/card-refresh.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";

afterEach(() => {
  vi.useRealTimers();
});

const q = (s: string): URLSearchParams => new URLSearchParams(s);
type Row = Record<string, unknown>;
const recorded = snapshotOf<{ data: { stops: Row[]; window: Row }; meta: Row }>("listStopBoards")!;
const STOP = "de:05315:11201";
const AT = "50.943030,6.958729";
const AFTER = "2026-12-01T18:50:00Z";
const NOW = new Date("2026-12-01T18:45:00Z");
const dep = (i: number, at: string): Row => ({ ...(recorded.data.stops[0]!["departures"] as Row[])[0], id: `j${String(i)}`, line: `L${String(i)}`, plannedAt: at, expectedAt: at, plannedAtLocal: null });
/** The API's board from the cursor: the stop's departures from `from` on (one at the cursor itself, already shown). */
function boards(times: readonly string[]) {
  return (url: URL): MockReply => {
    const from = url.searchParams.get("from") ?? "";
    const stops = recorded.data.stops.map((s) => (s["stopId"] === STOP ? { ...s, departures: times.filter((t) => t >= from).map((t, i) => dep(i, t)) } : s));
    return { status: 200, body: { data: { ...recorded.data, stops, window: { ...recorded.data.window, until: "2026-12-01T19:50:00Z" } }, meta: recorded.meta } };
  };
}
function api(reply: (url: URL) => MockReply = boards([AFTER, "2026-12-01T18:55:00Z", "2026-12-01T19:05:00Z"])) {
  const m = createApiMock({ fields: "all", respond: { listStopBoards: reply } });
  return { m, o: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000, now: () => NOW } };
}
const ask = (qs: string) => new Request(`https://viafrei.de/fragment/more?${qs}`);
const STEP = `card=departures&lang=de&at=${encodeURIComponent(AT)}&stop=${encodeURIComponent(STOP)}&after=${encodeURIComponent(AFTER)}&steps=1`;

describe("#938 E1: a stop's next departures through /fragment/more, from viafrei-api (row #14)", () => {
  it("the place's stations card puts the fold under each stop's board, from its last departure", () => {
    const r = recorded;
    const reads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: { data: r.data, meta: { ...r.meta, notesByFamily: {} }, heldMs: 0, stale: false }, speed: null } as unknown as PlaceCardReads;
    const html = renderPlaceCards("de", reads, { label: "Köln", slug: "koeln", now: NOW });
    const last = ((r.data.stops[0]!["departures"] as Row[]).map((d) => String(d["plannedAt"])).sort().pop() ?? "").replace(/\.\d+Z$/u, "Z");
    expect(html).toContain(`data-more="/fragment/more?card=departures&amp;lang=de&amp;at=50.943030%2C6.958729&amp;stop=de%3A05315%3A11201&amp;after=${encodeURIComponent(last)}&amp;steps=1"`);
    expect(carriesDeparturesFold(html)).toBe(true);
    expect(carriesPager(html)).toBe(false);
  });

  it("reads /v1/stop-boards at the stop's point from the cursor: the departures after it, then the next fold; no-store and noindex", async () => {
    const { m, o } = api();
    const r = await cardMoreRoute(ask(STEP), o);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(DEPARTURES_MORE_HEADERS["Cache-Control"]).toBe("no-store");
    const body = await r.text();
    expect(body).toMatch(/^<table class="pcard__board">/u);
    expect(body.match(/<tr class="pcard__dep/gu)?.length).toBe(2);
    expect(body).toContain(`after=${encodeURIComponent("2026-12-01T19:05:00Z")}&amp;steps=2"`);
    expect(m.calls.map((c) => [c.operationId, c.url.searchParams.get("at"), c.url.searchParams.get("from")])).toEqual([["listStopBoards", AT, AFTER]]);
  });

  it("no departure after the cursor: the end of the window; at the step limit: the time shown up to, never an assistant", async () => {
    const end = await (await cardMoreRoute(ask(STEP), api(boards([AFTER])).o)).text();
    expect(end).toMatch(/^<p class="pcard__note pager__end">Keine weiteren Abfahrten bis 20:50 laut Fahrplan<\/p>$/u);
    const limit = await (await cardMoreRoute(ask(STEP.replace("steps=1", `steps=${String(DEPARTURES_STEPS_MAX)}`)), api().o)).text();
    // 2026-12-15: no pointer to an assistant; the line names the last departure's time the list reached (20:05 Berlin)
    expect(all(limit, "p.pcard__note.pager__end").map(text)).toEqual(["Abfahrten bis 20:05 angezeigt"]);
    expect(limit).not.toMatch(/KI-Assistent|AI assistant/u);
    expect(DEPARTURES_STEPS_MAX).toBe(24);
    expect(limit).not.toContain("<details");
  });

  it("B3: a malformed stop, point, cursor or step, a road, or another card is refused before anything is read", async () => {
    const { m, o } = api();
    for (const bad of [
      STEP.replace(`stop=${encodeURIComponent(STOP)}`, "stop="),
      STEP.replace(`stop=${encodeURIComponent(STOP)}`, "stop=a%20b"),
      STEP.replace(`at=${encodeURIComponent(AT)}`, "at=K%C3%B6ln"),
      STEP.replace(`after=${encodeURIComponent(AFTER)}`, "after=0.1793000000.dDE"),
      STEP.replace("steps=1", `steps=${String(DEPARTURES_STEPS_MAX + 1)}`),
      STEP.replace("steps=1", "steps=100"),
      STEP.replace("lang=de", "lang=xx"),
      STEP.replace("card=departures", "card=roads"),
    ]) {
      const r = await cardMoreRoute(ask(bad), o);
      expect([r.status, r.headers.get("cache-control")], bad).toEqual([400, "no-store"]);
    }
    expect(m.calls).toEqual([]);
  });

  it("a stop the board no longer lists is a 404, a failed read a 502, both no-store", async () => {
    const gone = await cardMoreRoute(ask(STEP.replace(encodeURIComponent(STOP), encodeURIComponent("de:00000:1"))), api().o);
    expect([gone.status, gone.headers.get("cache-control")]).toEqual([404, "no-store"]);
    const failed = await cardMoreRoute(ask(STEP), api(() => problem(503, "x")).o);
    expect([failed.status, failed.headers.get("cache-control")]).toEqual([502, "no-store"]);
  });

  it("the fold is the pager's own details, with the step words", () => {
    expect(departuresFold("en", AT, STOP, AFTER, 1)).toMatch(/^<details class="pcard__more pager" data-deps="1" data-more="[^"]+" data-loaded="More departures loaded" data-refreshed="[^"]+" data-failed="[^"]+"><summary class="pcard__moresum">More departures<\/summary>/u);
  });

  it("without a script: the fold holds a nofollow link to the page with the stop's step opened", () => {
    const fold = departuresFold("de", AT, STOP, AFTER, 1);
    const link = first(fold, "div.pcard__morebody a");
    expect(link?.attrs).toMatchObject({ href: `?stop=${encodeURIComponent(STOP)}&departures=1`, rel: "nofollow" });
    expect(link === null ? null : text(link)).toBe("Weitere Abfahrten");
    expect(departuresFold("de", AT, STOP, AFTER, 3)).toContain("&amp;departures=3\" rel=\"nofollow\"");
  });

  it("without a script: ?stop=<id>&departures=N opens the stop's first N steps in place, each read as the script reads it, the last one's fold linking to N+1", async () => {
    // twenty departures a minute apart from 18:51: more than two steps of eight
    const times = Array.from({ length: 20 }, (_, i) => new Date(Date.parse("2026-12-01T18:51:00Z") + i * 60_000).toISOString().replace(".000Z", "Z"));
    const { m, o } = api(boards(times));
    const page = `<ul><li>${departuresFold("de", AT, STOP, AFTER, 1)}</li><li>${departuresFold("de", AT, "de:other", AFTER, 1)}</li></ul>`;
    expect(await openDeparturesSteps(page, null, o)).toBe(page);
    expect(await openDeparturesSteps(page, "stations:2", o)).toBe(page);
    expect(m.calls).toHaveLength(0);
    const two = await openDeparturesSteps(page, `departures:2@${STOP}`, o);
    // each step where its fold stood: two boards of eight, then the third step's fold
    expect(two.match(/<table class="pcard__board">/gu)?.length).toBe(2);
    expect(two.match(/<details class="pcard__more pager" data-deps="1"/gu)?.length).toBe(2);
    expect(two.match(/<tr class="pcard__dep/gu)?.length).toBe(16);
    // the third step stays a fold, its link asking for three; the other stop is untouched
    expect(two).toContain(`?stop=${encodeURIComponent(STOP)}&amp;departures=3`);
    expect(two).toContain(departuresFold("de", AT, "de:other", AFTER, 1));
    expect(m.calls.map((c) => c.operationId)).toEqual(["listStopBoards", "listStopBoards"]);
  });

  it("without a script: the window's end closes the list; a read that fails leaves the fold and its link", async () => {
    const end = await openDeparturesSteps(departuresFold("de", AT, STOP, AFTER, 1), `departures:6@${STOP}`, api(boards([AFTER])).o);
    expect(all(end, "p.pcard__note.pager__end").map(text)).toEqual(["Keine weiteren Abfahrten bis 20:50 laut Fahrplan"]);
    const failed = api(() => problem(500, "internal"));
    const fold = departuresFold("de", AT, STOP, AFTER, 1);
    expect(await openDeparturesSteps(fold, `departures:2@${STOP}`, failed.o)).toBe(fold);
  });

  it("security review of #200: one request opens at most DEPARTURES_STEPS_PER_REQUEST steps, however many it asks", async () => {
    // a busy stop: a departure every minute for five hours, so every step has a next one
    const times = Array.from({ length: 300 }, (_, i) => new Date(Date.parse(AFTER) + i * 60_000).toISOString().replace(".000Z", "Z"));
    const { m, o } = api(boards(times));
    const html = await openDeparturesSteps(departuresFold("de", AT, STOP, AFTER, 1), `departures:${String(DEPARTURES_STEPS_MAX)}@${STOP}`, o);
    expect(DEPARTURES_STEPS_PER_REQUEST).toBe(6);
    expect(m.calls.length).toBe(DEPARTURES_STEPS_PER_REQUEST);
    // the fold past them links to its own step (one read), never to a page that would open them all again
    const link = first(html, "details.pager .pcard__morebody a")!.attrs["href"]!.replace(/&amp;/gu, "&");
    expect(link.startsWith("/fragment/more?card=departures&")).toBe(true);
    expect(link).toContain(`steps=${String(DEPARTURES_STEPS_PER_REQUEST + 1)}`);
  });

  it("security review of #200: a chain of steps stops when the request's deadline is spent", async () => {
    const times = Array.from({ length: 300 }, (_, i) => new Date(Date.parse(AFTER) + i * 60_000).toISOString().replace(".000Z", "Z"));
    const spent = api(boards(times));
    await openDeparturesSteps(departuresFold("de", AT, STOP, AFTER, 1), `departures:6@${STOP}`, { ...spent.o, endsAt: Date.now() - 1 });
    expect(spent.m.calls.length).toBe(0);
    // the reads take their time on a clock that only they move, so no load on the machine and no odd reading of its
    // clock decides: a read that takes the whole budget has no second one, one that leaves half of it has
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    const reply = boards(times);
    const readsOf = async (readMs: number): Promise<number> => {
      const slow = api((url) => {
        vi.setSystemTime(Date.now() + readMs);
        return reply(url);
      });
      await openDeparturesSteps(departuresFold("de", AT, STOP, AFTER, 1), `departures:6@${STOP}`, { ...slow.o, endsAt: Date.now() + 500 });
      return slow.m.calls.length;
    };
    expect(await readsOf(600)).toBe(1);
    expect(await readsOf(500)).toBe(1);
    expect(await readsOf(250)).toBe(2);
  });

  it("the no-script ?stop=<id>&departures=N (1..DEPARTURES_STEPS_PER_REQUEST) is open=departures:N@<id>; anything else is nothing", () => {
    expect(placeOpenOf(q(`stop=${encodeURIComponent(STOP)}&departures=2`))).toBe(`departures:2@${STOP}`);
    expect(placeOpenOf(q(`stop=${encodeURIComponent(STOP)}&departures=6`))).toBe(`departures:6@${STOP}`);
    for (const x of ["departures=2", "stop=x", "stop=x&departures=7", "stop=x&departures=24", "stop=x&departures=25", "stop=x&departures=100", "stop=x&departures=0", "stop=a%20b&departures=2"]) expect(placeOpenOf(q(x)), x).toBeNull();
  });
});

describe("#938 E1: the scripts carry the steps without a new one", () => {
  it("the pager script loads any `details.pager` with its `data-more` — the departures fold is one; no departures word in it", () => {
    expect(INLINE_SCRIPTS.pager).toContain("details.pager");
    expect(INLINE_SCRIPTS.pager).not.toContain("departures");
  });

  it("a stop's departures fold is no card pager: the home keeps its seven scripts, a place page carries the pager for it", async () => {
    const deps = '<details class="pcard__more pager" data-deps="1" data-more="/fragment/more?card=departures">';
    expect(carriesPager(deps)).toBe(false);
    expect(carriesDeparturesFold(deps)).toBe(true);
    expect(carriesPager(`${deps}<details class="pcard__more pager" data-more="/x">`)).toBe(true);
    expect(carriesDeparturesFold('<details class="pcard__more pager" data-more="/x">')).toBe(false);
    const { readFileSync } = await import("node:fs");
    const block = readFileSync(new URL("../src/components/PlaceBlock.astro", import.meta.url), "utf8");
    expect(block).toContain('(carriesPager(place?.html ?? "") || (source === "page" && carriesDeparturesFold(place?.html ?? "")))');
  });

  it("the card refresh counts a stop's steps as no page of the card, and waits while one is open (a person's reading)", () => {
    expect(REFRESH_JS).toContain("details.pager[data-state=done]:not([data-deps])");
    expect(REFRESH_JS).toContain("details.pager[data-deps][data-state=done]");
    expect(JSON.stringify(INLINE_SCRIPTS)).toContain("data-deps");
  });
});
