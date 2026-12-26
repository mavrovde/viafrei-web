/**
 * 2026-12-15 (every card lists every row): a station board's window past its read (the API's most rows, 40) stands
 * behind the pager's fold, read on demand through `/fragment/more?card=board`: one read per open, on the card lane,
 * at most `STATION_BOARD_STEPS` steps; every row of the window reachable, none twice; no line points to an assistant.
 */
import { describe, expect, it } from "vitest";
import { all, first, text, type El } from "@viafrei/design/testing";
import { cardMoreRoute } from "../src/lib/card-more.js";
import { createApiCache, type ApiCache, type CachedReadOptions } from "../src/api/cache.js";
import { API_BASE, createApiMock, snapshotOf, type MockReply } from "./api-mock.js";
import { boardCard } from "../src/features/station/board.js";
import { STATION_LIMITS } from "../src/features/station/rules.js";
import { boardMoreAskOf, STATION_BOARD_STEPS } from "../src/features/station/board-more.js";
import { NO_FILTER } from "../src/features/station/board-filter.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import type { BlockRead } from "../src/blocks/common.js";

type Row = Record<string, unknown>;
const rec = snapshotOf<{ data: { departures: Row[]; window: Row } & Row; meta: Row }>("listStationDepartures")!;
const NOW = new Date("2026-12-01T18:45:34Z");
const FROM = "2026-12-01T18:45:34.456Z";
const UNTIL = "2026-12-01T19:45:34.456Z";
const W = BLOCKS_COPY.de.station.live;

/** A busy hour: `n` departures, two a minute from 18:46 (so two rows share each instant). */
const hour = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => {
    const at = new Date(Date.parse("2026-12-01T18:46:00Z") + Math.floor(i / 2) * 60_000).toISOString().replace(".000Z", "Z");
    return { ...rec.data.departures[0], id: `d${String(i)}`, journeyId: `j${String(i)}`, line: `L${String(i)}`, plannedAt: at, expectedAt: at, plannedAtLocal: null };
  });
/** The API: the window's rows from `from` on, at most `limit`, `matched` counting the window. */
function station(rows: readonly Row[]) {
  return (url: URL): MockReply => {
    const from = url.searchParams.get("from") ?? FROM;
    const until = url.searchParams.get("duration_min") === null ? UNTIL : new Date(Date.parse(from) + Number(url.searchParams.get("duration_min")) * 60_000).toISOString();
    const inWindow = rows.filter((r) => String(r["plannedAt"]) >= from.replace(/\.\d+Z$/u, "Z") && Date.parse(String(r["plannedAt"])) < Date.parse(until));
    const limit = Number(url.searchParams.get("limit") ?? "10");
    return { status: 200, body: { data: { ...rec.data, departures: inWindow.slice(0, limit), window: { ...rec.data.window, from, until, matched: inWindow.length, matchedAll: inWindow.length } }, meta: rec.meta } };
  };
}
function api(rows: readonly Row[]) {
  const m = createApiMock({ fields: "all", respond: { listStationDepartures: station(rows) } });
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
  const lanes: unknown[] = [];
  const spied: ApiCache = { ...cache, get: ((path: never, params: never, o: CachedReadOptions = {}) => (lanes.push(o.first ?? "card"), cache.get(path, params, o))) as ApiCache["get"] };
  return { m, lanes, o: { cache: spied, timeoutMs: 1000, now: () => NOW } };
}
const pageRead = (rows: readonly Row[]): BlockRead => {
  const body = station(rows)(new URL(`${API_BASE}/v1/stations/koeln-hbf/departures?limit=${String(STATION_LIMITS.board)}`)).body as { data: unknown; meta: Row };
  return { data: body.data, meta: { ...(body.meta as object), notesByFamily: {} } as unknown as BlockRead["meta"], heldMs: 0, stale: false };
};
const one = (html: string | El, sel: string): El => {
  const e = first(html, sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};
const moreOf = (html: string | El): string | null => {
  const v = first(html, "details.pager")?.attrs["data-more"];
  return v === undefined ? null : v.replace(/&amp;/gu, "&");
};
const ask = (path: string) => new Request(`https://viafrei.de${path}`);

describe("a station board lists every row of its window (2026-12-15)", () => {
  it("86 departures (Hamburg Hbf's hour): 40 on the page, the rest in two on-demand steps, each row once, one card-lane read per open", async () => {
    const rows = hour(86);
    const page = boardCard("de", pageRead(rows), NOW, null, { slug: "koeln-hbf", filter: NO_FILTER });
    const dep = one(page, "#pcard-station-board-dep");
    const ids = all(dep, "tr.pcard__dep").map(text);
    expect(ids.length).toBe(STATION_LIMITS.board);
    expect(text(one(dep, "details.pager summary"))).toBe(fill(W.boardMore, { n: 46 }));
    expect(page).not.toMatch(/KI-Assistent|AI assistant/u);
    const { m, lanes, o } = api(rows);
    let next = moreOf(dep);
    const seen = [...ids];
    let steps = 0;
    while (next !== null) {
      const r = await cardMoreRoute(ask(next), o);
      expect([r.status, r.headers.get("cache-control"), r.headers.get("x-robots-tag")]).toEqual([200, "no-store", "noindex, nofollow"]);
      const html = await r.text();
      seen.push(...all(html, "tr.pcard__dep").map(text));
      next = moreOf(html);
      steps++;
    }
    expect(steps).toBe(2);
    expect(seen.length).toBe(86);
    expect(new Set(seen).size).toBe(86);
    // each open: one read of the board's rows from the last row's instant to the window's end, never the page's first lane
    expect(m.calls.map((c) => [c.url.searchParams.get("limit"), c.url.searchParams.get("from"), c.url.searchParams.get("duration_min")])).toEqual([
      ["40", "2026-12-01T19:05:00Z", "41"],
      ["40", "2026-12-01T19:24:00Z", "22"],
    ]);
    expect(lanes).toEqual(["card", "card"]);
  });

  it("at the steps' limit the rest is counted, never folded further; past it the request is refused unread", async () => {
    const rows = hour(86);
    const { m, o } = api(rows);
    const at = `/fragment/more?card=board&lang=de&station=koeln-hbf&side=dep&after=2026-12-01T19%3A05%3A00Z&skip=2&until=2026-12-01T19%3A45%3A34Z&steps=${String(STATION_BOARD_STEPS)}`;
    const html = await (await cardMoreRoute(ask(at), o)).text();
    expect(first(html, "details")).toBeNull();
    expect(text(one(html, "p.pcard__note"))).toBe(fill(W.boardMore, { n: 8 }));
    for (const bad of [
      at.replace(`steps=${String(STATION_BOARD_STEPS)}`, `steps=${String(STATION_BOARD_STEPS + 1)}`),
      at.replace("station=koeln-hbf", "station=K%C3%B6ln%20Hbf"),
      at.replace("side=dep", "side=up"),
      at.replace("until=2026-12-01T19%3A45%3A34Z", "until=2026-12-01T19%3A04%3A00Z"),
      at.replace("until=2026-12-01T19%3A45%3A34Z", "until=2026-12-03T19%3A45%3A34Z"),
      at.replace("skip=2", "skip=-1"),
    ]) {
      expect(boardMoreAskOf(new URL(`https://x${bad}`).searchParams), bad).toBeNull();
      expect((await cardMoreRoute(ask(bad), o)).status, bad).toBe(400);
    }
    expect(m.calls.length).toBe(1);
    expect(STATION_BOARD_STEPS).toBe(10);
  });

  it("the person's choices ride along: the step reads the same side, line and destination", async () => {
    const rows = hour(50);
    const page = boardCard("de", pageRead(rows), NOW, pageRead(rows), { slug: "koeln-hbf", filter: { ...NO_FILTER, side: "arr", line: "18" } });
    const more = moreOf(one(page, "#pcard-station-board-arr"));
    expect(more).toContain("side=arr");
    expect(more).toContain("line=18");
    const { m, o } = api(rows);
    await cardMoreRoute(ask(more!), o);
    expect(Object.fromEntries(m.calls[0]!.url.searchParams)).toMatchObject({ direction: "arrivals", line: "18", limit: "40" });
  });

  it("a board whose window fits its read carries no fold", () => {
    const page = boardCard("de", pageRead(hour(30)), NOW, null, { slug: "koeln-hbf", filter: NO_FILTER });
    expect(first(one(page, "#pcard-station-board-dep"), "details.pager")).toBeNull();
  });
});
