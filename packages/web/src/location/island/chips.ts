/**
 * The bar's chip row (#1112) and its ★ (#1153): the recent places, at most five, newest first, each with its ×, else
 * the server's popular ones. Showing them stores nothing.
 */
import { isPlaceKey } from "../ladder.js";
import { kindOf, shownRecents, type Picked, type Recent } from "./kept.js";
import { keyIn, pageIn, pageOf } from "./links.js";
import { foundAt, keptNow, recents } from "./memory.js";
import { hrefOf, setText, show, type Island } from "./page.js";
import { linkOf } from "./pill.js";
import { fillIn } from "./words.js";

/** The key a chip or a suggestion stands for: its own (`data-at`), else its link's. */
export const keyOf = (a: Element): string | null => {
  const own = a.getAttribute("data-at");
  return own === null ? keyIn(hrefOf(a)) : isPlaceKey(own) ? own : null;
};
/**
 * #1158: what a picked link is: as it was kept (#1186: first, because a chip's link on a motorway page is that page),
 * else an object by its page, else its line's kind or its key's.
 */
export const pickedAs = (i: Island, href: string, at: string, kind: string | null = null): Picked => {
  const kept = recents(i).find((r) => r?.at === at && typeof r.k === "string");
  return kept ? { k: kindOf(at, kept.k), ...(typeof kept.p === "string" ? { p: kept.p } : {}) } : (pageIn(href) ?? { k: kindOf(at, kind) });
};
/** #1158, #1186: THE target of a recent place: the page of its kind, else the pill's rule. A motorway page keeps it on its road. */
const targetOf = (i: Island, r: Recent): string => (i.road_ ? null : pageOf(i.cfg_.lang, kindOf(r.at, r.k), r.p)) ?? linkOf(i, r.at, null);

/**
 * #1170: the visitor's own position while its cards are shown, or (#1186) the object a click found them at: the area
 * key, which no other control can add to the recent places; never the position itself.
 */
export const ownPlace = (i: Island): string | null => (i.shown_ !== null && !i.road_ && (i.source_ === "browser" || foundAt(i, i.shown_) !== null) ? i.shown_ : null);
/** The ★ "make this my place": for one's own position until it is a recent place, and on a place page while another place (or none) is remembered. */
export const showStar = (i: Island): void => {
  const at = ownPlace(i);
  const page = i.cfg_.server.at;
  show(i.mine_, at !== null ? !recents(i).some((r) => r?.at === at) : i.onPlace_ && page !== null && keptNow(i)?.at !== page);
};

const element = (i: Island, tag: string, parent: Element, attrs: Readonly<Record<string, string>>, text = ""): HTMLElement => {
  const el = i.d_.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  if (text) el.textContent = text;
  parent.appendChild(el);
  return el;
};
/**
 * One recent place. Its chip is an ordinary link to its target, so it works without JavaScript; with it, the click is
 * taken here by its key (`data-at`). A position never stands in an address: its link is the page itself.
 */
const chip = (i: Island, list: Element, r: Recent): void => {
  const li = element(i, "li", list, {});
  const a = element(i, "a", li, { class: "chip place-opt", href: targetOf(i, r), "data-at": r.at, "data-kind": kindOf(r.at, r.k) });
  element(i, "span", a, { class: "place-opt__name", translate: "no" }, r.label);
  element(i, "button", li, { class: "chip__x", type: "button", value: r.at, "aria-label": fillIn(i.words_.drop, "place", r.label) }, "×");
};
/** The links of the chip row. */
export const chipsOf = (i: Island): readonly HTMLElement[] => [...(i.list_?.querySelectorAll<HTMLElement>(".place-opt") ?? [])];
/** Writes the row anew and marks the chip of the place shown (`aria-current`: a link may not carry `aria-pressed`). */
export const showChips = (i: Island): void => {
  // #1170: the ★ follows the recent places: one just added hides it, a dropped one offers it again
  showStar(i);
  const list = shownRecents(recents(i));
  if (i.list_ === null) return;
  const none = list.length === 0;
  i.list_.innerHTML = none ? i.popular_.html_ : "";
  setText(i.listName_, none ? i.popular_.name_ : i.words_.recent);
  for (const r of list) chip(i, i.list_, r);
  for (const a of chipsOf(i)) a.setAttribute("aria-current", String(i.shown_ !== null && (keyOf(a) === i.shown_ || a.textContent.trim() === i.name_)));
};
