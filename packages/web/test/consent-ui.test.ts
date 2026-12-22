/**
 * The consent dialog with no framework (`src/analytics/consent-ui.ts`), driven on a small stand-in for the page: the
 * markup the Svelte islands rendered, the bar's order of events (consent default, remembered decision, gtag and
 * Clarity after consent only, the page view at once), the settings dialog that loads nothing, and the footer link.
 * The rendered pages and real browsers: `e2e/consent-1185.e2e.ts`, `e2e/clarity-717.e2e.ts`, `e2e/csp.e2e.ts`.
 */
import { LATE_RELOAD_MARK } from "../src/lib/late-mark.js";
import { describe, expect, it, vi } from "vitest";
import type { ClarityApi } from "../src/analytics/clarity.js";
import { CONSENT_KEY } from "../src/analytics/consent-store.js";
import { CONSENT_HOST, GTAG_ORIGIN, mountBar, mountConsent, mountSettings, openPanel, stateSentence, type ConsentConfig, type ConsentWords, type Win } from "../src/analytics/consent-ui.js";
import { CODE_COPY_EVENT } from "../src/analytics/listener.js";
import { ENDPOINT_COPY_EVENT } from "../src/lib/endpoint-copy.js";

type Listener = (ev: FakeEvent) => void;
type FakeEvent = { type: string; target?: unknown; key?: string; detail?: unknown; defaultPrevented?: boolean; preventDefault?: () => void };

/** Just enough of an element: attributes, children, listeners, `closest` for a tag, `[attr]` or `.class`. */
class El {
  readonly attrs = new Map<string, string>();
  readonly children: El[] = [];
  readonly listeners = new Map<string, Listener[]>();
  parent: El | null = null;
  textContent = "";
  offsetHeight = 20;
  focused = false;
  async = false;
  src = "";
  constructor(readonly tagName: string) {}
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
  append(...els: El[]): void {
    for (const e of els) {
      e.parent = this;
      this.children.push(e);
    }
  }
  appendChild(e: El): El {
    this.append(e);
    return e;
  }
  remove(): void {
    const p = this.parent;
    if (p !== null) p.children.splice(p.children.indexOf(this), 1);
    this.parent = null;
  }
  addEventListener(type: string, l: Listener, opts?: { once?: boolean }): void {
    const once = opts?.once === true;
    const wrapped: Listener = once
      ? (ev) => {
          this.listeners.set(type, (this.listeners.get(type) ?? []).filter((x) => x !== wrapped));
          l(ev);
        }
      : l;
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), wrapped]);
  }
  dispatch(ev: FakeEvent): void {
    for (const l of [...(this.listeners.get(ev.type) ?? [])]) l(ev);
  }
  matches(sel: string): boolean {
    if (sel.startsWith("[") && sel.endsWith("]")) return this.attrs.has(sel.slice(1, -1));
    if (sel.startsWith(".")) return (this.getAttribute("class") ?? "").split(" ").includes(sel.slice(1));
    return /^[a-z]+$/u.test(sel) && this.tagName === sel;
  }
  closest(sel: string): El | null {
    if (this.matches(sel)) return this;
    return this.parent === null ? null : this.parent.closest(sel);
  }
  focus(): void {
    this.focused = true;
  }
  /** Every element below, depth first. */
  all(): El[] {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
  find(pred: (e: El) => boolean): El | undefined {
    return this.all().find(pred);
  }
}
/** An element with `style` as the dialog uses it (`removeProperty`, `setProperty`), read back with `get`. */
function styled(e: El): El & { style: { removeProperty: (k: string) => void; setProperty: (k: string, v: string) => void; get: (k: string) => string | undefined } } {
  const map = new Map<string, string>();
  Object.defineProperty(e, "style", {
    value: { removeProperty: (k: string) => map.delete(k), setProperty: (k: string, v: string) => map.set(k, v), get: (k: string) => map.get(k) },
  });
  return e as never;
}

type Page = {
  win: Win & { dataLayer?: IArguments[]; vfAnalytics?: boolean; vfGtagLoaded?: boolean; clarity?: unknown };
  doc: El & { head: El; documentElement: El & { lang: string }; cookie: string; referrer: string };
  store: Map<string, string>;
  observed: El[];
  disconnected: number;
  micro: (() => void)[];
  cookies: string[];
  flush: () => void;
  /** LCP 2: the frame callbacks, then the tasks they queued (the frame's paint stands between them). */
  frames: (() => void)[];
  tasks: (() => void)[];
  paint: () => void;
};

/** A page: html lang, head, body with the host, a storage, a clock, a microtask queue, a ResizeObserver. */
function page(o: { lang?: string; href?: string; hash?: string; stored?: string; storageThrows?: boolean; maxHeight?: string; lineHeight?: string; now?: number } = {}): Page {
  const cookies: string[] = [];
  const doc = new El("#document") as Page["doc"];
  const html = new El("html") as Page["doc"]["documentElement"];
  html.lang = o.lang ?? "de";
  const head = new El("head");
  doc.append(html);
  html.append(head);
  Object.defineProperty(doc, "head", { value: head });
  Object.defineProperty(doc, "documentElement", { value: html });
  doc.referrer = "https://example.org/x?q=1";
  Object.defineProperty(doc, "cookie", {
    get: () => "_ga=1; _ga_X=2; _clck=3; other=4",
    set: (v: string) => cookies.push(v),
  });
  Object.assign(doc, {
    createElement: (tag: string) => styled(new El(tag)),
    querySelector: (sel: string) => doc.find((e) => e.tagName === sel) ?? null,
  });
  const store = new Map<string, string>();
  if (o.stored !== undefined) store.set(CONSENT_KEY, o.stored);
  const observed: El[] = [];
  const micro: (() => void)[] = [];
  const frames: (() => void)[] = [];
  const tasks: (() => void)[] = [];
  const p: Page = {
    win: undefined as never,
    doc,
    store,
    observed,
    disconnected: 0,
    micro,
    cookies,
    flush: () => micro.splice(0).forEach((f) => f()),
    frames,
    tasks,
    paint: () => {
      frames.splice(0).forEach((f) => f());
      tasks.splice(0).forEach((f) => f());
    },
  };
  const href = o.href ?? "https://viafrei.de/de?x=1#y";
  const url = new URL(href);
  const now = o.now ?? Date.parse("2026-12-02T12:00:00Z");
  class FakeDate extends Date {
    static override now(): number {
      return now;
    }
  }
  const win = {
    document: doc,
    location: { href, pathname: url.pathname, search: url.search, hostname: url.hostname, hash: o.hash ?? url.hash },
    Date: FakeDate,
    Element: El,
    addEventListener: () => undefined, // Clarity's click guard (`startClarity`), tested in clarity-717
    queueMicrotask: (f: () => void) => micro.push(f),
    requestAnimationFrame: (f: () => void) => frames.push(f),
    setTimeout: (f: () => void) => tasks.push(f),
    getComputedStyle: () => ({ lineHeight: o.lineHeight ?? "16px", maxHeight: o.maxHeight ?? "100px" }),
    ResizeObserver: class {
      constructor(readonly cb: () => void) {}
      observe(e: El): void {
        observed.push(e);
      }
      disconnect(): void {
        p.disconnected += 1;
      }
    },
  } as Record<string, unknown>;
  Object.defineProperty(win, "localStorage", {
    get: () => {
      if (o.storageThrows === true) throw new Error("denied");
      return { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
    },
  });
  p.win = win as never;
  return p;
}

const WORDS: ConsentWords = {
  title: "Statistik?",
  body: "Wir zählen Besuche.",
  accept: "Zustimmen",
  decline: "Ablehnen",
  more: "Mehr",
  privacyHref: "/de/datenschutz",
  states: { none: "Noch nichts entschieden.", denied: "Abgelehnt am {date}.", granted: "Zugestimmt am {date}." },
};
const BAR = (extra: { clarity?: string } = {}): ConsentConfig & { mode: "bar" } => ({ mode: "bar", tag: "G-TEST1", ...WORDS, ...extra });

function clarityApi(): ClarityApi & { calls: string[] } {
  const calls: string[] = [];
  return { calls, init: (id) => calls.push(`init:${id}`), consentV2: (o) => calls.push(`consentV2:${JSON.stringify(o)}`), consent: (c) => calls.push(`consent:${String(c)}`) };
}

/** The dataLayer as plain arrays. */
const layer = (p: Page): unknown[][] => (p.win.dataLayer ?? []).map((a) => [...a]);
const events = (p: Page): string[] => layer(p).filter((a) => a[0] === "event").map((a) => String(a[1]));
const host = (p: Page): El => {
  const h = new El(CONSENT_HOST);
  p.doc.documentElement.append(h);
  return h;
};
const button = (h: El, d: "denied" | "granted"): El => h.find((e) => e.getAttribute("data-vf-consent") === d)!;
const click = (e: El): void => e.dispatch({ type: "click" });
const texts = (h: El): string[] => h.all().map((e) => e.textContent).filter((t) => t !== "");

describe("openPanel: the islands' markup", () => {
  it("title, state, body with the privacy link, decline then accept; Escape refuses, another key does nothing", () => {
    const p = page();
    const h = host(p);
    const decided: string[] = [];
    const panel = openPanel(p.win, h as never, WORDS, "Abgelehnt am 1. Dezember 2026.", false, (d) => decided.push(d));
    const root = h.children[0]!;
    expect(Object.fromEntries(root.attrs)).toEqual({ class: "consent", role: "dialog", "aria-modal": "false", "aria-labelledby": "vf-consent-title", "aria-describedby": "vf-consent-body" });
    const box = root.find((e) => e.getAttribute("class") === "consent__text")!;
    expect(box.getAttribute("tabindex")).toBeNull();
    expect(box.children.map((e) => `${e.getAttribute("id") ?? ""}:${e.textContent}`)).toEqual(["vf-consent-title:Statistik?", "vf-consent-current:Abgelehnt am 1. Dezember 2026.", "vf-consent-body:Wir zählen Besuche. "]);
    expect(box.find((e) => e.getAttribute("role") === "status")?.getAttribute("class")).toBe("consent__state");
    const link = box.find((e) => e.tagName === "a")!;
    expect([link.getAttribute("href"), link.textContent]).toEqual(["/de/datenschutz", "Mehr"]);
    const actions = root.find((e) => e.getAttribute("class") === "consent__actions")!;
    expect(actions.children.map((b) => [b.getAttribute("type"), b.getAttribute("class"), b.getAttribute("data-vf-consent"), b.textContent])).toEqual([
      ["button", "btn", "denied", "Ablehnen"],
      ["button", "btn", "granted", "Zustimmen"],
    ]);
    expect(panel.accept).toBe(actions.children[1]);
    root.dispatch({ type: "keydown", key: "Enter" });
    root.dispatch({ type: "keydown", key: "Escape" });
    click(actions.children[0]!);
    click(actions.children[1]!);
    expect(decided).toEqual(["denied", "denied", "granted"]);
    expect(p.observed).toEqual([]);
    panel.close();
    expect(h.children).toEqual([]);
    expect(p.disconnected).toBe(0);
  });

  it("the sheet: focusable text, no state; grows to the title plus one line when the cap is too low, and is watched", () => {
    const p = page({ maxHeight: "30px", lineHeight: "16.4px" });
    const h = host(p);
    const panel = openPanel(p.win, h as never, WORDS, undefined, true, () => undefined);
    const root = h.children[0]!;
    expect(root.getAttribute("class")).toBe("consent consent--sheet");
    const box = root.find((e) => e.getAttribute("class") === "consent__text")! as unknown as ReturnType<typeof styled>;
    expect(box.getAttribute("tabindex")).toBe("0");
    expect(box.find((e) => e.getAttribute("id") === "vf-consent-current")).toBeUndefined();
    expect(box.style.get("max-height")).toBe("37px");
    expect(p.observed.map((e) => e.getAttribute("id"))).toEqual(["vf-consent-title"]);
    panel.close();
    expect(p.disconnected).toBe(1);
  });

  it("the sheet within its cap keeps the stylesheet's height", () => {
    const p = page();
    const h = host(p);
    openPanel(p.win, h as never, WORDS, undefined, true, () => undefined);
    const box = h.find((e) => e.getAttribute("class") === "consent__text")! as unknown as ReturnType<typeof styled>;
    expect(box.style.get("max-height")).toBeUndefined();
  });
});

describe("stateSentence (R3)", () => {
  it("nothing stored, a refusal with its day in the page's language, and a storage that cannot be read", () => {
    expect(stateSentence(page().win, WORDS.states)).toBe("Noch nichts entschieden.");
    expect(stateSentence(page({ stored: "denied|2026-12-01" }).win, WORDS.states)).toBe("Abgelehnt am 1. Dezember 2026.");
    expect(stateSentence(page({ lang: "en", stored: "granted|2026-12-01" }).win, WORDS.states)).toBe("Zugestimmt am December 1, 2026.");
    expect(stateSentence(page({ storageThrows: true }).win, WORDS.states)).toBe("Noch nichts entschieden.");
  });
});

describe("mountBar: a first visit", () => {
  it("sets the consent default, opens the sheet with the focus on accept, and loads nothing before an answer", () => {
    const p = page();
    const h = host(p);
    mountBar(p.win, h as never, BAR(), clarityApi());
    expect(layer(p)).toEqual([["consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" }]]);
    // LCP 2: the default is set at once; the sheet waits for the frame that paints the main content
    expect(h.children).toEqual([]);
    expect([p.frames.length, p.tasks.length]).toEqual([1, 0]);
    p.frames.splice(0).forEach((f) => f());
    expect(h.children).toEqual([]);
    expect(p.tasks).toHaveLength(1);
    p.tasks.splice(0).forEach((f) => f());
    expect(h.children[0]?.getAttribute("class")).toBe("consent consent--sheet");
    expect(button(h, "granted").focused).toBe(false);
    p.flush();
    expect(button(h, "granted").focused).toBe(true);
    expect(p.doc.head.children).toEqual([]);
  });

  it("LCP 2: a hidden tab, which paints no frame, opens the sheet after a task; the words and choices are the same as at once", () => {
    const p = page();
    const h = host(p);
    Object.defineProperty(p.doc, "hidden", { value: true });
    mountBar(p.win, h as never, BAR(), clarityApi());
    expect([h.children.length, p.frames.length, p.tasks.length]).toEqual([0, 0, 1]);
    p.paint();
    const q = page();
    const g = host(q);
    (q.win as unknown as Record<string, unknown>).requestAnimationFrame = undefined;
    mountBar(q.win, g as never, BAR(), clarityApi());
    expect([g.children.length, q.tasks.length]).toEqual([0, 1]);
    q.paint();
    expect(h.children[0]?.getAttribute("class")).toBe("consent consent--sheet");
    expect(texts(h)).toEqual(texts(g));
    expect(texts(h)).toEqual(expect.arrayContaining([WORDS.title, WORDS.accept, WORDS.decline]));
  });

  it("accept: stores the decision, loads gtag once, sends the page view at once and the consent, starts Clarity", () => {
    const p = page({ href: "https://viafrei.de/de?x=1#y" });
    const h = host(p);
    const api = clarityApi();
    mountBar(p.win, h as never, BAR({ clarity: "abcdefgh12" }), api);
    p.paint();
    expect(h.children[0]?.getAttribute("class")).toBe("consent");
    click(button(h, "granted"));
    expect(h.children).toEqual([]);
    expect(p.store.get(CONSENT_KEY)).toBe("granted|2026-12-02");
    const s = p.doc.head.children[0]!;
    expect([s.tagName, s.async, s.src]).toEqual(["script", true, `${GTAG_ORIGIN}/gtag/js?id=G-TEST1`]);
    const l = layer(p);
    expect(l[1]).toEqual(["consent", "update", { analytics_storage: "granted" }]);
    expect(l[2]?.[0]).toBe("js");
    expect(l[3]).toEqual(["config", "G-TEST1", { send_page_view: false, page_location: "https://viafrei.de/de", page_referrer: "https://example.org/x" }]);
    expect(events(p)).toEqual(["page_view", "consent_accept"]);
    expect(api.calls).toEqual(["init:abcdefgh12", 'consentV2:{"ad_Storage":"denied","analytics_Storage":"granted"}']);
  });

  it("a remembered consent loads at once and asks nothing; the automatic reload sends no page view", () => {
    const p = page({ stored: "granted|2026-12-01", href: "https://viafrei.de/de?r=auto", lang: "xx" });
    const h = host(p);
    mountBar(p.win, h as never, BAR(), clarityApi());
    expect(h.children).toEqual([]);
    expect(p.doc.head.children).toHaveLength(1);
    expect(events(p)).toEqual([]);
  });

  it("a remembered refusal: no dialog, nothing loaded, nothing sent", () => {
    const p = page({ stored: "denied|2026-12-01" });
    const h = host(p);
    mountBar(p.win, h as never, BAR(), clarityApi());
    expect(h.children).toEqual([]);
    expect(layer(p)).toHaveLength(1);
  });

  it("decline on a first visit: stored, the cookies an earlier consent left expire, no Clarity call", () => {
    const p = page();
    const h = host(p);
    const api = clarityApi();
    mountBar(p.win, h as never, BAR({ clarity: "abcdefgh12" }), api);
    p.paint();
    click(button(h, "denied"));
    expect(p.store.get(CONSENT_KEY)).toBe("denied|2026-12-02");
    expect(layer(p)).toHaveLength(1);
    expect(api.calls).toEqual([]);
    expect(p.cookies.some((c) => c.startsWith("_ga="))).toBe(true);
    expect(p.cookies.some((c) => c.startsWith("_clck="))).toBe(true);
    expect(p.cookies.some((c) => c.startsWith("other="))).toBe(false);
  });
});

describe("mountBar: the footer's settings link (R3, R4)", () => {
  it("opens the dialog with the state; a decline withdraws the consent here and now; accepting again only signals", () => {
    const p = page({ stored: "granted|2026-12-01" });
    const h = host(p);
    const api = clarityApi();
    mountBar(p.win, h as never, BAR({ clarity: "abcdefgh12" }), api);
    p.win.clarity = () => undefined; // what Clarity.init defines on the page
    const link = new El("a");
    link.setAttribute("data-vf-consent-settings", "");
    const inner = new El("span");
    link.append(inner);
    let prevented = false;
    p.doc.dispatch({ type: "click", target: inner, preventDefault: () => (prevented = true) });
    expect(prevented).toBe(true);
    expect(h.children[0]?.getAttribute("class")).toBe("consent");
    expect(h.find((e) => e.getAttribute("id") === "vf-consent-current")?.textContent).toBe("Zugestimmt am 1. Dezember 2026.");
    // opening again replaces the dialog on screen
    p.doc.dispatch({ type: "click", target: link, preventDefault: () => undefined });
    expect(h.children).toHaveLength(1);
    click(button(h, "denied"));
    expect(p.win.vfAnalytics).toBe(false);
    expect(layer(p).at(-1)).toEqual(["consent", "update", { analytics_storage: "denied" }]);
    expect(api.calls.at(-1)).toBe("consent:false");
    // agreed again on the same page: the signal only, no second tag
    p.doc.dispatch({ type: "click", target: link, preventDefault: () => undefined });
    click(button(h, "granted"));
    expect(p.doc.head.children).toHaveLength(1);
    expect(layer(p).at(-2)).toEqual(["consent", "update", { analytics_storage: "granted" }]);
    expect(api.calls.at(-1)).toBe('consentV2:{"ad_Storage":"denied","analytics_Storage":"granted"}');
    expect(events(p)).toEqual(["page_view", "consent_accept"]);
  });

  it("agreeing again without Clarity, or before Clarity ran, sends no Clarity signal; a click elsewhere opens nothing", () => {
    for (const clarity of [undefined, "abcdefgh12"]) {
      const p = page({ stored: "granted|2026-12-01" });
      const h = host(p);
      const api = clarityApi();
      mountBar(p.win, h as never, BAR(clarity === undefined ? {} : { clarity }), api);
      const before = api.calls.length;
      p.doc.dispatch({ type: "click", target: "not an element" });
      p.doc.dispatch({ type: "click", target: new El("p") });
      expect(h.children).toEqual([]);
      const link = new El("a");
      link.setAttribute("data-vf-consent-settings", "");
      p.doc.dispatch({ type: "click", target: link, preventDefault: () => undefined });
      click(button(h, "denied"));
      p.doc.dispatch({ type: "click", target: link, preventDefault: () => undefined });
      click(button(h, "granted"));
      expect(api.calls.slice(before)).toEqual([]);
    }
  });
});

describe("mountBar: accepting what stands", () => {
  it("a second accept on a page that already measures loads nothing and counts the consent once more", () => {
    const p = page({ stored: "granted|2026-12-01" });
    const h = host(p);
    mountBar(p.win, h as never, BAR(), clarityApi());
    const before = layer(p).length;
    const link = new El("a");
    link.setAttribute("data-vf-consent-settings", "");
    p.doc.dispatch({ type: "click", target: link, preventDefault: () => undefined });
    click(button(h, "granted"));
    expect(p.doc.head.children).toHaveLength(1);
    expect(layer(p).slice(before).map((x) => x[1])).toEqual(["consent_accept"]);
  });
});

describe("mountBar: the one listener after consent", () => {
  it("counts the site's own links and the closed-list events, never before consent, and the location once", () => {
    const p = page({ stored: "granted|2026-12-01" });
    host(p);
    p.doc.documentElement.setAttribute("data-vf-location", "browser");
    mountBar(p.win, host(p) as never, BAR(), clarityApi());
    const a = new El("a");
    a.setAttribute("href", "mailto:x@example.org");
    a.setAttribute("data-vf-cta", "contact");
    const span = new El("span");
    a.append(span);
    p.doc.dispatch({ type: "click", target: span });
    p.doc.dispatch({ type: "click", target: "text" });
    p.doc.dispatch({ type: ENDPOINT_COPY_EVENT, detail: null });
    p.doc.dispatch({ type: ENDPOINT_COPY_EVENT, detail: { surface: "nowhere" } });
    p.doc.dispatch({ type: CODE_COPY_EVENT, detail: null });
    p.doc.dispatch({ type: "vf:card-more", detail: null });
    p.doc.dispatch({ type: "vf:card-refresh", detail: null });
    p.doc.dispatch({ type: "vf:location", detail: { source: "ip" } });
    expect(events(p)).toEqual(["page_view", "location_source", "cta_business_click"]);
  });

  it("the location from the event when the root is not marked: once, a known source only, never on the automatic reload", () => {
    const p = page({ stored: "granted|2026-12-01" });
    mountBar(p.win, host(p) as never, BAR(), clarityApi());
    p.doc.dispatch({ type: "vf:location", detail: null });
    expect(events(p)).toEqual(["page_view"]);
    const q = page({ stored: "granted|2026-12-01" });
    mountBar(q.win, host(q) as never, BAR(), clarityApi());
    q.doc.dispatch({ type: "vf:location", detail: { source: "manual" } });
    q.doc.dispatch({ type: "vf:location", detail: { source: "ip" } });
    expect(events(q)).toEqual(["page_view", "location_source"]);
    const r = page({ stored: "granted|2026-12-01", href: "https://viafrei.de/de?r=auto" });
    r.doc.documentElement.setAttribute("data-vf-location", "browser");
    mountBar(r.win, host(r) as never, BAR(), clarityApi());
    expect(events(r)).toEqual([]);
  });

  it("a late place page's one reload by script is no second page view: its mark is read once; the reader's own reload after it is a view", () => {
    const kept: Record<string, string> = { [LATE_RELOAD_MARK]: "/de/place/koeln" };
    const session = { getItem: (k: string) => kept[k] ?? null, removeItem: (k: string) => void delete kept[k] };
    const p = page({ stored: "granted|2026-12-01", href: "https://viafrei.de/de/place/koeln" });
    Object.assign(p.win as object, { sessionStorage: session });
    mountBar(p.win, host(p) as never, BAR(), clarityApi());
    expect(events(p)).toEqual([]);
    expect(kept).toEqual({});
    const again = page({ stored: "granted|2026-12-01", href: "https://viafrei.de/de/place/koeln" });
    Object.assign(again.win as object, { sessionStorage: session });
    mountBar(again.win, host(again) as never, BAR(), clarityApi());
    expect(events(again)).toEqual(["page_view"]);
    // no consent yet: the mark is read and removed at mount all the same, and agreeing on the reloaded page sends the
    // view (the page before the reload sent none)
    const fresh: Record<string, string> = { [LATE_RELOAD_MARK]: "/de/place/koeln" };
    const q = page({ href: "https://viafrei.de/de/place/koeln" });
    Object.assign(q.win as object, { sessionStorage: { getItem: (k: string) => fresh[k] ?? null, removeItem: (k: string) => void delete fresh[k] } });
    const hq = host(q);
    mountBar(q.win, hq as never, BAR(), clarityApi());
    q.paint();
    expect(fresh).toEqual({});
    expect(events(q)).toEqual([]);
    click(button(hq, "granted"));
    expect(events(q)).toEqual(["page_view", "consent_accept"]);
    // the mark of another address is not this page's reload
    const other = page({ stored: "granted|2026-12-01", href: "https://viafrei.de/de/place/bonn" });
    Object.assign(other.win as object, { sessionStorage: { getItem: () => "/de/place/koeln", removeItem: () => undefined } });
    mountBar(other.win, host(other) as never, BAR(), clarityApi());
    expect(events(other)).toEqual(["page_view"]);
  });

  it("before consent nothing is sent", () => {
    const p = page();
    mountBar(p.win, host(p) as never, BAR(), clarityApi());
    const a = new El("a");
    a.setAttribute("href", "/de/autobahn");
    p.doc.dispatch({ type: "click", target: a });
    expect(events(p)).toEqual([]);
  });
});

describe("mountSettings: an unmeasured page's dialog loads nothing", () => {
  it("never opens by itself; the settings address opens it with the state, never as a sheet", () => {
    const p = page();
    const h = host(p);
    mountSettings(p.win, h as never, WORDS);
    expect(h.children).toEqual([]);
    const q = page({ hash: "#datenschutz-einstellungen" });
    const hq = host(q);
    mountSettings(q.win, hq as never, WORDS);
    expect(hq.children[0]?.getAttribute("class")).toBe("consent");
    expect(hq.find((e) => e.getAttribute("id") === "vf-consent-current")?.textContent).toBe("Noch nichts entschieden.");
    click(button(hq, "granted"));
    expect(q.store.get(CONSENT_KEY)).toBe("granted|2026-12-02");
    expect(q.doc.head.children).toEqual([]);
    expect(q.win.dataLayer).toBeUndefined();
    expect(q.cookies).toEqual([]);
  });

  it("the footer link opens it; decline stores the refusal and expires GA's and Clarity's cookies", () => {
    const p = page({ storageThrows: true });
    const h = host(p);
    mountSettings(p.win, h as never, WORDS);
    const link = new El("a");
    link.setAttribute("data-vf-consent-settings", "");
    p.doc.dispatch({ type: "click", target: link, preventDefault: () => undefined });
    click(button(h, "denied"));
    expect(h.children).toEqual([]);
    expect(p.cookies.some((c) => c.startsWith("_ga_X="))).toBe(true);
    expect(p.cookies.some((c) => c.startsWith("_clck="))).toBe(true);
    expect(p.win.dataLayer).toBeUndefined();
  });
});

describe("mountConsent: the host's configuration decides", () => {
  const withHost = (config: string | null): Page => {
    const p = page({ hash: "#datenschutz-einstellungen" });
    const h = host(p);
    if (config !== null) h.setAttribute("data-config", config);
    return p;
  };
  it("no host or no configuration: nothing", () => {
    const p = page();
    mountConsent(p.win, clarityApi());
    expect(p.win.dataLayer).toBeUndefined();
    const q = withHost(null);
    mountConsent(q.win, clarityApi());
    expect(q.doc.find((e) => e.tagName === CONSENT_HOST)?.children).toEqual([]);
  });
  it("the bar, and the settings dialog", () => {
    const p = withHost(JSON.stringify(BAR()));
    const api = clarityApi();
    const spy = vi.fn();
    mountConsent(p.win, { ...api, init: spy });
    expect(layer(p)[0]?.[1]).toBe("default");
    const q = withHost(JSON.stringify({ mode: "settings", ...WORDS }));
    mountConsent(q.win, clarityApi());
    expect(q.win.dataLayer).toBeUndefined();
    expect(q.doc.find((e) => e.getAttribute("class") === "consent")).toBeDefined();
    expect(spy).not.toHaveBeenCalled();
  });
});
