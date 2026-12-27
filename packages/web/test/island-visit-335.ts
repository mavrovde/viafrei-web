/**
 * A visit to a page with the place island, for the tests of what the island decides: the page's bar and slot on the
 * small document (`small-dom.ts`), a browser whose permission, position, storage and clock the test holds, and a server
 * it plants. The island's modules run, not the shipped text (`location.test.ts` runs that). Everything the island did to
 * the outside is kept in order: asks, writes, events, jumps.
 */
import { askAgain, RETRY_WAITS_MS } from "../src/lib/fragment-retry.js";
import { islandRunConfig } from "../src/location/island.js";
import type { IslandConfig, IslandRunConfig } from "../src/location/island/config.js";
import { placeIsland } from "../src/location/island/run.js";
import { islandLabels } from "../src/location/labels.js";
import { SmallDocument, SmallEvent, type SmallElement } from "./small-dom.js";

export const NOW = Date.UTC(2026, 9, 16, 12);
/** The month of `NOW` as a kept entry carries it. */
export const MONTH = 2026 * 12 + 9;
export const WORDS = islandLabels("de");

export type Reply = { readonly status?: number; readonly body?: string; readonly headers?: Readonly<Record<string, string>> } | "none";
export const CARDS = '<section class="place" id="place-cards"></section>';
/** The answer with the cards of `key`, named `label`. */
export const cardsOf = (key: string, label: string, headers: Readonly<Record<string, string>> = {}): Reply => ({ body: CARDS, headers: { "place-key": key, "place-label": encodeURIComponent(label), ...headers } });

type Ask = { readonly url: string; readonly body: Readonly<Record<string, unknown>> };
type Position = { readonly latitude: number; readonly longitude: number; readonly accuracy: number };
type Granted = "granted" | "prompt" | "denied";
type Setup = {
  readonly server?: IslandConfig["server"];
  readonly config?: Partial<IslandRunConfig>;
  readonly path?: string;
  readonly search?: string;
  /** Changes the page's markup (`BAR` and the slot). */
  readonly html?: (html: string) => string;
  /** The device's storage: the kept choice, the recent places, anything else by its key. */
  readonly kept?: unknown;
  readonly recent?: unknown;
  readonly stored?: Readonly<Record<string, string>>;
  /** A promise is a question not answered yet. */
  readonly permission?: Granted | Promise<Granted>;
  /** The visitor did not ask for less motion. */
  readonly motion?: boolean;
  /** The position the browser gives, or the code it fails with; without one the test answers (`positions`). */
  readonly position?: Position | number;
  readonly noGeolocation?: boolean;
  readonly reply?: (ask: Ask, n: number) => Reply | Promise<Reply>;
};

export const KOELN = { at: "ags:05315000", label: "Köln" };
export const NOBODY: IslandConfig["server"] = { source: "none", at: null, label: null };
/** The server's guess by the visitor's address. */
export const GUESS: IslandConfig["server"] = { source: "ip", ...KOELN };
export const exact = (latitude: number, longitude: number, accuracy = 20): Position => ({ latitude, longitude, accuracy });

const BAR = [
  '<a id="place-pill" href="/de/place/server"><b id="place-pill-label">Vom Server</b><i id="place-pill-how">wie vom Server</i></a>',
  '<div id="place-bar"><a id="place-scope-de" href="/de?scope=de"></a>',
  // two places beside the lists, which a pick empties or writes anew
  '<a class="place-opt" id="pick" href="?at=ags:05314000">Bonn</a><a class="place-opt" id="other" href="?at=ags:05111000">Düsseldorf</a>',
  '<input id="place-hq"><div id="place-hresults"></div><p id="place-hstatus"></p>',
  '<p id="place-chips-l">Beliebt</p><ul id="place-recent"><li><a class="place-opt" id="popular" href="/de/place/bonn"><b class="place-opt__name">Bonn</b></a></li></ul>',
  '<button id="place-geo" hidden=""></button><button id="place-cgeo"></button><button id="place-forget"></button></div>',
  '<button id="place-mine" hidden=""></button><p id="place-live"></p><p id="place-geo-msg" hidden=""></p><p id="place-kept" hidden=""></p><button id="place-kept-forget"></button>',
  '<div id="place-slot"><b id="from-server"></b></div>',
].join("");

/** What the island threw where nobody waits for it: a browser would only write it to its console. */
const thrown: unknown[] = [];
process.on("unhandledRejection", (e) => void thrown.push(e));
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 2; i++) await new Promise((r) => setImmediate(r));
  const [first] = thrown.splice(0);
  if (first !== undefined) throw first instanceof Error ? first : new Error("the island threw no error", { cause: first });
};

/** Opens the page and lets the island begin; `visit.settle` after whatever the test does by hand. */
export function openVisit(o: Setup = {}) {
  const document = new SmallDocument(o.html?.(BAR) ?? BAR);
  const store = new Map(Object.entries(o.stored ?? {}));
  if (o.kept !== undefined) store.set("viafrei.place", JSON.stringify(o.kept));
  if (o.recent !== undefined) store.set("viafrei.place.recent", JSON.stringify(o.recent));
  const [asks, writes, jumps, replaced]: [Ask[], string[], string[], string[]] = [[], [], [], []];
  const positions: { readonly options: unknown; readonly ok: (p: Position) => void; readonly no: (e?: { readonly code: number }) => void }[] = [];
  const timers: { readonly ms: number; readonly f: () => void; on: boolean }[] = [];
  const location = { pathname: o.path ?? "/de", search: o.search ?? "", hash: "", assign: (url: string) => void jumps.push(url) };
  const w = {
    document,
    location,
    Date: { now: () => NOW },
    history: {
      state: null,
      replaceState: (_s: unknown, _t: string, url: string) => {
        replaced.push(url);
        const { pathname, search, hash } = new URL(url, "https://viafrei.de");
        Object.assign(location, { pathname, search, hash });
      },
    },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        writes.push(`set ${k}`);
        store.set(k, v);
      },
      removeItem: (k: string) => {
        writes.push(`del ${k}`);
        store.delete(k);
      },
    },
    CustomEvent: SmallEvent,
    matchMedia: () => ({ matches: o.motion !== true }),
    setTimeout: (f: () => void, ms: number) => timers.push({ ms, f, on: true }),
    clearTimeout: (id: number) => {
      const t = timers[id - 1];
      if (t !== undefined) t.on = false;
    },
    navigator: {
      permissions: { query: async () => ({ state: (await o.permission) ?? "prompt" }) },
      geolocation:
        o.noGeolocation === true
          ? undefined
          : {
              getCurrentPosition: (ok: (p: unknown) => void, no: (e?: unknown) => void, options: unknown) => {
                positions.push({ options, ok: (coords) => ok({ coords }), no });
                if (typeof o.position === "number") no({ code: o.position });
                else if (o.position !== undefined) ok({ coords: o.position });
              },
            },
    },
    fetch: async (url: string, init: { readonly body: string }) => {
      const ask = { url, body: JSON.parse(init.body) as Record<string, unknown> };
      asks.push(ask);
      const r = await (o.reply?.(ask, asks.length - 1) ?? (url === "/fragment/spot" ? { status: 204 } : cardsOf(String(ask.body["at"]), `Name ${String(ask.body["at"])}`)));
      if (r === "none") throw new TypeError("Failed to fetch");
      const { status = 200, body = "", headers = {} } = r;
      return { status, headers: { get: (n: string) => headers[n] ?? null }, text: () => Promise.resolve(body) };
    },
  };
  const config = { ...islandRunConfig({ lang: "de", server: o.server ?? NOBODY, labels: WORDS }), ...o.config };
  placeIsland(w as unknown as Window & typeof globalThis, config, askAgain, RETRY_WAITS_MS);

  const find = (id: string): SmallElement | null => document.getElementById(id);
  const el = (id: string): SmallElement => {
    const e = find(id);
    if (e === null) throw new Error(`no #${id} on the page`);
    return e;
  };
  const read = (key: string): unknown => JSON.parse(store.get(key) ?? "null");
  return {
    config,
    document,
    location,
    asks,
    /** The places asked for, in order. */
    places: () => asks.filter((a) => a.body["at"] !== undefined).map((a) => a.body["at"]),
    /** The device's storage, for what another window writes there. */
    store,
    writes,
    jumps,
    /** The addresses put in the place of the page's own. */
    replaced,
    positions,
    find,
    el,
    text: (id: string) => el(id).textContent,
    /** The pill: its name, how it was found, where it leads. */
    pill: () => [el("place-pill-label").textContent, el("place-pill-how").textContent, el("place-pill").getAttribute("href")],
    kept: () => read("viafrei.place"),
    recent: () => read("viafrei.place.recent") as Readonly<Record<string, unknown>>[] | null,
    chips: () => el("place-recent").querySelectorAll("a.place-opt"),
    told: (name: string) => document.told.filter((e) => e.type === name).map((e) => e.detail as Readonly<Record<string, unknown>>),
    settle,
    fire: async (at: string | SmallElement | null, type = "click", init: Readonly<Record<string, unknown>> = {}) => {
      const e = new SmallEvent(type, init);
      if (at === null) document.dispatchEvent(e);
      else (typeof at === "string" ? el(at) : at).dispatchEvent(e);
      await settle();
      return e.defaultPrevented;
    },
    /** Types a text into the bar's field. */
    type: async (text: string) => {
      el("place-hq").value = text;
      el("place-hq").dispatchEvent(new SmallEvent("input"));
      await settle();
    },
    /** The waits of `ms` end now, the ones the island gave up do not; how many ended. */
    pass: async (ms: number) => {
      const due = timers.filter((t) => t.on && t.ms === ms);
      for (const t of due) {
        t.on = false;
        t.f();
      }
      await settle();
      return due.length;
    },
  };
}
export type Visit = ReturnType<typeof openVisit>;

/** The visit once the island has begun and nothing more is under way. */
export async function visit(o: Setup = {}): Promise<Visit> {
  const v = openVisit(o);
  await settle();
  return v;
}

/** An answer the test gives when it wants to. */
export function held<T>(): { readonly given: Promise<T>; readonly give: (v: T) => Promise<void> } {
  let land: (v: T) => void = () => undefined;
  const given = new Promise<T>((resolve) => (land = resolve));
  return {
    given,
    give: async (v) => {
      land(v);
      await settle();
    },
  };
}
