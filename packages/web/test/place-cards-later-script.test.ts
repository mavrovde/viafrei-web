/**
 * Owner 2026-12-21, review 5: the cards' script RUN (the shipped string in a VM over a minimal page), not read: it asks
 * the fragment at the section's address once the block is shown, swaps the section for the answer, hides again the
 * cards the topic choice hid, then tells the page (`vf:swapped`, `vf:loaded`); a 5xx is asked again after each wait,
 * a 4xx or a wrong shape leaves the frames with the error sentence.
 */
import { describe, expect, it } from "vitest";
import { Script, createContext } from "node:vm";
import { PLACE_CARDS_LATER_PATH, placeCardsLaterScript } from "../src/lib/place-cards-later.js";
import { RETRY_WAITS_MS } from "../src/lib/fragment-retry.js";

type El = { id: string; hidden: boolean };
type Reply = { readonly status: number; readonly body?: string };

function page(replies: Reply[], o: { readonly hiddenCard?: boolean; readonly documents?: Reply[] } = {}) {
  const events: string[] = [];
  const fetched: string[] = [];
  const timers: (() => void)[] = [];
  const loading: El = { id: "", hidden: true };
  const nojs: El = { id: "", hidden: false };
  const error: El = { id: "", hidden: true };
  const warnings: El = { id: "pcard-warnings", hidden: o.hiddenCard === true };
  // the cards the swapped-in section holds, by id
  const swapped = new Map<string, El>([["pcard-warnings", { id: "pcard-warnings", hidden: false }], ["pcard-roads", { id: "pcard-roads", hidden: false }]]);
  let html: string | null = null;
  const parent = { querySelector: (sel: string) => (sel === "#place-cards" && html !== null ? { querySelector: (s: string) => swapped.get(s.slice(1)) ?? null } : null) };
  const section = {
    isConnected: true,
    parentNode: parent,
    getAttribute: (k: string) => (k === "data-vf-cards" ? "lang=de&kind=fuel&at=50.94130%2C6.95810&label=X" : null),
    querySelectorAll: (sel: string) => (sel === ".pcard__laterloading" ? [loading] : sel === ".pcard__laterjs" ? [nojs] : sel === ".pcard__latererror" ? [error] : sel === "article.pcard[hidden]" ? [warnings].filter((e) => e.hidden) : []),
    set outerHTML(v: string) {
      html = v;
    },
  };
  const document = {
    hidden: false,
    prerendering: false,
    querySelectorAll: (sel: string) => (sel === "section[data-vf-cards]" ? [section] : []),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: (e: { type: string }) => {
      events.push(e.type);
      return true;
    },
  };
  const fetch = (u: string) => {
    fetched.push(u);
    // the page's own address (viafrei-web#287: the script reads it for a new query after a 403), else the fragment
    const r = (u === OWN ? (o.documents ?? []).shift() : replies.shift()) ?? { status: 503 };
    return Promise.resolve({ status: r.status, text: () => Promise.resolve(r.body ?? "") });
  };
  const ctx = createContext({
    document,
    location: { pathname: "/de/charging/x", search: "?ev_plug=ccs", href: "https://site.test/de/charging/x?ev_plug=ccs#place-cards" },
    fetch,
    CustomEvent: class {
      constructor(readonly type: string) {}
    },
    setTimeout: (f: () => void) => {
      timers.push(f);
      return 0;
    },
  });
  new Script(placeCardsLaterScript()).runInContext(ctx);
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  return { events, fetched, timers, loading, nojs, error, swapped, html: () => html, settle };
}

/** The page's own address as the script reads it: path and query, no fragment. */
const OWN = "/de/charging/x?ev_plug=ccs";
const STALE = "lang=de&kind=fuel&at=50.94130%2C6.95810&label=X";
const FRESH = `${STALE}&x=1798000000&s=${"A".repeat(43)}`;
/** A document of the page with frames asking `q`, as `placeCardFramesHtml` writes them. */
const documentOf = (q: string) => `<!doctype html><main><section class="place place--later" id="place-cards" aria-labelledby="place-title" data-vf-cards="${q.replaceAll("&", "&amp;")}"><h2>x</h2></section></main>`;
const ANSWER = '<section class="place" id="place-cards"><article class="pcard" id="pcard-warnings"></article></section>';

describe("the cards' script, run", () => {
  it("asks the fragment at the section's address, swaps the section, hides again a card the topic choice hid, then vf:swapped and vf:loaded", async () => {
    const p = page([{ status: 200, body: ANSWER }], { hiddenCard: true });
    await p.settle();
    expect(p.fetched).toEqual([`${PLACE_CARDS_LATER_PATH}?lang=de&kind=fuel&at=50.94130%2C6.95810&label=X`]);
    expect(p.html()).toBe(ANSWER);
    expect(p.swapped.get("pcard-warnings")!.hidden).toBe(true);
    expect(p.swapped.get("pcard-roads")!.hidden).toBe(false);
    expect(p.events).toEqual(["vf:swapped", "vf:loaded"]);
  });

  it("a 5xx is asked again after each wait, then the error sentence; nothing swapped, no event", async () => {
    const p = page([]);
    await p.settle();
    // asking: the loading sentence alone
    expect([p.loading.hidden, p.nojs.hidden, p.error.hidden]).toEqual([false, true, true]);
    for (let i = 0; i < RETRY_WAITS_MS.length; i++) {
      expect(p.timers).toHaveLength(i + 1);
      p.timers[i]!();
      await p.settle();
    }
    expect(p.fetched).toHaveLength(RETRY_WAITS_MS.length + 1);
    expect(p.html()).toBeNull();
    expect(p.events).toEqual([]);
    expect([p.loading.hidden, p.nojs.hidden, p.error.hidden], "the error sentence alone, the no-script sentence gone").toEqual([true, true, false]);
  });

  it("a 4xx, or an answer of the wrong shape or with a script, is not asked again and leaves the error sentence", async () => {
    for (const r of [{ status: 404 }, { status: 200, body: "<div>x</div>" }, { status: 200, body: `${ANSWER}<script>x()</script>` }]) {
      const p = page([r]);
      await p.settle();
      expect(p.fetched).toHaveLength(1);
      expect(p.timers).toHaveLength(0);
      expect(p.html()).toBeNull();
      expect(p.events).toEqual([]);
      expect([p.loading.hidden, p.nojs.hidden, p.error.hidden], "the error sentence alone, the no-script sentence gone").toEqual([true, true, false]);
    }
  });

  it("viafrei-web#287, a 403 (the query's signature has expired): the page's own address is read ONCE for a new query, the cards are asked with it and swapped; nothing reloads", async () => {
    const p = page([{ status: 403 }, { status: 200, body: ANSWER }], { documents: [{ status: 200, body: documentOf(FRESH) }] });
    await p.settle();
    expect(p.fetched).toEqual([`${PLACE_CARDS_LATER_PATH}?${STALE}`, OWN, `${PLACE_CARDS_LATER_PATH}?${FRESH}`]);
    expect(p.timers).toHaveLength(0);
    expect(p.html()).toBe(ANSWER);
    expect(p.events).toEqual(["vf:swapped", "vf:loaded"]);
  });

  it("viafrei-web#287, no loop: a second 403, the same query again, a page without frames, a query of another shape or a page that does not answer leaves the error sentence", async () => {
    for (const [name, replies, documents, asked] of [
      ["a second 403", [{ status: 403 }, { status: 403 }], [{ status: 200, body: documentOf(FRESH) }, { status: 200, body: documentOf(`${FRESH}B`) }], 3],
      ["the same query", [{ status: 403 }], [{ status: 200, body: documentOf(STALE) }], 2],
      ["no frames (a verified crawler's document, an interim page)", [{ status: 403 }], [{ status: 200, body: "<!doctype html><main></main>" }], 2],
      ["another shape", [{ status: 403 }], [{ status: 200, body: documentOf(`${FRESH}&q=<x>`) }], 2],
      ["a 503 page", [{ status: 403 }], [{ status: 503 }], 2],
    ] as const) {
      const p = page(replies.map((r) => ({ ...r })), { documents: documents.map((d) => ({ ...d })) });
      await p.settle();
      expect(p.fetched, name).toHaveLength(asked);
      expect(p.fetched.filter((u) => u === OWN), name).toHaveLength(1);
      expect(p.timers, name).toHaveLength(0);
      expect(p.html(), name).toBeNull();
      expect(p.events, name).toEqual([]);
      expect([p.loading.hidden, p.nojs.hidden, p.error.hidden], name).toEqual([true, true, false]);
    }
  });

  it("viafrei-web#287: a 5xx after the new query is asked again with the new query, and a 403 then is final", async () => {
    const p = page([{ status: 403 }, { status: 503 }, { status: 403 }], { documents: [{ status: 200, body: documentOf(FRESH) }] });
    await p.settle();
    expect(p.timers).toHaveLength(1);
    p.timers[0]!();
    await p.settle();
    expect(p.fetched).toEqual([`${PLACE_CARDS_LATER_PATH}?${STALE}`, OWN, `${PLACE_CARDS_LATER_PATH}?${FRESH}`, `${PLACE_CARDS_LATER_PATH}?${FRESH}`]);
    expect(p.html()).toBeNull();
    expect([p.loading.hidden, p.nojs.hidden, p.error.hidden]).toEqual([true, true, false]);
  });
});
