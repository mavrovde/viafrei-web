/**
 * One frame for the scripts of a page that are written as modules: a page on the small document (`small-dom.ts`), a
 * server the test plants and a stepped clock, and the script run on it in its two forms: the very text the page carries
 * and the modules themselves, which coverage can see. A scenario runs on both (`describe.each(FORMS)`), with the same
 * assertions. An error a script throws at the page fails the test.
 */
import { expect, onTestFinished, vi } from "vitest";
import { chargingSubmitScript } from "../src/lib/charging-filter.js";
import { askAgain, RETRY_WAITS_MS } from "../src/lib/fragment-retry.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { islandRunConfig, islandScript } from "../src/location/island.js";
import type { IslandConfig } from "../src/location/island/config.js";
import { placeIsland } from "../src/location/island/run.js";
import { SmallDocument, SmallEvent, type SmallElement } from "./small-dom.js";

export const FORMS = ["the shipped text", "its modules"] as const;
export type Form = (typeof FORMS)[number];

/** What the server says; `status` 0 is no answer at all. */
export type Answer = { readonly status?: number; readonly body?: string; readonly headers?: Readonly<Record<string, string>> };
export type Ask = { /** Seconds since the page opened. */ readonly at: number; readonly url: string; readonly headers: Readonly<Record<string, string>>; readonly body: string };
type Opts = {
  readonly html: string;
  readonly path?: string;
  readonly search?: string;
  readonly hash?: string;
  readonly lang?: string;
  /** The answer to the n-th ask; a promise is an answer still on its way. */
  readonly answer?: (ask: Ask, n: number) => Answer | Promise<Answer>;
  /** What `Math.random` says. */
  readonly random?: number;
  /** What this browser does not have. */
  readonly without?: readonly ("replaceState" | "FormData" | "DOMParser" | "CustomEvent")[];
  /** The visitor did not ask for less motion. */
  readonly motion?: boolean;
  /** What the device keeps, as its storage's text, and where the browser says it is (a standing permission). */
  readonly stored?: Readonly<Record<string, string>>;
  readonly position?: { readonly latitude: number; readonly longitude: number; readonly accuracy: number };
};
// node's own: a test that opens a second page finds the first one's in their place
const [NodeDate, NodeFormData] = [Date, FormData];
const NOW = Date.UTC(2026, 9, 16, 12);
const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
};

/** The page and its browser; `globals` is what the script finds in it. */
function browser(o: Opts) {
  const document = new SmallDocument(o.html, o.lang);
  const location = { pathname: o.path ?? "/de/place/koeln", search: o.search ?? "", hash: o.hash ?? "", assign: vi.fn<(url: string) => void>() };
  const lacks = (name: NonNullable<Opts["without"]>[number]): boolean => o.without?.includes(name) === true;
  const asks: Ask[] = [];
  const store = new Map(Object.entries(o.stored ?? {}));
  const timers = new Map<number, { readonly at: number; readonly f: () => void }>();
  let now = NOW;
  let ids = 0;
  const history = {
    state: { kept: true },
    replaceState: (state: unknown, _title: string, url: string) => {
      expect(state).toBe(history.state);
      const { pathname, search, hash } = new URL(url, "https://viafrei.de");
      Object.assign(location, { pathname, search, hash });
    },
  };
  const globals = {
    document,
    location,
    history: lacks("replaceState") ? { state: null } : history,
    fetch: async (url: string, init: { readonly headers?: Record<string, string>; readonly body?: string }) => {
      const ask = { at: (now - NOW) / 1000, url, headers: init.headers ?? {}, body: init.body ?? "" };
      asks.push(ask);
      const { status = 200, body = "", headers = {} } = await (o.answer?.(ask, asks.length - 1) ?? {});
      if (status === 0) throw new TypeError("Failed to fetch");
      return { status, ok: status === 200, headers: { get: (n: string) => headers[n] ?? null }, text: () => Promise.resolve(body) };
    },
    setTimeout: (f: () => void, ms: number) => {
      timers.set(++ids, { at: now + ms, f });
      return ids;
    },
    clearTimeout: (id: number) => void timers.delete(id),
    CustomEvent: lacks("CustomEvent") ? undefined : SmallEvent,
    DOMParser: lacks("DOMParser")
      ? undefined
      : class {
          parseFromString(html: string): SmallDocument {
            return new SmallDocument(html);
          }
        },
    FormData: lacks("FormData")
      ? undefined
      : class extends NodeFormData {
          constructor(form: SmallElement) {
            super();
            for (const [k, v] of form.entries()) this.append(k, v);
          }
        },
    Date: class extends NodeDate {
      constructor(...a: [] | [string]) {
        super(a[0] ?? now);
      }
      static override now(): number {
        return now;
      }
    },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    matchMedia: () => ({ matches: o.motion !== true }),
    navigator: {
      permissions: { query: () => Promise.resolve({ state: o.position ? "granted" : "prompt" }) },
      geolocation: { getCurrentPosition: (ok: (p: unknown) => void, no: (e: unknown) => void) => (o.position ? ok({ coords: o.position }) : no({ code: 1 })) },
    },
  };
  const el = (selector: string): SmallElement => {
    const e = document.querySelector(selector);
    if (e === null) throw new Error(`no ${selector} on the page`);
    return e;
  };
  return {
    globals,
    page: {
      document,
      location,
      asks,
      el,
      urls: () => asks.map((a) => a.url),
      times: () => asks.map((a) => a.at),
      /** What was told to the page's other scripts under this name. */
      told: (name: string) => document.told.filter((e) => e.type === name).map((e) => e.detail),
      /** What the live line says, once it has said it. */
      said: () => document.getElementById("vf-card-live")?.textContent ?? "",
      address: () => location.pathname + location.search + location.hash,
      /** An event at an element (null: at the document); whether the page's scripts took it over from the browser. */
      fire: async (at: string | SmallElement | null, type: string, init: Readonly<Record<string, unknown>> = {}) => {
        const e = new SmallEvent(type, init);
        if (at === null) document.dispatchEvent(e);
        else (typeof at === "string" ? el(at) : at).dispatchEvent(e);
        await settle();
        return e.defaultPrevented;
      },
      /** The visitor hides the tab, or comes back to it. */
      show: async (visible: boolean) => {
        document.hidden = !visible;
        document.dispatchEvent(new SmallEvent("visibilitychange"));
        await settle();
      },
      /** The clock goes on by `seconds`, each timer at its own instant. */
      wait: async (seconds: number) => {
        const end = now + seconds * 1000;
        for (;;) {
          const next = [...timers].filter(([, t]) => t.at <= end).sort(([a, x], [b, y]) => x.at - y.at || a - b)[0];
          if (next === undefined) break;
          timers.delete(next[0]);
          now = next[1].at;
          next[1].f();
          await settle();
        }
        now = end;
        await settle();
      },
    },
  };
}
export type Page = ReturnType<typeof browser>["page"];

/** The shipped text run where the script would find its globals. */
const runText = (text: string): void => {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the very text the page carries
  new Function(text)();
};
/** What the settings tell the refresh script by default. */
export const LIMITS = { backoff: 3, sample: 0.1 };

/** A page with the cards' refresh script, or (`evf`) with the charging form's own. */
export async function openPage(form: Form, o: Opts, script: "refresh" | "evf" = "refresh"): Promise<Page> {
  const { globals, page } = browser(o);
  // the modules keep what they know of a page's cards: a page of its own each time, as in a browser
  vi.resetModules();
  const [{ refreshCards }, { submitOnChange }] = [await import("../src/lib/card-refresh/run.js"), await import("../src/lib/charging-submit.js")];
  for (const [name, value] of Object.entries({ ...globals, window: globals })) vi.stubGlobal(name, value);
  const dice = vi.spyOn(Math, "random").mockReturnValue(o.random ?? 0.5);
  onTestFinished(() => {
    dice.mockRestore();
    vi.unstubAllGlobals();
  });
  if (form === "its modules") {
    if (script === "evf") submitOnChange();
    else refreshCards(LIMITS);
  } else runText(script === "evf" ? chargingSubmitScript() : `(${INLINE_SCRIPTS.refresh})(${JSON.stringify(LIMITS)})`);
  await settle();
  return page;
}

/** A page with the place island. */
export async function openIsland(form: Form, o: Opts, c: IslandConfig): Promise<Page> {
  const { globals, page } = browser(o);
  const w = globals as unknown as Window & typeof globalThis;
  if (form === "its modules") placeIsland(w, islandRunConfig(c), askAgain, RETRY_WAITS_MS);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the very text the page carries
  else new Function("window", islandScript(c))(w);
  await settle();
  return page;
}
