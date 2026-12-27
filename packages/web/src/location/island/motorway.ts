/**
 * A motorway page's main block and radius (#890). The block follows the radius around the visitor's own position,
 * swapped in from the around answer; the page's own (the address's) is kept, to restore for "Ganz Deutschland".
 */
import { byId, hrefOf, setText, tell, type Island } from "./page.js";

/** Looked up when used: the island may run before the main block below the bar has been parsed. */
const main = (i: Island): HTMLElement | null => byId(i, "motorway-main");

/**
 * 2.4.6: the description above the main block links its rows (`a.mw-in`, #997) as the WHOLE road lists them; a radius's
 * block lists fewer, so a link whose row is gone is unlinked, and linked again when it is back: never a dead anchor.
 */
const relink = (i: Island): void => {
  for (const a of i.d_.querySelectorAll("a.mw-in")) {
    if (!i.links_.has(a)) i.links_.set(a, hrefOf(a));
    const href = i.links_.get(a) ?? "";
    if (!href.startsWith("#")) continue;
    if (byId(i, href.slice(1)) !== null) a.setAttribute("href", href);
    else a.removeAttribute("href");
  }
};
const put = (i: Island, html: string): void => {
  const el = main(i);
  if (el === null) return;
  i.plain_ ??= el.innerHTML;
  el.innerHTML = html;
  relink(i);
  // no fuel prices survive a swap: the page's own block may hold prices a click loaded long ago, with no loader behind them
  setText(el.querySelector(".motorway__fuelout"), "");
  tell(i, "vf:main");
};
/** The radius's main block, rendered by the server, in the page's place. */
export const swapMain = (i: Island, html: string): void => {
  put(i, html);
  i.swapped_ = true;
};
/** The page's own main block again: no position any more, or a radius that holds no junction. */
export const restoreMain = (i: Island): void => {
  if (!i.swapped_ || i.plain_ === null) return;
  put(i, i.plain_);
  i.swapped_ = false;
};
/** Whether the visitor's focus is in the main block: an ask of the page's own never pulls it from under it (review 2.3.8). */
export const isMainInUse = (i: Island): boolean => !!main(i)?.contains(i.d_.activeElement);

/**
 * #890 (owner 2026-10-21): the radius is the visitor's OWN position's only: a browser fix, or the area a click on "use
 * my location" kept. The page's radius script (MotorwayPlace.astro) shows or hides the control, the zoom and `?r=` on
 * `vf:pos`.
 */
export const setOwn = (i: Island, on: boolean): void => {
  i.own_ = on;
  if (i.road_) tell(i, "vf:pos", { on });
};
