/**
 * Owner 2026-12-22: the acceptance of the terms' section 2 (lorry-park occupancy, Toll Collect SID) is remembered in the
 * visitor's browser, and a browser that holds it is never asked again.
 *
 *  - the storage alone (`SID_STORE_JS`, run in a VM): accepted, another shape, storage that throws, withdrawn;
 *  - the shipped script RUN (the minified string in a VM over a minimal page, as `place-cards-later-script.test.ts`
 *    does): a first view asks and stores nothing; the click sends the gate's token, stores it with the time and takes
 *    the question out; a later view with the entry asks NOTHING of the person and sends the stored token by itself, on
 *    a point's gate and a road's alike; another version, a broken entry or a refusing storage asks as before; "forget"
 *    clears the entry and puts the question back; a prerendered page waits; a failed read of a remembered acceptance
 *    leaves the button without the question;
 *  - the gate's markup in every language, and the privacy notice's paragraph naming the entry.
 * The server's side (403 without the token, never cached) is unchanged: `test/sid.test.ts`.
 */
import { readFileSync } from "node:fs";
import { Script, createContext } from "node:vm";
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { SID_ACCEPT, SID_JS, SID_ROUTE, SID_STORE_JS, SID_STORE_KEY, sidFiguresHtml, sidGateHtml, sidNoteHtml, sidPurposeHtml, sidRoadGateHtml, sidScript } from "../src/lib/sid.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { TERMS } from "../src/legal/terms.js";
import { PRIVACY } from "./privacy-notice.js";

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
type Mem = Store & { readonly map: Map<string, string> };

function memory(initial: Readonly<Record<string, string>> = {}): Mem {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}
const refusing: Store = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};
const entry = (accept: unknown): string => JSON.stringify({ accept, at: "2026-12-22T00:00:00.000Z" });

type Api = { kept(): string | null; keep(a: string): boolean; drop(): void };
/** The storage functions, run over `localStorage` (or a window that has none, or whose getter throws). */
function store(window: object): Api {
  const ctx = createContext({ window, JSON, Date });
  return new Script(`(function () {\n${SID_STORE_JS}\nreturn { kept: kept, keep: keep, drop: drop };\n})()`).runInContext(ctx) as Api;
}

describe("the storage: one entry, the accepted version and the time", () => {
  it("accepted: the entry is { accept, at } under the one key, and reads back as the token", () => {
    const m = memory();
    const s = store({ localStorage: m });
    expect(s.kept()).toBeNull();
    expect(s.keep(SID_ACCEPT)).toBe(true);
    expect([...m.map.keys()]).toEqual([SID_STORE_KEY]);
    const v = JSON.parse(m.map.get(SID_STORE_KEY)!) as Record<string, unknown>;
    expect(Object.keys(v).sort()).toEqual(["accept", "at"]);
    expect(v["accept"]).toBe(SID_ACCEPT);
    expect(new Date(String(v["at"])).toISOString()).toBe(v["at"]);
    expect(s.kept()).toBe(SID_ACCEPT);
    expect(SID_STORE_KEY).toBe("viafrei.sid.terms");
  });

  it("another version is read as what it is (the gate compares it with its own); a broken entry is no acceptance", () => {
    expect(store({ localStorage: memory({ [SID_STORE_KEY]: entry("sid-terms-0") }) }).kept()).toBe("sid-terms-0");
    for (const raw of ["", "1", "true", "null", "[]", "{}", "sid-terms-1", '"sid-terms-1"', entry(1), entry(""), entry(null), entry(true), "{"]) {
      expect(store({ localStorage: memory({ [SID_STORE_KEY]: raw }) }).kept(), raw).toBeNull();
    }
  });

  it("storage that throws, is missing or whose getter throws: nothing kept, nothing thrown", () => {
    const throwing = Object.defineProperty({}, "localStorage", {
      get: () => {
        throw new Error("SecurityError");
      },
    });
    for (const w of [{ localStorage: refusing }, {}, throwing]) {
      const s = store(w);
      expect(s.kept()).toBeNull();
      expect(s.keep(SID_ACCEPT)).toBe(false);
      expect(() => s.drop()).not.toThrow();
    }
  });

  it("a storage that takes the write and loses it is not an acceptance kept", () => {
    const lossy: Store = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
    expect(store({ localStorage: lossy }).keep(SID_ACCEPT)).toBe(false);
  });

  it("withdrawn: the entry is gone", () => {
    const m = memory({ [SID_STORE_KEY]: entry(SID_ACCEPT), "viafrei.topics": "roads" });
    const s = store({ localStorage: m });
    s.drop();
    expect(s.kept()).toBeNull();
    expect([...m.map.keys()]).toEqual(["viafrei.topics"]);
  });
});

/** `status` 0: no answer at all (the deadline passed and the request was given up, or the network failed). */
type Reply = { readonly status: number; readonly body?: string };
/** The quiet line of a read that failed after the acceptance (api #111 K2, web #54 criterion 4), as the gate carries it. */
const UNREAD = BLOCKS_COPY.de.sid.unread;
type Listener = (e: Record<string, unknown>) => void;

/** One gate of the minimal page: what the script reads and writes of it. */
function gate(where: { at: string } | { road: string }, accept = SID_ACCEPT) {
  const attrs = new Map<string, string>([["data-sid-ids", "sid:4711"], ["data-sid-lang", "de"], ["data-sid-accept", accept], ...Object.entries(where).map(([k, v]) => [`data-sid-${k}`, v] as [string, string])]);
  const state = { question: true, figures: null as string | null, text: "" };
  const btn = { hidden: true, disabled: false, closest: (sel: string): unknown => (sel === ".sid-gate__btn" ? btn : sel === ".sid-gate" ? el : null) };
  const kept = { hidden: true };
  const forget = { closest: (sel: string): unknown => (sel === ".sid-gate__forget" ? forget : null) };
  const p = { appendChild: () => void (state.question = true) };
  const q = { parentNode: { removeChild: () => void (state.question = false) } };
  const out = {
    getAttribute: (k: string) => (k === "data-sid-loading" ? "Belegung wird geladen …" : k === "data-sid-unread" ? UNREAD : null),
    get textContent() {
      return state.text;
    },
    set textContent(v: string) {
      state.text = v;
      state.figures = null;
    },
    appendChild: (f: { html: string }) => void (state.figures = f.html),
  };
  const el: Record<string, unknown> = {
    getAttribute: (k: string) => attrs.get(k) ?? null,
    setAttribute: (k: string, v: string) => void attrs.set(k, v),
    removeAttribute: (k: string) => void attrs.delete(k),
    hasAttribute: (k: string) => attrs.has(k),
    querySelector: (sel: string) => (sel === ".sid-gate__btn" ? btn : sel === ".sid-gate__out" ? out : sel === ".sid-gate__accept" ? p : sel === ".sid-gate__q" ? (state.question ? q : null) : sel === ".sid-gate__kept" ? kept : null),
  };
  return { el, btn, kept, forget, state, attrs };
}
type Gate = ReturnType<typeof gate>;

const FIGURES = '<div class="sid-figures"><ul><li>17 frei</li></ul><p class="pcard__note sid-notice">x</p></div>';
const BARE = '<div class="sid-figures"><ul><li>17 frei</li></ul></div>';

function page(o: { readonly gates: readonly Gate[]; readonly storage?: Store | null; readonly replies?: Reply[]; readonly prerendering?: boolean }) {
  const posted: Record<string, unknown>[] = [];
  const urls: string[] = [];
  const replies = o.replies ?? [];
  const on = new Map<string, Listener[]>();
  const listen = (t: string, f: Listener) => void on.set(t, [...(on.get(t) ?? []), f]);
  const document = {
    prerendering: o.prerendering === true,
    querySelectorAll: (sel: string) => (sel === ".sid-gate" ? o.gates.map((g) => g.el) : []),
    createElement: () => {
      const t = { html: "", content: { firstElementChild: null as unknown } };
      return {
        set innerHTML(v: string) {
          t.html = v;
          const cls = /^<div class="([^"]*)"/u.exec(v);
          const has = (sel: string): object | null => (v.includes(sel === "li" ? "<li>" : sel === ".sid-notice" ? 'sid-notice"' : "\u0000") ? {} : null);
          t.content.firstElementChild = cls === null ? null : { className: cls[1], html: v, querySelector: has };
        },
        content: t.content,
      };
    },
    addEventListener: listen,
  };
  const window = { addEventListener: listen, ...(o.storage === null ? {} : { localStorage: o.storage ?? memory() }) };
  const fetch = (u: string, init: { body: string }) => {
    urls.push(u);
    posted.push(JSON.parse(init.body) as Record<string, unknown>);
    const r = replies.shift() ?? { status: 200, body: FIGURES };
    if (r.status === 0) return Promise.reject(new Error("aborted"));
    return Promise.resolve({ status: r.status, text: () => Promise.resolve(r.body ?? "") });
  };
  const ctx = createContext({ document, window, fetch, JSON, Date, Error, String, Array, setTimeout: () => 0, clearTimeout: () => undefined });
  new Script(sidScript()).runInContext(ctx);
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const fire = (type: string, e: Record<string, unknown> = {}) => (on.get(type) ?? []).forEach((f) => f({ type, ...e }));
  return { posted, urls, document, settle, fire, click: (target: unknown) => fire("click", { target }) };
}

describe("the click script, run", () => {
  it("a first view asks: the button shown, the question standing, nothing fetched, nothing stored", async () => {
    const m = memory();
    const g = gate({ road: "A7" });
    const p = page({ gates: [g], storage: m });
    await p.settle();
    expect(g.btn.hidden).toBe(false);
    expect(g.state.question).toBe(true);
    expect(g.kept.hidden).toBe(true);
    expect(p.posted).toEqual([]);
    expect(m.map.size).toBe(0);
  });

  it("the click sends the gate's token, shows the figures, stores the acceptance and takes the question out; the page's other gate follows without a click", async () => {
    const m = memory();
    const a = gate({ road: "A7" });
    const b = gate({ at: "50.940000,6.957500" });
    const p = page({ gates: [a, b], storage: m });
    p.click(a.btn);
    await p.settle();
    expect(p.urls).toEqual([SID_ROUTE, SID_ROUTE]);
    expect(p.posted[0]).toEqual({ at: null, road: "A7", ids: "sid:4711", lang: "de", accept: SID_ACCEPT });
    expect(p.posted[1]).toEqual({ at: "50.940000,6.957500", road: null, ids: "sid:4711", lang: "de", accept: SID_ACCEPT });
    expect((JSON.parse(m.map.get(SID_STORE_KEY)!) as Record<string, unknown>)["accept"]).toBe(SID_ACCEPT);
    for (const g of [a, b]) {
      expect(g.state.figures).toBe(FIGURES);
      expect(g.state.question).toBe(false);
      expect(g.btn.hidden).toBe(true);
      expect(g.kept.hidden).toBe(false);
    }
  });

  it("a later view with the entry: no question, no button, the stored token sent by the script itself, on a road's gate and a point's", async () => {
    for (const where of [{ road: "A7" }, { at: "50.940000,6.957500" }]) {
      const m = memory({ [SID_STORE_KEY]: entry(SID_ACCEPT) });
      const before = m.map.get(SID_STORE_KEY);
      const g = gate(where);
      const p = page({ gates: [g], storage: m });
      // before the answer: already no question and no button
      expect(g.state.question).toBe(false);
      expect(g.btn.hidden).toBe(true);
      await p.settle();
      expect(p.posted).toHaveLength(1);
      expect(p.posted[0]!["accept"]).toBe(SID_ACCEPT);
      expect(g.state.figures).toBe(FIGURES);
      expect(g.btn.hidden).toBe(true);
      expect(g.kept.hidden).toBe(false);
      // a view writes nothing: the entry is the click's, with the click's time
      expect(m.map.get(SID_STORE_KEY)).toBe(before);
      // the events of cards swapped in later ask the same gate no second time
      p.fire("vf:loaded");
      p.fire("vf:swapped");
      await p.settle();
      expect(p.posted).toHaveLength(1);
    }
  });

  it("a card swapped in later is loaded on its event, with no action", async () => {
    const gates: Gate[] = [];
    const p = page({ gates, storage: memory({ [SID_STORE_KEY]: entry(SID_ACCEPT) }) });
    await p.settle();
    expect(p.posted).toEqual([]);
    const g = gate({ at: "50.940000,6.957500" });
    gates.push(g);
    p.fire("vf:swapped");
    await p.settle();
    expect(p.posted).toHaveLength(1);
    expect(g.state.figures).toBe(FIGURES);
    expect(g.state.question).toBe(false);
  });

  it("another version, a broken entry, a refusing or missing storage: the page asks as before and fetches nothing", async () => {
    const cases: (Store | null)[] = [memory({ [SID_STORE_KEY]: entry("sid-terms-0") }), memory({ [SID_STORE_KEY]: "sid-terms-1" }), memory({ [SID_STORE_KEY]: entry(true) }), refusing, null];
    for (const storage of cases) {
      const g = gate({ road: "A7" });
      const p = page({ gates: [g], storage });
      await p.settle();
      expect(p.posted).toEqual([]);
      expect(g.btn.hidden).toBe(false);
      expect(g.state.question).toBe(true);
      expect(g.state.figures).toBeNull();
    }
  });

  it("a gate of a later version is not opened by the stored older one, and never sends it", async () => {
    const m = memory({ [SID_STORE_KEY]: entry(SID_ACCEPT) });
    const g = gate({ road: "A7" }, "sid-terms-2");
    const p = page({ gates: [g], storage: m });
    await p.settle();
    expect(p.posted).toEqual([]);
    expect(g.state.question).toBe(true);
    p.click(g.btn);
    await p.settle();
    expect(p.posted.map((b) => b["accept"])).toEqual(["sid-terms-2"]);
    expect((JSON.parse(m.map.get(SID_STORE_KEY)!) as Record<string, unknown>)["accept"]).toBe("sid-terms-2");
  });

  it("storage that refuses: the click works as before (the figures, the question standing), nothing remembered, no way back offered", async () => {
    for (const storage of [refusing, null]) {
      const g = gate({ road: "A7" });
      const p = page({ gates: [g], storage });
      p.click(g.btn);
      await p.settle();
      expect(p.posted.map((b) => b["accept"])).toEqual([SID_ACCEPT]);
      expect(g.state.figures).toBe(FIGURES);
      expect(g.btn.hidden).toBe(true);
      expect(g.state.question).toBe(true);
      expect(g.kept.hidden).toBe(true);
    }
  });

  it("forget: the entry cleared, every gate back to the question, no figure left; the next view asks", async () => {
    const m = memory({ [SID_STORE_KEY]: entry(SID_ACCEPT), "viafrei.topics": "roads" });
    const a = gate({ road: "A7" });
    const b = gate({ at: "50.940000,6.957500" });
    const p = page({ gates: [a, b], storage: m });
    await p.settle();
    expect(p.posted).toHaveLength(2);
    p.click(a.forget);
    await p.settle();
    expect([...m.map.keys()]).toEqual(["viafrei.topics"]);
    for (const g of [a, b]) {
      expect(g.state.figures).toBeNull();
      expect(g.state.text).toBe("");
      expect(g.state.question).toBe(true);
      expect(g.btn.hidden).toBe(false);
      expect(g.btn.disabled).toBe(false);
      expect(g.kept.hidden).toBe(true);
    }
    expect(p.posted).toHaveLength(2);
    const again = gate({ road: "A7" });
    const next = page({ gates: [again], storage: m });
    await next.settle();
    expect(next.posted).toEqual([]);
    expect(again.state.question).toBe(true);
  });

  it("another tab forgot or accepted: this one follows on the storage event", async () => {
    const m = memory({ [SID_STORE_KEY]: entry(SID_ACCEPT) });
    const g = gate({ road: "A7" });
    const p = page({ gates: [g], storage: m });
    await p.settle();
    expect(g.state.figures).toBe(FIGURES);
    p.fire("storage", { key: "viafrei.topics" });
    expect(g.state.figures).toBe(FIGURES);
    m.map.delete(SID_STORE_KEY);
    p.fire("storage", { key: SID_STORE_KEY });
    await p.settle();
    expect(g.state.figures).toBeNull();
    expect(g.state.question).toBe(true);
    expect(g.btn.hidden).toBe(false);
    m.map.set(SID_STORE_KEY, entry(SID_ACCEPT));
    p.fire("storage", { key: SID_STORE_KEY });
    await p.settle();
    expect(g.state.figures).toBe(FIGURES);
    expect(g.state.question).toBe(false);
  });

  it("a prerendered page asks nothing until a person opens it", async () => {
    const g = gate({ road: "A7" });
    const p = page({ gates: [g], storage: memory({ [SID_STORE_KEY]: entry(SID_ACCEPT) }), prerendering: true });
    await p.settle();
    expect(p.posted).toEqual([]);
    p.document.prerendering = false;
    p.fire("prerenderingchange");
    await p.settle();
    expect(p.posted).toHaveLength(1);
    expect(g.state.figures).toBe(FIGURES);
  });

  it("a remembered acceptance whose read fails: one quiet line (none for a refusal), the button to try again without the question; the click sends the stored token", async () => {
    for (const reply of [{ status: 502 }, { status: 403 }, { status: 200, body: "<p>x</p>" }]) {
      const g = gate({ road: "A7" });
      const p = page({ gates: [g], storage: memory({ [SID_STORE_KEY]: entry(SID_ACCEPT) }), replies: [reply] });
      await p.settle();
      expect(g.state.figures).toBeNull();
      expect(g.state.text).toBe(reply.status === 403 ? "" : UNREAD);
      expect(g.btn.hidden).toBe(false);
      expect(g.btn.disabled).toBe(false);
      expect(g.state.question).toBe(false);
      // the terms' link and "forget" stand under the button: the acceptance can be withdrawn while the read fails
      expect(g.kept.hidden).toBe(false);
      // no loop: the events do not ask again by themselves
      p.fire("vf:loaded");
      await p.settle();
      expect(p.posted).toHaveLength(1);
      p.click(g.btn);
      await p.settle();
      expect(p.posted.map((b) => b["accept"])).toEqual([SID_ACCEPT, SID_ACCEPT]);
      expect(g.state.figures).toBe(FIGURES);
      expect(g.kept.hidden).toBe(false);
    }
  });

  it("a remembered acceptance whose read fails can be withdrawn there: forget clears the entry and the question is back", async () => {
    const m = memory({ [SID_STORE_KEY]: entry(SID_ACCEPT) });
    const g = gate({ at: "50.940000,6.957500" });
    const p = page({ gates: [g], storage: m, replies: [{ status: 502 }] });
    await p.settle();
    expect(g.kept.hidden).toBe(false);
    p.click(g.forget);
    await p.settle();
    expect(m.map.size).toBe(0);
    expect(g.state.question).toBe(true);
    expect(g.btn.hidden).toBe(false);
    expect(g.kept.hidden).toBe(true);
    expect(p.posted).toHaveLength(1);
  });

  it("a failed read after a first click (nothing remembered yet) offers no forget: the question stands", async () => {
    const g = gate({ road: "A7" });
    const p = page({ gates: [g], storage: memory(), replies: [{ status: 502 }] });
    p.click(g.btn);
    await p.settle();
    expect(g.state.question).toBe(true);
    expect(g.kept.hidden).toBe(true);
    expect(g.btn.disabled).toBe(false);
  });

  // api #111 K2 and web #54 criterion 4 together: the card says in one quiet line that the occupancy cannot be read, no banner
  it("failed, timed out, refused, closed: the line stands only after a read that failed or got no answer", async () => {
    for (const [what, reply, line] of [["failed", { status: 502 }, UNREAD], ["timed out", { status: 0 }, UNREAD], ["refused", { status: 403 }, ""]] as const) {
      for (const kept of [false, true]) {
        const g = gate({ at: "50.940000,6.957500" });
        const p = page({ gates: [g], storage: memory(kept ? { [SID_STORE_KEY]: entry(SID_ACCEPT) } : {}), replies: [reply] });
        if (!kept) p.click(g.btn);
        await p.settle();
        expect(g.state.text, `${what} ${String(kept)}`).toBe(line);
        expect(g.state.figures).toBeNull();
        // everything else as it was: the button to try again, no busy mark
        expect([g.btn.hidden, g.btn.disabled, g.attrs.has("aria-busy")]).toEqual([false, false, false]);
        // the next read that answers takes the line away
        p.click(g.btn);
        await p.settle();
        expect([g.state.figures, g.state.text]).toEqual([FIGURES, ""]);
      }
    }
    // closed: a gate nobody clicked says nothing, and "forget" after a failed read takes the line away with the acceptance
    const idle = gate({ road: "A7" });
    await page({ gates: [idle], storage: memory() }).settle();
    expect(idle.state.text).toBe("");
    const g = gate({ road: "A7" });
    const p = page({ gates: [g], storage: memory({ [SID_STORE_KEY]: entry(SID_ACCEPT) }), replies: [{ status: 502 }] });
    await p.settle();
    expect(g.state.text).toBe(UNREAD);
    p.click(g.forget);
    await p.settle();
    expect([g.state.text, g.state.question]).toEqual(["", true]);
  });

  it("the script's only storage is the one localStorage key; no cookie, no other store, no beacon; only /fragment/sid is asked", () => {
    expect(SID_JS).toContain(SID_STORE_JS);
    expect(SID_JS.replaceAll(SID_STORE_JS, "")).not.toMatch(/localStorage|sessionStorage/u);
    expect(SID_JS).not.toMatch(/sessionStorage|indexedDB|document\.cookie|\.cookie\b|sendBeacon/u);
    expect(sidScript()).toContain(`"${SID_STORE_KEY}"`);
    expect(SID_JS.match(/fetch\(/gu)).toHaveLength(1);
  });
});

describe("the gate's markup: the question apart, the way back hidden until the script shows it", () => {
  it.each([...LIVE_LANGS])("%s: the question says the browser remembers it; one hidden forget button in the catalogue's words; no figure", (lang) => {
    const c = BLOCKS_COPY[lang].sid;
    expect(c.remember.trim()).not.toBe("");
    expect(c.forget.trim()).not.toBe("");
    for (const g of [sidGateHtml(lang, "50.940000,6.957500", ["sid:4711"]), sidRoadGateHtml(lang, "A7", ["sid:4711"])]) {
      const q = all(g, ".sid-gate__accept .sid-gate__q");
      expect(q).toHaveLength(1);
      expect(text(q[0]!)).toContain(c.remember);
      expect(first(q[0]!, `a[href="${lang === "de" ? "/terms#sid" : `/${lang}/terms#sid`}"]`)).not.toBeNull();
      // the button stands outside the question: taking the question out leaves it
      expect(all(g, ".sid-gate__q .sid-gate__btn")).toHaveLength(0);
      const termsHref = lang === "de" ? "/terms#sid" : `/${lang}/terms#sid`;
      // hidden until the script shows it, the terms' link beside the forget button
      expect(g).toMatch(/class="sid-gate__kept" hidden>/u);
      expect(text(first(g, `.sid-gate__kept a[href="${termsHref}"]`)!)).toBe(c.terms);
      expect(all(g, ".sid-gate__kept button.sid-gate__forget")).toHaveLength(1);
      expect(text(first(g, ".sid-gate__forget")!)).toBe(c.forget);
      expect(g.indexOf("sid-gate__kept")).toBeGreaterThan(g.indexOf("sid-gate__out"));
    }
  });

  it("every language has its own words (none left in German or English)", () => {
    const of = (k: "remember" | "forget") => LIVE_LANGS.map((l) => BLOCKS_COPY[l].sid[k]);
    expect(new Set(of("remember")).size).toBe(LIVE_LANGS.length);
    expect(new Set(of("forget")).size).toBe(LIVE_LANGS.length);
  });
});

describe("no figure without the licence notice (owner 2026-12-22)", () => {
  const row = { id: "sid:1", name: "Rastplatz Sidfeld", kind: "truck", occupancy: { state: "open", free: 17, total: 40 } };
  const CREDIT = '<p class="credit">Quelle</p>';

  it.each([...LIVE_LANGS])("%s: the figures' block carries the condition note, the accepted terms with their link and the terms' own purpose, above the figures", (lang) => {
    const html = sidFiguresHtml(lang, [row], CREDIT);
    expect(all(html, ".sid-figures li")).toHaveLength(1);
    // the two sentences are the one source each: the ruling's note and the notice, whole
    expect(html).toContain(sidNoteHtml(lang));
    expect(html).toContain(sidPurposeHtml(lang));
    const notice = all(html, ".sid-figures p.sid-notice");
    expect(notice).toHaveLength(1);
    const href = lang === "de" ? "/terms#sid" : `/${lang}/terms#sid`;
    expect(text(first(notice[0]!, `a[href="${href}"]`)!)).toBe(BLOCKS_COPY[lang].sid.terms);
    // the purpose is section 2 a) as the terms page publishes it, label and text, not a second wording
    const { label, text: purpose } = TERMS[lang].items[0]!;
    expect(label.trim()).not.toBe("");
    expect(purpose.trim()).not.toBe("");
    expect(text(first(notice[0]!, "strong")!)).toBe(label);
    expect(text(notice[0]!)).toContain(purpose);
    const [a, b] = BLOCKS_COPY[lang].sid.accepted.split("{terms}");
    expect(text(notice[0]!)).toContain(a!.trim());
    expect(text(notice[0]!)).toContain(b!.trim());
    // the terms' 4.3: that the data may be inaccurate, incomplete or out of date
    expect(text(notice[0]!)).toContain(`Toll Collect (SID): ${BLOCKS_COPY[lang].sources.caution.uncertain}.`);
    // inside the card's block, above the figures
    expect(html).toMatch(/^<div class="sid-figures"><p class="pcard__note sid-notice">/u);
    expect(html.indexOf("</ul>")).toBeLessThan(html.indexOf("sources__line"));
    expect(html.endsWith("</footer></div>")).toBe(true);
  });

  it("the German purpose is the terms' sentence on occupied space, free spaces and driving and rest times", () => {
    const t = text(first(sidFiguresHtml("de", [row], ""), "p.sid-notice")!);
    expect(t).toContain("Sie haben den Nutzungsbedingungen (Abschnitt 2, Lkw-Stellplätze) zugestimmt.");
    expect(t).toContain("nur als Hilfsmittel, um belegten Parkraum zu erkennen");
    expect(t).toContain("Lenk- und Ruhezeiten");
  });

  it("every language has its own accepted sentence, with the terms' slot", () => {
    const xs = LIVE_LANGS.map((l) => BLOCKS_COPY[l].sid.accepted);
    expect(new Set(xs).size).toBe(LIVE_LANGS.length);
    for (const x of xs) expect(x.split("{terms}")).toHaveLength(2);
  });

  it("no figure, no notice (nothing is shown); and one function alone writes the figures' block", () => {
    expect(sidFiguresHtml("de", [{ ...row, occupancy: null }], CREDIT)).toBe('<div class="sid-figures"></div>');
    const src = readFileSync(new URL("../src/lib/sid.ts", import.meta.url), "utf8");
    const writers = src.split("\n").filter((l) => l.includes('<div class="sid-figures">'));
    expect(writers).toHaveLength(2);
    expect(writers.filter((l) => l.includes("<ul")).every((l) => l.includes("${sidNoteHtml(lang)}") && l.includes("${sidPurposeHtml(lang)}"))).toBe(true);
    expect(writers.filter((l) => l.includes("<ul"))).toHaveLength(1);
  });

  it("the script shows no block that lists a figure without the notice", async () => {
    const g = gate({ road: "A7" });
    const p = page({ gates: [g], storage: memory(), replies: [{ status: 200, body: BARE }] });
    p.click(g.btn);
    await p.settle();
    expect(g.state.figures).toBeNull();
    expect(g.state.text).toBe(UNREAD);
    expect(g.btn.hidden).toBe(false);
  });
});

describe("the privacy notice names the entry", () => {
  const src = PRIVACY;
  const flat = src
    .slice(src.indexOf('<h3 id="lkw-zustimmung">'), src.indexOf('<h3 id="gemerkt">'))
    .replace(/<[^>]+>/gu, "")
    .replace(/\s+/gu, " ");

  it("the key, the two buttons by their German words, what is kept and how it goes", () => {
    const c = BLOCKS_COPY.de.sid;
    expect(flat).toContain(`Schlüssel ${SID_STORE_KEY}`);
    expect(flat).toContain(`„${c.button}“`);
    expect(flat).toContain(`„${c.forget}“`);
    expect(flat).toContain("die Kennung der Fassung, der Sie zugestimmt haben, und den Zeitpunkt");
    expect(flat).toContain("ist kein Cookie");
    expect(flat).toContain("§ 25 Abs. 2 Nr. 2 TDDDG");
  });
});
