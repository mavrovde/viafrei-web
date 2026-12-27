/**
 * One card on the page: what is remembered of its refreshes, the words it says when one fails, and a fresh copy put in
 * its place with everything the visitor had open or chosen in it.
 */
import { cadenceOf, waitOf } from "./rules.js";

/** What the script is told by the settings: a failed card's doublings at most, the share of automatic refreshes told. */
export type Limits = { readonly backoff: number; readonly sample: number };
/** What to do once a refresh asked by a filter has landed, in place of the usual announcement. */
export type Landed = (changed: boolean) => void;

/** A card's refreshes, as plain data. A name that ends in an underscore is the script's own: the build shortens it. */
type CardState = {
  /** The validator of the copy shown. */
  etag_: string | null;
  /** When the content shown was read. */
  asOf_: Date;
  fails_: number;
  timer_: number;
  busy_: boolean;
  /** When the next refresh is due. */
  due_: number;
  /** The page no longer shows the card: it is not asked again. */
  stopped_: boolean;
  /** A refresh came due while the tab was hidden. */
  waiting_: boolean;
  /** #1081 review 4: a filter changed while an ask was on its way: asked once that one lands. */
  again_: Landed | null;
};

const states = new WeakMap<Element, CardState>();
export const isKnown = (a: Element): boolean => states.has(a);
export const stateOf = (a: Element): CardState => {
  let s = states.get(a);
  if (s === undefined) {
    s = { etag_: null, asOf_: new Date(), fails_: 0, timer_: 0, busy_: false, due_: 0, stopped_: false, waiting_: false, again_: null };
    states.set(a, s);
  }
  return s;
};
/** How long until the card's next refresh by itself; 0 for one that has none. */
export const nextWait = (a: Element): number => (stateOf(a).stopped_ ? 0 : waitOf(cadenceOf(a.getAttribute("data-refresh")), stateOf(a).fails_));

/** The element an event came from, or the one around it, that matches; null for none. */
export const hit = <E extends HTMLElement>(e: Event, selector: string): E | null => (e.target as Element | null)?.closest?.<E>(selector) ?? null;
/** Every card of the page that refreshes: a card's article, and since #1114 the Ampel's region. */
export const cards = (): NodeListOf<HTMLElement> => document.querySelectorAll<HTMLElement>(".pcard[data-card]");
/** The card's own ↻, a link to its page without script. */
export const buttonOf = (a: Element): HTMLElement | null => a.querySelector<HTMLElement>(".pcard__refresh");
/** How many pages an expanded card shows (a stop's departure steps are not pages, #938). */
export const pagesOf = (a: Element): number => a.querySelectorAll("details.pager[data-state=done]:not([data-deps])").length + 1;
export const isCharging = (a: Element): boolean => a.id === "pcard-charging" || a.querySelector("form.evf") !== null;
/** Whether the visitor is using the card: focus in it (other than on its ↻), a fold loading, a stop's departures paged further (#938 E1). */
export const isInUse = (a: Element): boolean => {
  const f = document.activeElement;
  return (f !== null && f !== buttonOf(a) && a.contains(f)) || a.querySelector("details.pager[data-state=loading], details.pager[data-deps][data-state=done]") !== null;
};

let berlin: Intl.DateTimeFormat | null = null;
/** An instant's time in Berlin; "" in a browser that cannot say it. */
const timeOf = (at: Date): string => {
  try {
    berlin ??= new Intl.DateTimeFormat(document.documentElement.lang || "de", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
    return berlin.format(at);
  } catch {
    return "";
  }
};
const FAILED = "pcard__refreshfail";
/** The failure's line: the time of the content that stays. */
export const showFailed = (a: Element): string => {
  let p = a.querySelector(`.${FAILED}`);
  if (p === null) {
    p = document.createElement("p");
    p.className = `pcard__note ${FAILED}`;
    const head = a.querySelector(".pcard__head");
    if (head === null) a.insertBefore(p, a.firstChild);
    else head.parentNode?.insertBefore(p, head.nextSibling);
  }
  const text = (a.getAttribute("data-failed") ?? "").replace("{t}", () => timeOf(stateOf(a).asOf_));
  p.textContent = text;
  return text;
};
export const clearFailed = (a: Element): void => a.querySelector(`.${FAILED}`)?.remove();

/**
 * 2.4.6 (item 3): the folds the visitor opened, by what their summary controls (the rows fold's body), else by their
 * place among the card's folds; a pager's fold is not one of them (its pages are asked again).
 */
const summaryKey = (d: Element): string | null => d.querySelector("summary[aria-controls]")?.getAttribute("aria-controls") ?? null;
const openFolds = (a: Element): readonly (string | number)[] =>
  [...a.querySelectorAll("details")].map((d, n) => (d.open && !d.classList.contains("pager") ? (summaryKey(d) ?? n) : null)).filter((key) => key !== null);
const reopen = (a: Element, open: readonly (string | number)[]): void => {
  const all = [...a.querySelectorAll("details")];
  for (const key of open) {
    const d = typeof key === "number" ? all[key] : all.filter((x) => summaryKey(x) === key).pop();
    if (d !== undefined && !d.classList.contains("pager")) d.open = true;
  }
};
const modes = (a: Element): readonly HTMLInputElement[] => [...a.querySelectorAll<HTMLInputElement>(".tmchips input")];

/**
 * Puts a fresh copy in the card's place: its class and its body, never its id, its `hidden` or its data. Whether that
 * changed anything; an answer that is not this card is an error.
 */
export const swap = (a: Element, html: string): boolean => {
  const t = document.createElement("template");
  t.innerHTML = html;
  const fresh = t.content.firstElementChild;
  if (fresh?.id !== a.id) throw new Error("shape");
  if (fresh.innerHTML === a.innerHTML && fresh.className === a.className) return false;
  const open = openFolds(a);
  // #1147: the mode the visitor chose stays chosen
  const chosen = modes(a).filter((m) => m.checked);
  a.className = fresh.className;
  a.innerHTML = fresh.innerHTML;
  reopen(a, open);
  for (const m of modes(a)) if (chosen.some((c) => c.name === m.name && c.value === m.value)) m.checked = true;
  return true;
};
