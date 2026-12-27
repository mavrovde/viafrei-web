/**
 * The island's page: the state, the elements it writes and the browser it runs in, as one object every part is handed;
 * and the few things the parts do to a page: a text, an element shown, an event told, an ask of this origin, a jump.
 */
import type { askAgain } from "../../lib/fragment-retry.js";
import type { IslandLabels, IslandRunConfig } from "./config.js";
import type { State } from "./state.js";

export type Browser = Window & typeof globalThis;
type Part = HTMLElement | null;
export type Island = State & {
  readonly w_: Browser;
  readonly d_: Document;
  readonly cfg_: IslandRunConfig;
  readonly words_: IslandLabels;
  /** The page's around configuration (its radius `r` is set in place), on a motorway page alone. */
  readonly road_: IslandRunConfig["around"];
  /** #1153: the header's own island, on a page with no cards: it names the remembered place, writes a choice on its click and loads nothing. */
  readonly header_: boolean;
  /** #863: a place page IS its place: another place chosen there is that place's own page. */
  readonly onPlace_: boolean;
  /** The month a kept entry is stamped with. */
  readonly month_: number;
  /** The address's charging filter, carried on by every ask. */
  readonly charging_: string;
  /** The page itself: the "Ganz Deutschland" radio's target without its `?scope=de` (`scopeHrefs`), the pill's link when it names no place. */
  readonly base_: string;
  readonly retry_: typeof askAgain;
  readonly waits_: readonly number[];
  // --- the elements, looked up once
  readonly pill_: HTMLElement;
  readonly pillName_: Part;
  readonly pillHow_: Part;
  readonly live_: Part;
  /** Where the cards stand; the header's island has none on its page, so a detached element stands in for it. */
  readonly slot_: HTMLElement;
  readonly kept_: Part;
  readonly note_: Part;
  readonly mine_: Part;
  readonly input_: Part;
  readonly list_: Part;
  readonly listName_: Part;
  /** The chip row as the server printed it: the popular places. */
  readonly popular_: { readonly html_: string; readonly name_: string };
  /** What the pill said before the hold, kept current by the filler while held. */
  readonly held_: { text_: string; name_: string; how_: string; href_: string };
  /** The signatures the server put beside its suggestions' own points, by key. */
  readonly signed_: Record<string, string | undefined>;
  /** The links into the motorway page's main block, as the server wrote them. */
  readonly links_: Map<Element, string>;
  /** The motorway page's own main block, once a radius's took its place. */
  plain_: string | null;
};

/** An element by its id, looked up now. */
export const byId = (i: Pick<Island, "d_">, id: string): HTMLElement | null => i.d_.getElementById(id);

/** An event the island tells the page's other scripts. */
type Told = "vf:place" | "vf:pos" | "vf:pos-ask" | "vf:location" | "vf:loaded" | "vf:fill" | "vf:main" | "vf:cleared" | "vf:search" | "vf:suggested";
/** Tells the page's other scripts; without CustomEvent nothing is told and the page stays as it is. */
export const tell = (i: Pick<Island, "w_" | "d_">, name: Told, detail?: unknown): void => {
  try {
    i.d_.dispatchEvent(new i.w_.CustomEvent(name, { detail }));
  } catch {
    /* no CustomEvent */
  }
};
/** A click listener on an element that may be absent. */
export const onClick = (el: Element | null, f: (e: Event) => void): void => el?.addEventListener("click", f);
export const setText = (el: Element | null, text: string): void => {
  if (el !== null) el.textContent = text;
};
export const show = (el: Element | null, on: boolean): void => {
  if (on) el?.removeAttribute("hidden");
  else el?.setAttribute("hidden", "");
};
export const hrefOf = (a: Element | null): string => a?.getAttribute("href") ?? "";
/** Says a line to a screen reader (`place-live`). */
export const say = (i: Island, text: string): void => setText(i.live_, text);
/** The visible line for a click whose position failed or is coarse; null puts it away. It stores nothing. */
export const note = (i: Island, text: string | null): void => {
  setText(i.note_, text ?? "");
  show(i.note_, text !== null);
};
/** The line under the bar: shown while a remembered choice is in use; showing it stores nothing. */
export const showKept = (i: Island, on: boolean): void => show(i.kept_, on);

/** THE ask of this origin: a POST without credentials, everything in its body. */
export const post = (i: Island, route: string, body: string): Promise<Response> =>
  i.w_.fetch(route, { method: "POST", headers: { accept: "text/html", "content-type": "application/json" }, body, credentials: "omit" });

export const pathNow = (i: Island): string => i.w_.location.pathname;
/** Puts another query in the page's address, without a new history entry: a reload shows it and Back leaves the page. */
export const setQuery = (w: Browser, query: string): void => {
  try {
    w.history.replaceState(w.history.state ?? null, "", w.location.pathname + query + w.location.hash);
  } catch {
    /* the browser takes no more changes now: the address stays */
  }
};
export const go = (i: Island, url: string): void => i.w_.location.assign(url);
