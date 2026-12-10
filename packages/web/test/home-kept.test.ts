/**
 * #772: a home live block is never dropped for want of a kept render.
 *
 * After the 2.1.19 deploy `the public smoke` failed in four runs of five, each
 * on one home page one vantage got whole and the other got without the
 * motorway panel, the "Heute" facts or one fact: the block missed the panel
 * deadline, and the shell had nothing of its own to answer with. These pin the
 * shell's own last good answer per block and language — the cold case (a
 * block that does not arrive after one that did), the eviction case (the
 * motorway LRU walked out by the motorway pages), and the bounds that keep a
 * kept copy true.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMBEDDED_TILES, FACTS, PENDING_TILES, fetchTiles, type FetchLike } from "../src/lib/tiles.js";
import { clearHomeKept, homeKeptCapacity, homeKeptSize } from "../src/lib/home-kept.js";
import { PANEL_DEADLINE_MS } from "../src/lib/fill.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const CADENCE_S = 60;
const tile = (id: string, state = "ok", n = "1"): string =>
  `<section class="tile is-${state}" id="tile-${id}" aria-labelledby="tile-${id}-title"><header class="tile__head"><h3 class="tile__title" id="tile-${id}-title">x</h3></header><p class="tile__figure"><span class="tile__num num">${n}</span></p></section>`;
const fact = (id: string, state = "ok", n = "1"): string => `<section class="tile tile--fact is-${state}" id="fact-${id}"><p>${n}</p></section>`;
const top = (n: string): string => `<section class="motorway-top" id="motorway-top"><p>${n}</p></section>`;

type Answer = Awaited<ReturnType<FetchLike>>;
const answer = (status: number, body: string, etag: string | null = null): Answer => ({
  status,
  headers: { get: (h: string) => (h === "content-type" ? "text/html; charset=utf-8" : h === "tile-cadence-seconds" ? String(CADENCE_S) : h === "etag" ? etag : null) },
  text: () => Promise.resolve(body),
});
const hang: FetchLike = (_u, init) => new Promise((_r, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));

/** A digest that answers every home block with figure `n`. */
const healthy =
  (n: string): FetchLike =>
  (url) => {
    const id = /\/internal\/tiles\/([a-z]+)\?/.exec(url)?.[1] ?? "";
    if (url.includes("/internal/motorway/top")) return Promise.resolve(answer(200, top(n), `"t${n}"`));
    return Promise.resolve(answer(200, url.includes("view=fact") ? fact(id, "ok", n) : tile(id, "ok", n)));
  };
const o = (fetchImpl: FetchLike) => ({ baseUrl: "http://digest:8791", timeoutMs: 2000, fetchImpl, deadlineMs: PANEL_DEADLINE_MS });

beforeEach(() => {
  clearHomeKept();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the home's tiles, facts and pending slot (#772)", () => {
  it("a block that misses the deadline after one that arrived is the kept one: no placeholder, no fact left out", async () => {
    await fetchTiles("uk", o(healthy("7")));
    const after = await fetchTiles("uk", o(hang));
    for (const id of EMBEDDED_TILES) {
      expect(after[id].fetched, id).toBe("ok");
      expect(after[id].kept, id).toBe(true);
      expect(after[id].html, id).toBe(tile(id, "ok", "7"));
    }
    expect(after.facts.map((f) => f.id)).toEqual(FACTS.map((id) => `fact-${id}`));
    expect(after.pending.transit?.html).toBe(tile("transit", "ok", "7"));
  });

  it("is kept per language: a block seen in German does not answer a Ukrainian home", async () => {
    await fetchTiles("de", o(healthy("7")));
    const uk = await fetchTiles("uk", o(hang));
    expect(uk.facts).toEqual([]);
    expect(uk.lifts.fetched).toBe("deferred");
    expect(uk.pending.transit).toBeNull();
  });

  it("a refused connection and a 5xx are answered from the kept block too; a 404 and a block that is not live are answers and stand", async () => {
    await fetchTiles("de", o(healthy("7")));
    const refused: FetchLike = () => Promise.reject(new Error("ECONNREFUSED"));
    expect((await fetchTiles("de", o(refused))).facts.length).toBe(FACTS.length);
    const failing: FetchLike = () => Promise.resolve(answer(502, "<p>bad gateway</p>"));
    expect((await fetchTiles("de", o(failing))).reports.kept).toBe(true);
    const gate: FetchLike = () => Promise.resolve(answer(404, "<p>no permitted line</p>"));
    const gated = await fetchTiles("de", o(gate));
    expect(gated.facts).toEqual([]);
    expect(gated.reports.kept).toBeUndefined();
    const empty: FetchLike = (url) => {
      const id = /\/internal\/tiles\/([a-z]+)\?/.exec(url)?.[1] ?? "";
      return Promise.resolve(answer(200, url.includes("view=fact") ? fact(id, "empty") : tile(id, "empty")));
    };
    const notLive = await fetchTiles("de", o(empty));
    expect(notLive.facts).toEqual([]);
    expect(notLive.pending.transit).toBeNull();
    // …and an answer that is not live does not replace the kept one either
    expect((await fetchTiles("de", o(hang))).facts.length).toBe(FACTS.length);
  });

  it("a kept block answers for its own cadence and not a second longer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.parse("2026-10-15T19:50:00Z");
    vi.setSystemTime(t0);
    await fetchTiles("ro", o(healthy("7")));
    vi.setSystemTime(t0 + CADENCE_S * 1000 - 1);
    expect((await fetchTiles("ro", o(hang))).facts.length).toBe(FACTS.length);
    vi.setSystemTime(t0 + CADENCE_S * 1000);
    const late = await fetchTiles("ro", o(hang));
    expect(late.facts).toEqual([]);
    expect(late.reports.fetched).toBe("deferred");
  });

  it("holds every home slot in every language and nothing else, so nothing is ever evicted", async () => {
    for (const lang of LIVE_LANGS) {
      await fetchTiles(lang, o(healthy("1")));
    }
    expect(homeKeptCapacity()).toBe((EMBEDDED_TILES.length + FACTS.length + PENDING_TILES.length) * LIVE_LANGS.length);
    expect(homeKeptSize()).toBe(homeKeptCapacity());
    // the fragment route's fetches (no deadline) keep nothing of the home's
    clearHomeKept();
    await fetchTiles("de", { baseUrl: "http://digest:8791", timeoutMs: 2000, fetchImpl: healthy("1") });
    expect(homeKeptSize()).toBe(0);
  });
});

