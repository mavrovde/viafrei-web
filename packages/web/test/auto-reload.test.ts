/**
 * The home's automatic reload as a script (`lib/auto-reload.ts`): the same fresh page every 20 minutes, to the same
 * marked address, but never under a person's hands and never into a hidden tab. Every case runs twice — over the
 * readable source and over the minified text the page carries (`src/generated/inline-scripts.json`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTO_RELOAD_IDLE_MS, AUTO_RELOAD_RETRY_MS, autoReload, autoReloadScript, metaRefreshContent, type AutoReloadConfig } from "../src/lib/auto-reload.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { HOME_REFRESH_CONTENT, HOME_REFRESH_S, HOME_REFRESH_URL } from "../src/site/pages.js";

type Listener = () => void;
type FakeEl = { tagName: string; type?: string; isContentEditable?: boolean; value?: string };

/** A window with what the script touches: listeners, a document with `hidden` and `activeElement`, timers, a location. */
function fakeWindow() {
  const on: Record<string, Listener[]> = {};
  const docOn: Record<string, Listener[]> = {};
  const location = { replace: vi.fn<(to: string) => void>(), reload: vi.fn<() => void>() };
  const document = {
    hidden: false,
    activeElement: null as FakeEl | null,
    fields: [] as FakeEl[],
    querySelectorAll(sel: string): FakeEl[] {
      expect(sel).toBe("input, textarea");
      return this.fields;
    },
    addEventListener: (n: string, f: Listener) => (docOn[n] ??= []).push(f),
  };
  const w = {
    document,
    location,
    Date,
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    addEventListener: (n: string, f: Listener, o: unknown) => {
      expect(o).toEqual({ capture: true, passive: true });
      (on[n] ??= []).push(f);
    },
  };
  return {
    w,
    fire: (n: string) => (on[n] ?? []).forEach((f) => f()),
    show: (hidden: boolean) => {
      document.hidden = hidden;
      (docOn["visibilitychange"] ?? []).forEach((f) => f());
    },
    listens: (n: string) => (on[n] ?? []).length,
  };
}

const C: AutoReloadConfig = { afterMs: HOME_REFRESH_S * 1000, to: HOME_REFRESH_URL, idleMs: AUTO_RELOAD_IDLE_MS, retryMs: AUTO_RELOAD_RETRY_MS };
const MIN = 60_000;

// eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped text is the point
const minified = new Function(`return ${INLINE_SCRIPTS.reload};`)() as typeof autoReload;
const runs: readonly (readonly [string, typeof autoReload])[] = [
  ["source", autoReload],
  ["minified", minified],
];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-02T18:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each(runs)("the automatic reload (%s)", (_, run) => {
  it("reloads to the marked address once its time has passed, by replace, and not a moment before", () => {
    const f = fakeWindow();
    run(f.w, C);
    vi.advanceTimersByTime(C.afterMs - 1);
    expect(f.w.location.replace).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(f.w.location.replace).toHaveBeenCalledExactlyOnceWith("?r=auto");
    expect(f.w.location.reload).not.toHaveBeenCalled();
  });

  it("with no address it reloads the page's own", () => {
    const f = fakeWindow();
    run(f.w, { ...C, to: null });
    vi.advanceTimersByTime(C.afterMs);
    expect(f.w.location.reload).toHaveBeenCalledOnce();
    expect(f.w.location.replace).not.toHaveBeenCalled();
  });

  it("waits while the person touches the page, and goes once they are idle for idleMs", () => {
    const f = fakeWindow();
    run(f.w, C);
    for (const n of ["keydown", "pointerdown", "wheel", "touchstart", "input", "focusin", "scroll"]) expect(f.listens(n), n).toBe(1);
    vi.advanceTimersByTime(C.afterMs - 10_000);
    f.fire("pointerdown");
    vi.advanceTimersByTime(10_000);
    expect(f.w.location.replace).not.toHaveBeenCalled();
    // looks again every retryMs; the touch is 10 s old now, so it goes at the first look after 60 s of quiet
    vi.advanceTimersByTime(AUTO_RELOAD_IDLE_MS - 10_000 - 1);
    expect(f.w.location.replace).not.toHaveBeenCalled();
    vi.advanceTimersByTime(AUTO_RELOAD_RETRY_MS);
    expect(f.w.location.replace).toHaveBeenCalledOnce();
  });

  it("waits while focus is in a field the person types into, whatever the time since the last key", () => {
    const f = fakeWindow();
    run(f.w, C);
    for (const el of [{ tagName: "input", type: "search" }, { tagName: "INPUT", type: "" }, { tagName: "TEXTAREA" }, { tagName: "SELECT" }, { tagName: "DIV", isContentEditable: true }] satisfies FakeEl[]) {
      f.w.document.activeElement = el;
      vi.advanceTimersByTime(C.afterMs + 10 * MIN);
      expect(f.w.location.replace, JSON.stringify(el)).not.toHaveBeenCalled();
    }
    f.w.document.activeElement = null;
    vi.advanceTimersByTime(AUTO_RELOAD_RETRY_MS);
    expect(f.w.location.replace).toHaveBeenCalledOnce();
  });

  it("a screen reader's browse mode moves focus and scrolls without a key: either keeps the page", () => {
    for (const n of ["focusin", "scroll"]) {
      const f = fakeWindow();
      run(f.w, C);
      vi.advanceTimersByTime(C.afterMs - 1000);
      f.fire(n);
      vi.advanceTimersByTime(AUTO_RELOAD_IDLE_MS - 2000);
      expect(f.w.location.replace, n).not.toHaveBeenCalled();
      vi.advanceTimersByTime(AUTO_RELOAD_RETRY_MS);
      expect(f.w.location.replace, n).toHaveBeenCalledOnce();
    }
  });

  it("text typed into any field, focused or not, keeps the page until the field is empty again", () => {
    const f = fakeWindow();
    run(f.w, C);
    const typed: FakeEl = { tagName: "TEXTAREA", value: "half a question" };
    f.w.document.fields = [{ tagName: "INPUT", type: "hidden", value: "x" }, { tagName: "INPUT", type: "checkbox", value: "on" }, { tagName: "INPUT", type: "search", value: "" }, typed];
    vi.advanceTimersByTime(C.afterMs + 10 * MIN);
    expect(f.w.location.replace).not.toHaveBeenCalled();
    typed.value = "";
    vi.advanceTimersByTime(AUTO_RELOAD_RETRY_MS);
    expect(f.w.location.replace).toHaveBeenCalledOnce();
  });

  it("a field outside focus holding a value: an input of text kinds counts, a box, a hidden field or a button does not", () => {
    for (const [el, waits] of [[{ tagName: "input", type: "text", value: "Kö" }, true], [{ tagName: "INPUT", type: "", value: "a" }, true], [{ tagName: "INPUT", type: "HIDDEN", value: "a" }, false], [{ tagName: "INPUT", type: "submit", value: "Go" }, false], [{ tagName: "INPUT", type: "radio", value: "1" }, false]] as const) {
      const f = fakeWindow();
      run(f.w, C);
      f.w.document.fields = [el];
      vi.advanceTimersByTime(C.afterMs);
      expect(f.w.location.replace, JSON.stringify(el)).toHaveBeenCalledTimes(waits ? 0 : 1);
    }
  });

  it("a focused button, box, slider or link is no field: a click leaves focus there and the page still reloads", () => {
    for (const el of [{ tagName: "INPUT", type: "checkbox" }, { tagName: "input", type: "RANGE" }, { tagName: "BUTTON" }, { tagName: "A" }, { tagName: "DIV", isContentEditable: false }] satisfies FakeEl[]) {
      const f = fakeWindow();
      run(f.w, C);
      f.w.document.activeElement = el;
      vi.advanceTimersByTime(C.afterMs);
      expect(f.w.location.replace, JSON.stringify(el)).toHaveBeenCalledOnce();
    }
  });

  it("never reloads a hidden tab; once shown and overdue, it reloads then", () => {
    const f = fakeWindow();
    run(f.w, C);
    vi.advanceTimersByTime(5 * MIN);
    f.show(true);
    vi.advanceTimersByTime(C.afterMs + 30 * MIN);
    expect(f.w.location.replace).not.toHaveBeenCalled();
    f.show(false);
    expect(f.w.location.replace).toHaveBeenCalledOnce();
  });

  it("a tab shown again before its time keeps its time; hiding and showing never doubles the timer", () => {
    const f = fakeWindow();
    run(f.w, C);
    f.show(true);
    f.show(false);
    f.show(true);
    f.show(false);
    vi.advanceTimersByTime(C.afterMs - 1);
    expect(f.w.location.replace).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(f.w.location.replace).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(C.afterMs * 3);
    expect(f.w.location.replace).toHaveBeenCalledOnce();
  });

  it("a page opened hidden starts counting nothing away from its open time: shown after its time, it reloads at once", () => {
    const f = fakeWindow();
    f.w.document.hidden = true;
    run(f.w, C);
    vi.advanceTimersByTime(C.afterMs + 1);
    expect(f.w.location.replace).not.toHaveBeenCalled();
    f.show(false);
    expect(f.w.location.replace).toHaveBeenCalledOnce();
  });

  it("shown again while the person is in a field, an overdue reload still waits for them", () => {
    const f = fakeWindow();
    run(f.w, C);
    f.show(true);
    vi.advanceTimersByTime(C.afterMs + MIN);
    f.w.document.activeElement = { tagName: "INPUT", type: "text" };
    f.show(false);
    expect(f.w.location.replace).not.toHaveBeenCalled();
    f.w.document.activeElement = null;
    vi.advanceTimersByTime(AUTO_RELOAD_RETRY_MS);
    expect(f.w.location.replace).toHaveBeenCalledOnce();
  });
});

describe("the page's script and its no-script fallback", () => {
  it("calls the minified text with the window and the home's configuration, escaping `<`", () => {
    const s = autoReloadScript(HOME_REFRESH_S, "?r=auto&topics=parking");
    expect(s).toBe(`(${INLINE_SCRIPTS.reload})(window, {"afterMs":1200000,"to":"?r=auto&topics=parking","idleMs":60000,"retryMs":15000});`);
    expect(autoReloadScript(5, "</script>")).toContain('"to":"\\u003c/script>"');
    expect(autoReloadScript(5, undefined)).toContain('"to":null');
  });

  it("the fallback's content is the declarative refresh the home had, exactly", () => {
    expect(metaRefreshContent(HOME_REFRESH_S, HOME_REFRESH_URL)).toBe(HOME_REFRESH_CONTENT);
    expect(metaRefreshContent(30, undefined)).toBe("30");
  });
});
