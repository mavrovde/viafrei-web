/**
 * The motorway card retry script (`CARD_RETRY_JS`, owner 2026-12-16), run as the page ships it (the minified inline
 * text) and as its readable source, against a stub DOM whose fetch answers the fragment: it shows the loading sentence,
 * asks after each wait and no more, swaps a 200's card in and tells `vf:loaded`, stops at a 4xx, and leaves the error
 * sentence standing after the last failed ask.
 */
import { describe, expect, it } from "vitest";
import { CARD_RETRY_JS, CARD_RETRY_WAITS_MS, cardRetryScript, cardRetryWaitsOf } from "../src/lib/motorway-retry.js";

type P = { hidden: boolean; attrs: Record<string, string>; setAttribute(n: string, v: string): void; removeAttribute(n: string): void };
const para = (hidden: boolean): P => {
  const p: P = { hidden, attrs: {}, setAttribute: (n, v) => void (p.attrs[n] = v), removeAttribute: (n) => void delete p.attrs[n] };
  return p;
};

type Answer = { readonly status: number; readonly html?: string } | "network";

function world(answers: Answer[], waits = "1500,4000") {
  const err = para(false);
  const wait = para(true);
  const attrs: Record<string, string> = { "data-retry": "/fragment/motorway-card?lang=de&road=A44&card=parking", "data-retry-waits": waits };
  let replacedBy: { id: string } | null = null;
  const card = {
    id: "mwk-parking",
    getAttribute: (n: string) => attrs[n] ?? null,
    removeAttribute: (n: string) => void delete attrs[n],
    querySelectorAll: (sel: string) => (sel === ".motorway__error" ? [err, wait] : []),
    replaceWith: (s: { id: string }) => void (replacedBy = s),
  };
  const timers: { ms: number; fn: () => void }[] = [];
  const asked: { url: string; at: number }[] = [];
  const events: string[] = [];
  let clock = 0;
  const document = {
    querySelectorAll: (sel: string) => (sel === "section.mwk[data-retry]" && attrs["data-retry"] !== undefined ? [card] : []),
    createElement: (tag: string) => {
      if (tag !== "template") throw new Error(tag);
      const tpl = { content: { firstElementChild: null as { id: string } | null }, set innerHTML(h: string) {
        const m = /^<section\b[^>]* id="([^"]+)"/u.exec(h);
        tpl.content.firstElementChild = m === null ? null : { id: m[1]! };
      } };
      return tpl;
    },
    dispatchEvent: (e: { type: string }) => void events.push(e.type),
  };
  const fetch = (url: string, init: { credentials: string }) => {
    expect(init.credentials).toBe("same-origin");
    asked.push({ url, at: clock });
    const a = answers.shift() ?? { status: 503 };
    if (a === "network") return Promise.reject(new Error("offline"));
    return Promise.resolve({ status: a.status, text: () => Promise.resolve(a.html ?? "") });
  };
  const setTimeout = (fn: () => void, ms: number) => void timers.push({ ms, fn });
  class CustomEvent {
    constructor(readonly type: string) {}
  }
  // the very text the page carries, run against the stub
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped script is the point
  const run = (code: string) => new Function("document", "fetch", "setTimeout", "CustomEvent", code)(document, fetch, setTimeout, CustomEvent);
  /** Runs the next timer and lets its promises settle. */
  const tick = async (): Promise<boolean> => {
    const t = timers.shift();
    if (t === undefined) return false;
    clock += t.ms;
    t.fn();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    return true;
  };
  const drain = async (): Promise<void> => {
    for (let i = 0; i < 10 && (await tick()); i++);
  };
  return { err, wait, attrs, card, asked, events, run, tick, drain, timers, replaced: () => replacedBy };
}

const CARD = `<section class="pcard mwk" id="mwk-parking" aria-labelledby="mwk-parking-t"><h3>P</h3></section>`;
const scripts: readonly (readonly [string, string])[] = [
  ["shipped", cardRetryScript()],
  ["source", `(function () {\n${CARD_RETRY_JS}\n})();`],
];

describe.each(scripts)("the card retry script (%s)", (_name, code) => {
  it("shows the loading sentence at once, asks after the first wait and swaps the read card in", async () => {
    const w = world([{ status: 200, html: CARD }]);
    w.run(code);
    expect(w.attrs["data-retry"]).toBeUndefined();
    expect(w.err.hidden).toBe(true);
    expect(w.wait.hidden).toBe(false);
    expect(w.wait.attrs["role"]).toBe("status");
    expect(w.asked).toEqual([]);
    expect(w.timers.map((t) => t.ms)).toEqual([1500]);
    await w.drain();
    expect(w.asked).toEqual([{ url: "/fragment/motorway-card?lang=de&road=A44&card=parking", at: 1500 }]);
    expect(w.replaced()).toEqual({ id: "mwk-parking" });
    expect(w.events).toEqual(["vf:loaded"]);
    expect(w.timers).toEqual([]);
  });

  it("a 5xx or a network failure asks again after the next wait; after the last, the error stands again and nothing more is asked", async () => {
    const w = world([{ status: 502 }, "network", { status: 200, html: CARD }]);
    w.run(code);
    await w.drain();
    expect(w.asked.map((a) => a.at)).toEqual([1500, 5500]);
    expect(w.replaced()).toBeNull();
    expect(w.events).toEqual([]);
    expect(w.err.hidden).toBe(false);
    expect(w.err.attrs["role"]).toBe("status");
    expect(w.wait.hidden).toBe(true);
    expect(w.wait.attrs["role"]).toBeUndefined();
  });

  it("the second ask can read it", async () => {
    const w = world([{ status: 503 }, { status: 200, html: CARD }]);
    w.run(code);
    await w.drain();
    expect(w.asked).toHaveLength(2);
    expect(w.replaced()).toEqual({ id: "mwk-parking" });
  });

  it("a 4xx ends the asks at once — the overload gate's 429 for a client past its share among them (owner 2026-12-17)", async () => {
    for (const status of [400, 404, 429]) {
      const w = world([{ status }, { status: 200, html: CARD }]);
      w.run(code);
      await w.drain();
      expect(w.asked, String(status)).toHaveLength(1);
      expect(w.err.hidden).toBe(false);
      expect(w.replaced()).toBeNull();
    }
  });

  it("an answer that is not this card is never swapped in", async () => {
    const w = world([{ status: 200, html: CARD.replace("mwk-parking", "mwk-charging") }]);
    w.run(code);
    await w.drain();
    expect(w.replaced()).toBeNull();
    expect(w.err.hidden).toBe(false);
    expect(w.wait.hidden).toBe(true);
  });

  it("the waits the page writes (WEB_CARD_RETRY_*): one ask each at most, each after its own wait, growing by the backoff", async () => {
    for (const waits of [CARD_RETRY_WAITS_MS, cardRetryWaitsOf(1000, 3, 200)]) {
      const w = world([{ status: 503 }, { status: 502 }, "network", { status: 200, html: CARD }], waits.join(","));
      w.run(code);
      await w.drain();
      // as many asks as waits, never more, whatever answers
      expect(w.asked).toHaveLength(waits.length);
      // each ask after its own wait from the one before
      expect(w.asked.map((a, i) => a.at - (i === 0 ? 0 : w.asked[i - 1]!.at))).toEqual([...waits]);
      expect(w.timers).toEqual([]);
    }
  });

  it("a card already being asked is not asked again by a second run of the script", async () => {
    const w = world([{ status: 503 }, { status: 503 }]);
    w.run(code);
    w.run(code);
    await w.drain();
    expect(w.asked).toHaveLength(2);
  });

  it("no waits: nothing is asked, the error stands", async () => {
    const w = world([{ status: 200, html: CARD }], "");
    w.run(code);
    await w.drain();
    expect(w.asked).toEqual([]);
    expect(w.err.hidden).toBe(false);
  });
});
