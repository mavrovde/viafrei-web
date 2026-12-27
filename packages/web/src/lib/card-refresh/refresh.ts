/**
 * When a card is asked again, and what its answer does. By hand: its ↻. By itself: every `data-refresh` seconds, never
 * while the tab is hidden (once on return when it is due), the card is hidden by the topic filter, or the visitor is
 * using it. A failure keeps the card, says the time of what stays and doubles the wait; the next success clears it.
 */
import { buttonOf, cards, clearFailed, hit, isCharging, isInUse, isKnown, nextWait, pagesOf, showFailed, stateOf, swap, type Landed, type Limits } from "./card.js";
import { askOf } from "./rules.js";
import { count, say, tell, type How } from "./voice.js";

/** Set once, as the script starts (`startRefresh`). */
let limits: Limits = { backoff: 0, sample: 0 };

/** Plans the card's next refresh by itself. */
const plan = (a: HTMLElement): void => {
  const s = stateOf(a);
  clearTimeout(s.timer_);
  const wait = nextWait(a);
  if (wait === 0) return;
  s.due_ = Date.now() + wait;
  s.timer_ = window.setTimeout(() => {
    if (document.hidden) s.waiting_ = true;
    else if (a.hidden || isInUse(a)) plan(a);
    else void refresh(a, "auto");
  }, wait);
};

/** What an ask brought: the card's copy with its validator and its time, nothing new (304), or no such card any more (404). */
type Copy = { readonly html_: string; readonly etag_: string | null; readonly asOf_: string | null };
const ask = async (a: Element, url: string, etag: string | null): Promise<Copy | "same" | "gone"> => {
  const r = await fetch(askOf(url, pagesOf(a), isCharging(a), location.search || ""), { credentials: "same-origin", headers: etag ? { "If-None-Match": etag } : {} });
  if (r.status === 304) return "same";
  if (r.status === 404) return "gone";
  if (r.status !== 200) throw new Error(String(r.status));
  return { etag_: r.headers.get("ETag"), asOf_: r.headers.get("X-Fragment-As-Of"), html_: await r.text() };
};

/** Asks for the card again and puts the answer in its place; `landed` takes the place of the announcement (a filter's). */
export const refresh = async (a: HTMLElement, how: How, landed?: Landed): Promise<void> => {
  const s = stateOf(a);
  const url = a.getAttribute("data-card");
  if (!url) return;
  // #1081 review 4: a filter changed while an ask is on its way is asked once that one lands, whose answer is then not
  // shown at all: the card always ends on the filter the address shows
  if (s.busy_) {
    if (how === "filter") s.again_ = landed ?? (() => undefined);
    return;
  }
  const button = buttonOf(a);
  const focused = button !== null && document.activeElement === button;
  s.busy_ = true;
  s.waiting_ = false;
  a.setAttribute("aria-busy", "true");
  /** The ask has landed; true when a newer filter takes over. */
  const overtaken = (): boolean => {
    s.busy_ = false;
    a.removeAttribute("aria-busy");
    const next = s.again_;
    if (next === null) return false;
    s.again_ = null;
    void refilter(a, next);
    return true;
  };
  try {
    const x = await ask(a, url, s.etag_);
    if (overtaken()) return;
    if (x === "gone") {
      s.stopped_ = true;
      clearTimeout(s.timer_);
      return;
    }
    const changed = x !== "same" && swap(a, x.html_);
    if (x !== "same" && x.etag_) s.etag_ = x.etag_;
    s.asOf_ = x !== "same" && x.asOf_ ? new Date(x.asOf_) : new Date();
    s.fails_ = 0;
    clearFailed(a);
    if (landed) landed(changed);
    else if (changed) {
      say(a.getAttribute("data-updated"));
      // focus is never moved; a ↻ that had it gets it back
      if (focused) buttonOf(a)?.focus();
    }
    if (changed) tell("vf:loaded");
    count(a, how, changed, limits);
    plan(a);
  } catch {
    if (overtaken()) return;
    s.fails_ = Math.min(s.fails_ + 1, limits.backoff);
    const said = showFailed(a);
    if (how !== "auto") say(said);
    plan(a);
  }
};
/** The card under new choices: whatever validator it had no longer counts. */
export const refilter = (a: HTMLElement, landed: Landed): Promise<void> => {
  stateOf(a).etag_ = null;
  return refresh(a, "filter", landed);
};

/** Plans every card the script does not know yet. */
export const scan = (): void => {
  for (const a of cards()) if (!isKnown(a)) plan(a);
};
/** The two ways a card is refreshed, from now on. */
export const startRefresh = (told: Limits): void => {
  limits = told;
  document.addEventListener("click", (e) => {
    const a = hit(e, ".pcard__refresh")?.closest<HTMLElement>(".pcard[data-card]");
    if (!a) return;
    e.preventDefault();
    void refresh(a, "manual");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    for (const a of cards()) {
      const s = stateOf(a);
      if (nextWait(a) > 0 && (s.waiting_ || Date.now() >= s.due_)) void refresh(a, "auto");
    }
  });
};
