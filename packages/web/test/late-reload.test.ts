/**
 * A place page whose cards missed its wait loads itself again ONCE (`lib/late-reload.ts`, owner 2026-12-22): marked,
 * with a floor between tries, never a loop; without a store, under a typing reader or within the floor it says the
 * cards could not be loaded and shows the link. Every case runs twice: over the readable source and over the minified
 * text the page carries (`src/generated/inline-scripts.json`).
 */
import { all, first, text } from "@viafrei/design/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { PLACE_LATE_ID, PLACE_LATE_RELOAD_FLOOR_MS, PLACE_LATE_RELOAD_MS, lateCardsHtml, lateReload, lateReloadScript, type LateReloadConfig } from "../src/lib/late-reload.js";
import { PLACE_PAGE_BUDGET_MS, PLACE_PAGE_CARDS_MS } from "../src/lib/place-page.js";
import { SETTING_SPECS } from "../src/lib/settings.js";

type Note = { textContent: string; hidden: boolean; removeAttribute(n: string): void };
const C: LateReloadConfig = { afterMs: 600, floorMs: 60_000, id: PLACE_LATE_ID };

/** A window with what the script touches: the late block, a session store, a location, timers, the document's state. */
function fakeWindow(o: { readonly late?: boolean; readonly store?: "ok" | "throws" | "drops"; readonly kept?: Record<string, string>; readonly path?: string } = {}) {
  const classes = new Set(["place-fill", "place-fill--loading", "is-loading"]);
  const setClasses = (v: string): void => {
    classes.clear();
    for (const c of v.split(" ")) classes.add(c);
  };
  const attrs: Record<string, string> = { "aria-busy": "true", "data-vf-failtext": "could not be loaded" };
  const note = (t: string, hidden: boolean): Note => ({ textContent: t, hidden, removeAttribute(n) { if (n === "hidden") this.hidden = false; } });
  const notes = [note("loading", false), note("load again", true)];
  const el = {
    set className(v: string) {
      setClasses(v);
    },
    setAttribute: (n: string, v: string) => (attrs[n] = v),
    getAttribute: (n: string) => attrs[n] ?? null,
    querySelectorAll: (sel: string) => (expect(sel).toBe("p.place-fill__note"), notes),
  };
  const kept: Record<string, string> = { ...(o.kept ?? {}) };
  const docOn: Record<string, (() => void)[]> = {};
  const document = {
    hidden: false,
    activeElement: null as { tagName: string; type?: string; isContentEditable?: boolean } | null,
    getElementById: (id: string) => (id === PLACE_LATE_ID && o.late !== false ? el : null),
    addEventListener: (n: string, f: () => void) => (docOn[n] ??= []).push(f),
  };
  const location = { pathname: o.path ?? "/de/place/koeln", search: "", reload: vi.fn<() => void>() };
  const sessionStorage = {
    getItem: (k: string): string | null => {
      if (o.store === "throws") throw new Error("no store");
      return kept[k] ?? null;
    },
    setItem: (k: string, v: string): void => {
      if (o.store === "throws") throw new Error("no store");
      if (o.store !== "drops") kept[k] = v;
    },
  };
  const w = { document, location, sessionStorage, Date, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) };
  return { w, el, classes, attrs, notes, kept, document, location, show: () => { document.hidden = false; for (const f of docOn["visibilitychange"] ?? []) f(); } };
}

const KEY = "vf.late:/de/place/koeln";
const said = (f: ReturnType<typeof fakeWindow>) => ({ text: f.notes[0]!.textContent, link: !f.notes[1]!.hidden, error: f.classes.has("is-error"), loading: f.classes.has("is-loading"), busy: f.attrs["aria-busy"] });
const LOADING = { text: "loading", link: false, error: false, loading: true, busy: "true" };
const AGAIN = { text: "could not be loaded", link: true, error: true, loading: false, busy: "false" };

// eslint-disable-next-line @typescript-eslint/no-implied-eval -- the minified text the page carries, run as the page runs it
const shipped = new Function(`return (${INLINE_SCRIPTS.late})`)() as typeof lateReload;

describe.each([
  ["source", lateReload],
  ["shipped", shipped],
] as const)("a late place page's one reload (%s)", (_name, run) => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });
  afterEach(() => vi.useRealTimers());

  it("reloads the page once, after its wait, and marks it under the page's address first", () => {
    const f = fakeWindow();
    run(f.w, C);
    expect(f.kept[KEY]).toBe("1000000");
    vi.advanceTimersByTime(C.afterMs - 1);
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(said(f)).toEqual(LOADING);
    vi.advanceTimersByTime(1);
    expect(f.location.reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(600_000);
    expect(f.location.reload).toHaveBeenCalledTimes(1);
  });

  it("late again within the floor of its reload: no second reload, the block says so and shows the link", () => {
    const f = fakeWindow({ kept: { [KEY]: String(1_000_000 - C.floorMs + 1) } });
    run(f.w, C);
    vi.advanceTimersByTime(600_000);
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(said(f)).toEqual(AGAIN);
    // the mark is the reload's, not this page's: the floor is not pushed on by a page that did not reload
    expect(f.kept[KEY]).toBe(String(1_000_000 - C.floorMs + 1));
  });

  it("once the floor has passed, a late page reloads again, once; another address has its own mark", () => {
    const f = fakeWindow({ kept: { [KEY]: String(1_000_000 - C.floorMs) } });
    run(f.w, C);
    vi.advanceTimersByTime(C.afterMs);
    expect(f.location.reload).toHaveBeenCalledTimes(1);
    const other = fakeWindow({ kept: { [KEY]: "999999" }, path: "/de/place/bonn" });
    run(other.w, C);
    vi.advanceTimersByTime(C.afterMs);
    expect(other.location.reload).toHaveBeenCalledTimes(1);
  });

  it.each(["throws", "drops"] as const)("a session store that %s: never a reload (it could not be bounded), the link at once", (store) => {
    const f = fakeWindow({ store });
    run(f.w, C);
    vi.advanceTimersByTime(600_000);
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(said(f)).toEqual(AGAIN);
  });

  it("a reader typing in a field when the time comes is not reloaded under their hands: the link instead", () => {
    const f = fakeWindow();
    run(f.w, C);
    f.document.activeElement = { tagName: "INPUT", type: "search" };
    vi.advanceTimersByTime(C.afterMs);
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(said(f)).toEqual(AGAIN);
    // a button keeps focus after a click: not typing
    const g = fakeWindow();
    run(g.w, C);
    g.document.activeElement = { tagName: "INPUT", type: "checkbox" };
    vi.advanceTimersByTime(C.afterMs);
    expect(g.location.reload).toHaveBeenCalledTimes(1);
  });

  it("a hidden tab is reloaded when it is shown, once", () => {
    const f = fakeWindow();
    run(f.w, C);
    f.document.hidden = true;
    vi.advanceTimersByTime(C.afterMs + 5_000);
    expect(f.location.reload).not.toHaveBeenCalled();
    f.show();
    f.show();
    expect(f.location.reload).toHaveBeenCalledTimes(1);
  });

  it("a page with its cards (no late block) does nothing: no mark, no timer, no reload", () => {
    const f = fakeWindow({ late: false });
    run(f.w, C);
    vi.advanceTimersByTime(600_000);
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(f.kept).toEqual({});
  });
});

describe("the late block and the page's script", () => {
  it("the block: the loading sentence, the link hidden for the script and shown without one, in the page's language", () => {
    const html = lateCardsHtml("en", "/en/place/muenchen");
    const late = first(html, `div#${PLACE_LATE_ID}.place-fill.place-fill--loading.is-loading`);
    expect(late?.attrs["aria-busy"]).toBe("true");
    expect(all(html, "[data-vf-fill]")).toEqual([]);
    const notes = all(late!, "p.place-fill__note");
    expect(text(notes[0]!)).toBe("The cards for this place are loading …");
    expect(notes[1]!.attrs).toHaveProperty("hidden");
    expect(first(notes[1]!, "a")?.attrs["href"]).toBe("/en/place/muenchen");
    expect(text(first(late!, "noscript a")!)).toBe("Reload the page to see the cards");
  });

  it("the script is the minified one with the settings, and the settings fit the budget: the reload comes after the reads' own deadline", () => {
    expect(lateReloadScript()).toBe(`(${INLINE_SCRIPTS.late})(window, ${JSON.stringify({ afterMs: PLACE_LATE_RELOAD_MS, floorMs: PLACE_LATE_RELOAD_FLOOR_MS, id: PLACE_LATE_ID })});`);
    expect(SETTING_SPECS.placeLateReloadMs).toMatchObject({ env: "WEB_PLACE_LATE_RELOAD_MS", def: 600 });
    expect(SETTING_SPECS.placeLateReloadFloorMs).toMatchObject({ env: "WEB_PLACE_LATE_RELOAD_FLOOR_MS", def: 60_000 });
    // a read runs to the budget; the page stops waiting at the cards' wait: the reload goes after what is between
    expect(PLACE_LATE_RELOAD_MS).toBeGreaterThanOrEqual(PLACE_PAGE_BUDGET_MS - PLACE_PAGE_CARDS_MS);
    expect(PLACE_LATE_RELOAD_FLOOR_MS).toBeGreaterThan(10 * PLACE_LATE_RELOAD_MS);
  });
});
