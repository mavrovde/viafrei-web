/**
 * The way to the page's one connect how-to (`lib/connect-how.ts`): a link to `#connect-how`, a `hashchange` to it or a
 * page opened at it opens the closed `<details>` around the target, then scrolls to it and focuses it — WebKit and
 * older Firefox do not open the `<details>` for a fragment on their own. Every case runs over the readable source and
 * over the minified text the page carries.
 */
import { describe, expect, it, vi } from "vitest";
import { connectHowScript, openConnectHow } from "../src/lib/connect-how.js";
import { CONNECT_HOW_ID } from "../src/lib/connect-note.js";
import { SOURCE_ANCHOR, entryAnchor } from "../src/site/source-anchor.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";

type Fn = (e?: unknown) => void;

/** An element with what the script touches. */
class El {
  readonly attrs = new Map<string, string>();
  open = false;
  readonly scrolled: unknown[] = [];
  readonly focused: unknown[] = [];
  constructor(
    readonly tag: string,
    readonly parent: El | null = null,
  ) {}
  closest(sel: string): El | null {
    const hit = sel === "a[href]" ? this.tag === "a" && this.attrs.has("href") : this.tag === sel;
    return hit ? this : (this.parent?.closest(sel) ?? null);
  }
  get parentElement(): El | null {
    return this.parent;
  }
  getAttribute(n: string): string | null {
    return this.attrs.get(n) ?? null;
  }
  hasAttribute(n: string): boolean {
    return this.attrs.has(n);
  }
  setAttribute(n: string, v: string): void {
    this.attrs.set(n, v);
  }
  scrollIntoView(o: unknown): void {
    this.scrolled.push(o);
  }
  focus(o: unknown): void {
    this.focused.push(o);
  }
}

function page(opts: { hash?: string; loading?: boolean; target?: boolean } = {}) {
  const on: Record<string, Fn[]> = {};
  const winOn: Record<string, Fn[]> = {};
  const details = new El("details");
  const target = new El("div", new El("summary-sibling", details));
  const ref = new El("a");
  ref.setAttribute("href", `#${CONNECT_HOW_ID}`);
  const inner = new El("span", ref);
  const other = new El("a");
  other.setAttribute("href", "#clients");
  // a source's legal entry: a closed fold in the closed source list, inside an element that is neither
  const list = new El("details");
  const entry = new El("details", new El("li", list));
  const location = {
    hash: opts.hash ?? "",
    get href(): string {
      return `https://viafrei.de/de/connect${this.hash}`;
    },
  };
  const pushState = vi.fn((_s: unknown, _t: string, url: string) => {
    location.hash = url;
  });
  const document = {
    readyState: opts.loading === true ? "loading" : "complete",
    getElementById: (id: string) => (id === entryAnchor("dwd") ? entry : id === CONNECT_HOW_ID && opts.target !== false ? target : null),
    addEventListener: (n: string, f: Fn) => (on[n] ??= []).push(f),
  };
  const w = { document, location, history: { pushState }, addEventListener: (n: string, f: Fn) => (winOn[n] ??= []).push(f) };
  const click = (el: unknown, mods: Record<string, unknown> = {}) => {
    const e = { target: el, preventDefault: vi.fn(), ...mods };
    (on["click"] ?? []).forEach((f) => f(e));
    return e;
  };
  return { w, list, entry, details, target, ref, inner, other, pushState, click, fire: (n: string) => (on[n] ?? []).forEach((f) => f()), fireWin: (n: string) => (winOn[n] ?? []).forEach((f) => f()) };
}

// eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped text is the point
const minified = new Function(`return ${INLINE_SCRIPTS.connecthow};`)() as typeof openConnectHow;
const runs: readonly (readonly [string, typeof openConnectHow])[] = [
  ["source", openConnectHow],
  ["minified", minified],
];

const opened = (p: ReturnType<typeof page>): void => {
  expect(p.details.open).toBe(true);
  expect(p.target.scrolled).toEqual([{ block: "start" }]);
  expect(p.target.focused).toEqual([{ preventScroll: true }]);
  expect(p.target.getAttribute("tabindex")).toBe("-1");
};

describe.each(runs)("the way to the one how-to (%s)", (_, run) => {
  it("a click on a reference (or inside one) opens the details, scrolls, focuses, and keeps the fragment in the address", () => {
    const p = page();
    run(p.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    expect(p.details.open).toBe(false);
    const e = p.click(p.inner);
    expect(e.preventDefault).toHaveBeenCalledOnce();
    expect(p.pushState).toHaveBeenCalledExactlyOnceWith(null, "", `#${CONNECT_HOW_ID}`);
    opened(p);
  });

  it("a second click at the same address opens again without a second history entry", () => {
    const p = page({ hash: `#${CONNECT_HOW_ID}` });
    run(p.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    p.details.open = false;
    p.click(p.ref);
    expect(p.pushState).not.toHaveBeenCalled();
    expect(p.details.open).toBe(true);
  });

  it("a modified, middle or already-handled click on a reference is left to the browser (new tab, new window)", () => {
    const p = page();
    run(p.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    for (const m of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }]) {
      expect(p.click(p.ref, m).preventDefault, JSON.stringify(m)).not.toHaveBeenCalled();
    }
    expect(p.details.open).toBe(false);
    expect(p.pushState).not.toHaveBeenCalled();
    expect(p.click(p.ref, { button: 0 }).preventDefault).toHaveBeenCalled();
  });

  it("any other click, a click on nothing, or a page without the how-to is left to the browser", () => {
    const p = page();
    run(p.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    for (const t of [p.other, new El("p"), null, { closest: undefined }]) expect(p.click(t).preventDefault, JSON.stringify(t)).not.toHaveBeenCalled();
    expect(p.details.open).toBe(false);
    const none = page({ target: false });
    run(none.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    expect(none.click(none.ref).preventDefault).not.toHaveBeenCalled();
    none.w.location.hash = `#${CONNECT_HOW_ID}`;
    none.fireWin("hashchange");
    expect(none.details.open).toBe(false);
  });

  it("a hashchange to the how-to opens it; to anything else, nothing", () => {
    const p = page();
    run(p.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    p.w.location.hash = "#clients";
    p.fireWin("hashchange");
    expect(p.details.open).toBe(false);
    p.w.location.hash = `#${CONNECT_HOW_ID}`;
    p.fireWin("hashchange");
    opened(p);
  });

  it("a page opened at the how-to opens it at once, or once the document is parsed; a set tabindex is kept", () => {
    const now = page({ hash: `#${CONNECT_HOW_ID}` });
    now.target.setAttribute("tabindex", "0");
    run(now.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    expect(now.details.open).toBe(true);
    expect(now.target.getAttribute("tabindex")).toBe("0");
    const later = page({ hash: `#${CONNECT_HOW_ID}`, loading: true });
    run(later.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    expect(later.details.open).toBe(false);
    later.fire("DOMContentLoaded");
    opened(later);
  });

  it("an open details stays open and the target is still shown", () => {
    const p = page();
    p.details.open = true;
    run(p.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    p.click(p.ref);
    opened(p);
  });
});

describe.each(runs)("the way to a source's legal entry (%s)", (_, run) => {
  const at = `#${entryAnchor("dwd")}`;
  const shown = (p: ReturnType<typeof page>): void => {
    expect([p.entry.open, p.list.open], "the entry and the list around it").toEqual([true, true]);
    expect(p.entry.scrolled).toEqual([{ block: "start" }]);
    expect(p.entry.focused).toEqual([{ preventScroll: true }]);
    expect(p.details.open, "the how-to stays as it was").toBe(false);
  };

  it("a page opened at an entry opens it and the list around it, at once or once the document is parsed", () => {
    const now = page({ hash: at });
    run(now.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    shown(now);
    const later = page({ hash: at, loading: true });
    run(later.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    expect(later.entry.open).toBe(false);
    later.fire("DOMContentLoaded");
    shown(later);
  });

  it("a hashchange to an entry opens it; to one the page does not have, nothing", () => {
    const p = page();
    run(p.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    p.w.location.hash = "#source-unknown";
    p.fireWin("hashchange");
    expect([p.entry.open, p.list.open]).toEqual([false, false]);
    p.w.location.hash = at;
    p.fireWin("hashchange");
    shown(p);
  });

  it("a click is the browser's; at the address the page stands at already, which changes no hash, it opens the entry again", () => {
    const p = page();
    run(p.w, CONNECT_HOW_ID, SOURCE_ANCHOR);
    const link = Object.assign(new El("a"), { hash: at, href: `https://viafrei.de/de/connect${at}` });
    link.setAttribute("href", `/de/connect${at}`);
    expect(p.click(link).preventDefault).not.toHaveBeenCalled();
    expect(p.entry.open).toBe(false);
    p.w.location.hash = at;
    expect(p.click(link).preventDefault).not.toHaveBeenCalled();
    shown(p);
  });
});

describe("the page's call", () => {
  it("is the minified text called with the window, the how-to's id and the entries' prefix", () => {
    expect(connectHowScript()).toBe(`(${INLINE_SCRIPTS.connecthow})(window, "connect-how", "source-");`);
  });
});
