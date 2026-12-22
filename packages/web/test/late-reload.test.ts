/**
 * A place page whose cards missed its wait loads itself again ONCE (`lib/late-reload.ts`, owner 2026-12-22): marked,
 * with a floor between tries, never a loop; without a store, under a typing reader or within the floor it says the
 * cards could not be loaded and shows the link. Every case runs twice: over the readable source and over the minified
 * text the page carries (`src/generated/inline-scripts.json`).
 */
import { all, first, text } from "@viafrei/design/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { LATE_RELOAD_MARK, takeLateReload } from "../src/lib/late-mark.js";
import { PLACE_LATE_ID, PLACE_LATE_RELOAD_FLOOR_MS, PLACE_LATE_RELOAD_MS, lateCardsHtml, lateReload, lateReloadScript, type LateReloadConfig } from "../src/lib/late-reload.js";
import { PLACE_PAGE_BUDGET_MS, PLACE_PAGE_CARDS_MS } from "../src/lib/place-page.js";
import { t } from "../src/i18n/index.js";
import { SETTING_SPECS } from "../src/lib/settings.js";

type Note = { textContent: string; hidden: boolean; removeAttribute(n: string): void };
const C: LateReloadConfig = { afterMs: 600, floorMs: 60_000, id: PLACE_LATE_ID, mark: LATE_RELOAD_MARK };

/** A window with what the script touches: the late block, a session store, a location, timers, the document's state. */
function fakeWindow(o: { readonly late?: boolean; readonly store?: "ok" | "throws" | "drops"; readonly kept?: Record<string, string>; readonly path?: string; readonly search?: string; readonly why?: string } = {}) {
  const classes = new Set(["place-fill", "place-fill--loading", "is-loading"]);
  const setClasses = (v: string): void => {
    classes.clear();
    for (const c of v.split(" ")) classes.add(c);
  };
  const attrs: Record<string, string> = { "aria-busy": "true", "data-vf-failtext": "could not be loaded", ...(o.why === undefined ? {} : { "data-vf-late": o.why }) };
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
  const winOn: Record<string, (() => void)[]> = {};
  const body = { tagName: "BODY" };
  const document = {
    hidden: false,
    body,
    documentElement: { tagName: "HTML" },
    activeElement: body as { tagName: string } | null,
    getElementById: (id: string) => (id === PLACE_LATE_ID && o.late !== false ? el : null),
    addEventListener: (n: string, f: () => void) => (docOn[n] ??= []).push(f),
  };
  const location = { pathname: o.path ?? "/de/place/koeln", search: o.search ?? "", reload: vi.fn<() => void>() };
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
  // the reader's acts are heard at the window, while they are on their way down (capture), and never held up (passive)
  const addEventListener = (n: string, f: () => void, opts: unknown): void => {
    expect(opts).toEqual({ capture: true, passive: true });
    (winOn[n] ??= []).push(f);
  };
  const w = { document, location, sessionStorage, Date, addEventListener, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) };
  return { fire: (n: string) => { for (const f of winOn[n] ?? []) f(); }, w, el, classes, attrs, notes, kept, document, location, show: () => { document.hidden = false; for (const f of docOn["visibilitychange"] ?? []) f(); } };
}

const KEY = "vf.late:/de/place/koeln";
const lateCardsHtmlFailText = (lang: "en"): string => t(lang, "place.failed");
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

  it("leaves the one-shot mark of the address right before the reload: the page that loads next is no second view", () => {
    const f = fakeWindow({ path: "/de/place/koeln", search: "?ev=fast" });
    run(f.w, C);
    expect(f.kept[C.mark]).toBeUndefined();
    vi.advanceTimersByTime(C.afterMs);
    expect(f.kept[C.mark]).toBe("/de/place/koeln?ev=fast");
    expect(f.location.reload).toHaveBeenCalledTimes(1);
  });

  it.each(["focusin", "scroll", "keydown", "pointerdown", "touchstart", "wheel"])("a reader who has acted on the page (%s) is not reloaded under their hands: the link instead", (name) => {
    const f = fakeWindow();
    run(f.w, C);
    f.fire(name);
    vi.advanceTimersByTime(C.afterMs);
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(said(f)).toEqual(AGAIN);
    expect(f.kept[C.mark]).toBeUndefined();
  });

  it("focus on ANY element when the time comes, a link or a button too, is no reload; focus on the page's body is none", () => {
    for (const el of [{ tagName: "A" }, { tagName: "BUTTON" }, { tagName: "INPUT" }]) {
      const f = fakeWindow();
      run(f.w, C);
      f.document.activeElement = el;
      vi.advanceTimersByTime(C.afterMs);
      expect(f.location.reload).not.toHaveBeenCalled();
      expect(said(f)).toEqual(AGAIN);
    }
    const g = fakeWindow();
    run(g.w, C);
    g.document.activeElement = g.document.body;
    vi.advanceTimersByTime(C.afterMs);
    expect(g.location.reload).toHaveBeenCalledTimes(1);
  });

  it("a page scrolled before the script listened is not reloaded: no event told it, the page's place does", () => {
    const f = fakeWindow();
    run({ ...f.w, scrollY: 120 }, C);
    vi.advanceTimersByTime(C.afterMs);
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(said(f)).toEqual(AGAIN);
  });

  it.each(["refused", "failed"])("cards that were %s: the script does nothing, ever: no reload, no mark, no timer, the block as the server wrote it", (why) => {
    const f = fakeWindow({ why });
    run(f.w, C);
    vi.advanceTimersByTime(600_000);
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(f.kept).toEqual({});
    expect(vi.getTimerCount()).toBe(0);
    expect(said(f)).toEqual(LOADING);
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
    expect(late?.attrs).not.toHaveProperty("data-vf-late");
    expect(all(html, "[data-vf-fill]")).toEqual([]);
    const notes = all(late!, "p.place-fill__note");
    expect(text(notes[0]!)).toBe("The cards for this place are loading …");
    // a status: what the script writes into it is announced
    expect(notes[0]!.attrs["role"]).toBe("status");
    expect(notes[1]!.attrs).not.toHaveProperty("role");
    expect(notes[1]!.attrs).toHaveProperty("hidden");
    expect(first(notes[1]!, "a")?.attrs["href"]).toBe("/en/place/muenchen");
    expect(text(first(late!, "noscript a")!)).toBe("Reload the page to see the cards");
  });

  it.each(["refused", "failed"] as const)("cards that were %s: the block says at once that they could not be loaded and shows the link to everyone; nothing loads", (why) => {
    const html = lateCardsHtml("en", "/en/place/muenchen", why);
    const late = first(html, `div#${PLACE_LATE_ID}.place-fill.place-fill--loading.is-error`);
    expect(late?.attrs["data-vf-late"]).toBe(why);
    expect(late?.attrs).not.toHaveProperty("aria-busy");
    expect(late?.attrs["class"]).toBe("place-fill place-fill--loading is-error");
    expect(all(html, "noscript, [hidden], [data-vf-fill]")).toEqual([]);
    const notes = all(late!, "p.place-fill__note");
    expect(notes).toHaveLength(2);
    expect(text(notes[0]!)).toBe(lateCardsHtmlFailText("en"));
    expect(notes[0]!.attrs["role"]).toBe("status");
    expect(first(notes[1]!, "a")?.attrs["href"]).toBe("/en/place/muenchen");
    expect(text(first(notes[1]!, "a")!)).toBe("Reload the page to see the cards");
  });

  it("the one-shot mark: read once by the page at its address, removed either way, never a throw", () => {
    const store = (kept: Record<string, string>) => () => ({ getItem: (k: string) => kept[k] ?? null, removeItem: (k: string) => void delete kept[k] });
    const a = { [LATE_RELOAD_MARK]: "/de/place/koeln" };
    expect(takeLateReload(store(a), "/de/place/koeln")).toBe(true);
    expect(a).toEqual({});
    // once: the reader's own reload after it is a view again
    expect(takeLateReload(store(a), "/de/place/koeln")).toBe(false);
    // another address: not this page's reload, and the stale mark is gone
    const b = { [LATE_RELOAD_MARK]: "/de/place/koeln" };
    expect(takeLateReload(store(b), "/de/place/bonn")).toBe(false);
    expect(b).toEqual({});
    expect(takeLateReload(() => { throw new Error("no store"); }, "/de/place/koeln")).toBe(false);
  });

  it("the script is the minified one with the settings, and the settings fit the budget: the reload comes after the reads' own deadline", () => {
    expect(lateReloadScript()).toBe(`(${INLINE_SCRIPTS.late})(window, ${JSON.stringify({ afterMs: PLACE_LATE_RELOAD_MS, floorMs: PLACE_LATE_RELOAD_FLOOR_MS, id: PLACE_LATE_ID, mark: LATE_RELOAD_MARK })});`);
    expect(SETTING_SPECS.placeLateReloadMs).toMatchObject({ env: "WEB_PLACE_LATE_RELOAD_MS", def: 600 });
    expect(SETTING_SPECS.placeLateReloadFloorMs).toMatchObject({ env: "WEB_PLACE_LATE_RELOAD_FLOOR_MS", def: 60_000 });
    // a read runs to the budget; the page stops waiting at the cards' wait: the reload goes after what is between
    expect(PLACE_LATE_RELOAD_MS).toBeGreaterThanOrEqual(PLACE_PAGE_BUDGET_MS - PLACE_PAGE_CARDS_MS);
    expect(PLACE_LATE_RELOAD_FLOOR_MS).toBeGreaterThan(10 * PLACE_LATE_RELOAD_MS);
  });
});
