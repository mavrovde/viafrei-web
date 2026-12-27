/**
 * The refresh of a card (`src/lib/card-refresh/`): what it decides, as values, and the shipped script run on one card
 * with a stepped clock: when it asks, what it sends, and what each kind of answer does.
 */
import { Script, createContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { stationLiveChoice } from "../src/features/station/choice.js";
import { askOf, BOARD_KEYS, boardCardOf, cadenceOf, isOwnBoard, pairsOf, tabAfter, waitOf, withBoard, withCharging } from "../src/lib/card-refresh/rules.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";

const CARD = "/fragment/card?place=koeln&card=charging&lang=de";
const BOARD = "/de/station/koeln-hbf";

describe("when a card is asked", () => {
  it("its own cadence, doubled once per failure; none without one", () => {
    expect([cadenceOf("60"), cadenceOf("0"), cadenceOf("-5"), cadenceOf(null), cadenceOf("bald")]).toEqual([60_000, 0, 0, 0, 0]);
    expect([0, 1, 2, 3].map((fails) => waitOf(60_000, fails))).toEqual([60_000, 120_000, 240_000, 480_000]);
  });
});

describe("the addresses", () => {
  it("a card is asked with the pages it shows, the charging card alone with the address's filter", () => {
    const search = "?ev_kw=hpc&x=1&ev_op=a%3Cb&ev_bad=1&ev_free=<b>";
    expect(askOf(CARD, 1, false, search)).toBe(CARD);
    expect(askOf(CARD, 3, false, search)).toBe(`${CARD}&pages=3`);
    expect(askOf(CARD, 2, true, search)).toBe(`${CARD}&pages=2&ev_kw=hpc&ev_op=a%3Cb`);
    expect(askOf(CARD, 1, true, "")).toBe(CARD);
  });

  it("only a fragment of this origin is asked, whatever the card's address says", () => {
    for (const card of ["https://example.org/x?a=1", "//example.org/x?a=1", "javascript:alert(1)", ""]) expect(askOf(card, 2, true, "?ev_kw=ac"), card).toMatch(/^\/fragment\/[^?]*\?/);
  });

  it("the charging form's choices take the place of the ones the address had, everything else stays", () => {
    const form = new FormData();
    expect(withCharging("?topics=a&ev_kw=ac&ev_free=1", form)).toBe("?topics=a");
    expect(withCharging("?ev_kw=ac", form)).toBe("");
    for (const [k, v] of [["ev_term", "card"], ["ev_kw", "hpc"], ["ev_kw", "ac"], ["ev_free", "1"], ["ev_op", "a&b"]] as const) form.append(k, v);
    expect(withCharging("?topics=a&ev_kw=ac", form)).toBe("?topics=a&ev_op=a%26b&ev_kw=hpc,ac&ev_free=1&ev_term=card");
  });

  it("the board's choices replace its own keys in the address and in the card's address; empty and foreign ones are left out", () => {
    const pairs = [["to", "Köln Süd"], ["mode", ""], ["fremd", "1"], ["side", "arr"]] as const;
    expect(withBoard("?mode=rail&topics=a&%74o=x&%zz=1", pairs)).toBe("?topics=a&%zz=1&to=K%C3%B6ln%20S%C3%BCd&side=arr");
    expect(withBoard("?mode=rail", [])).toBe("");
    expect(boardCardOf("/fragment/card?station=x&card=board&time=30", pairs)).toBe("/fragment/card?station=x&card=board&to=K%C3%B6ln%20S%C3%BCd&side=arr");
    expect(boardCardOf("/fragment/card?station=x&time=30", [])).toBe("/fragment/card?station=x");
  });

  it("the board's keys are the choices the station page takes, its step-free view apart", () => {
    const taken = (time: string): string[] => [...new URLSearchParams(stationLiveChoice(new URLSearchParams(`side=arr&mode=bus&platform=4&to=Bonn&line=S6&${time}&issues=1&stepfree=1`))).keys()];
    expect(new Set([...taken("at=10:00"), ...taken("time=30")])).toEqual(new Set(BOARD_KEYS));
  });

  it("a link's choices are read off its query, one that does not decode is dropped", () => {
    expect(pairsOf(`${BOARD}?to=Bonn+Hbf&line=S%206&%zz=1&issues#pcard-station-board`)).toEqual([["to", "Bonn Hbf"], ["line", "S 6"], ["issues", ""]]);
    expect(pairsOf(`${BOARD}#a?b=c`)).toEqual([]);
    expect(pairsOf(BOARD)).toEqual([]);
  });

  it("only a link to this page's own board is applied in place", () => {
    expect([`${BOARD}#pcard-station-board`, `${BOARD}?to=x#pcard-station-board`].map((h) => isOwnBoard(h, BOARD))).toEqual([true, true]);
    for (const h of [BOARD, `${BOARD}#other`, "#pcard-station-board", "/en/station/koeln-hbf#pcard-station-board"]) expect(isOwnBoard(h, BOARD), h).toBe(false);
  });

  it("the arrow keys go round the tabs, Home and End to the ends", () => {
    expect([tabAfter("ArrowRight", 1, 2), tabAfter("ArrowLeft", 0, 2), tabAfter("Home", 1, 2), tabAfter("End", 0, 2), tabAfter("Enter", 0, 2)]).toEqual([0, 1, 0, 1, -1]);
  });
});

type Answer = { readonly status: number; readonly body?: string; readonly id?: string; readonly etag?: string };
type Ask = { readonly at: number; readonly url: string; readonly headers: Record<string, string> };

/** The shipped script on one card of a 60-second cadence; `answers` are given in turn, the last one again and again. */
function page(answers: readonly Answer[]) {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; f: () => void }>();
  const asks: Ask[] = [];
  const listeners = new Map<string, ((e: unknown) => void)[]>();
  const attrs: Record<string, string> = { "data-card": CARD, "data-refresh": "60", "data-failed": "Stand {t}" };
  let line: Record<string, unknown> | null = null;
  const inside = {};
  const card = {
    id: "pcard-fuel",
    className: "pcard",
    innerHTML: "alt",
    hidden: false,
    firstChild: null,
    getAttribute: (k: string) => attrs[k] ?? null,
    setAttribute: () => undefined,
    removeAttribute: () => undefined,
    querySelector: (s: string) => (s === ".pcard__refreshfail" ? line : null),
    querySelectorAll: () => [],
    contains: (x: unknown) => x === inside,
    insertBefore: (p: Record<string, unknown>) => {
      line = p;
      p.remove = () => (line = null);
    },
  };
  let served: Answer = { status: 200 };
  const template = { content: { get firstElementChild() { return { id: served.id ?? card.id, className: "pcard", innerHTML: served.body }; } } };
  const document = {
    hidden: false,
    activeElement: null as unknown,
    documentElement: { lang: "de" },
    body: { appendChild: () => undefined },
    addEventListener: (t: string, f: (e: unknown) => void) => listeners.set(t, [...(listeners.get(t) ?? []), f]),
    dispatchEvent: () => true,
    getElementById: () => null,
    querySelectorAll: (s: string) => (s === ".pcard[data-card]" ? [card] : []),
    createElement: (tag: string) => (tag === "template" ? template : { setAttribute: () => undefined }),
  };
  const setTimeout = (f: () => void, ms: number): number => {
    timers.set(nextId, { at: now + ms, f });
    return nextId++;
  };
  const clearTimeout = (id: number): boolean => timers.delete(id);
  class Clock extends Date {
    constructor(...a: [] | [string]) {
      super(a[0] ?? now);
    }
    static override now = (): number => now;
  }
  const fetch = (url: string, init: { headers: Record<string, string> }): Promise<unknown> => {
    served = answers[Math.min(asks.length, answers.length - 1)]!;
    asks.push({ at: now / 1000, url, headers: init.headers });
    const { status, body = "", etag } = served;
    return status === 0 ? Promise.reject(new TypeError("offline")) : Promise.resolve({ status, headers: { get: (k: string) => (k === "ETag" ? (etag ?? null) : null) }, text: () => Promise.resolve(body) });
  };
  const settle = (): Promise<void> => new Promise((r) => setImmediate(r));
  const win = { setTimeout };
  new Script(`(${INLINE_SCRIPTS.refresh})({ backoff: 3, sample: 0 })`).runInContext(createContext({ document, location: { search: "", pathname: "/de", hash: "" }, history: {}, window: win, setTimeout, clearTimeout, fetch, Date: Clock, Intl, CustomEvent: class {} }));
  return {
    asks,
    card,
    failed: () => (line === null ? null : line.textContent),
    /** The clock goes on by whole seconds, each timer at its own instant. */
    wait: async (seconds: number) => {
      const end = now + seconds * 1000;
      for (;;) {
        const [id, t] = [...timers].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0] ?? [];
        if (id === undefined || t === undefined) break;
        timers.delete(id);
        now = t.at;
        t.f();
        await settle();
      }
      now = end;
    },
    focusInside: (on: boolean) => void (document.activeElement = on ? inside : null),
    show: async (visible: boolean) => {
      document.hidden = !visible;
      for (const f of listeners.get("visibilitychange") ?? []) f({});
      await settle();
    },
    click: async () => {
      const button = { closest: (s: string) => (s === ".pcard__refresh" ? button : s === ".pcard[data-card]" ? card : null) };
      for (const f of listeners.get("click") ?? []) f({ target: button, preventDefault: () => undefined });
      await settle();
    },
  };
}
const times = (p: { asks: readonly Ask[] }): number[] => p.asks.map((a) => a.at);

describe("the shipped script on one card", () => {
  it("asks once a cadence, with the validator of the copy it shows", async () => {
    const p = page([{ status: 200, body: "neu", etag: '"1"' }, { status: 304 }]);
    await p.wait(180);
    expect(times(p)).toEqual([60, 120, 180]);
    expect(p.asks.map((a) => a.headers["If-None-Match"])).toEqual([undefined, '"1"', '"1"']);
    expect(p.card.innerHTML).toBe("neu");
  });

  it("asks nothing while the tab is hidden, and once on return when it is due", async () => {
    const p = page([{ status: 304 }]);
    await p.show(false);
    await p.wait(600);
    expect(times(p)).toEqual([]);
    await p.show(true);
    expect(times(p)).toEqual([600]);
    // back before the next one is due: nothing is asked early
    await p.show(false);
    await p.wait(10);
    await p.show(true);
    expect(times(p)).toEqual([600]);
  });

  it("a failure keeps the card, says the time of what stays and doubles the wait up to eight times; a success clears it", async () => {
    const p = page([{ status: 503 }, { status: 0 }, { status: 200, id: "fremd" }, { status: 500 }, { status: 500 }, { status: 200, body: "neu" }]);
    await p.wait(1_619);
    expect(times(p)).toEqual([60, 180, 420, 900, 1_380]);
    expect(p.card.innerHTML).toBe("alt");
    expect(p.failed()).toBe("Stand 01:00");
    await p.click();
    expect([p.card.innerHTML, p.failed()]).toEqual(["neu", null]);
  });

  it("a card its page no longer shows is not asked again by itself, nor when the tab comes back", async () => {
    const p = page([{ status: 404 }]);
    await p.wait(3_600);
    await p.show(false);
    await p.wait(3_600);
    await p.show(true);
    expect(times(p)).toEqual([60]);
  });

  it("a card with the keyboard's focus inside is neither asked nor replaced; it is one cadence after the focus left", async () => {
    const p = page([{ status: 200, body: "neu" }]);
    p.focusInside(true);
    await p.wait(170);
    expect([times(p), p.card.innerHTML]).toEqual([[], "alt"]);
    p.focusInside(false);
    await p.wait(10);
    expect([times(p), p.card.innerHTML]).toEqual([[180], "neu"]);
  });
});
