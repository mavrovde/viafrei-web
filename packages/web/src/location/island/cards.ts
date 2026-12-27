/**
 * The cards of a place: asked of this origin, checked, put into the page, and told. 2.4.4: the newest ask wins. Two can
 * be on their way (the first load, and a radius pressed before it answered); an answer that comes after a newer ask was
 * made swaps nothing and tells nothing. Without this the 25 km block answering late put itself back over the 5 km one
 * the visitor had chosen.
 */
import { isPlaceKey } from "../ladder.js";
import { askBody, isCards, nameIn, outsideIn } from "./answer.js";
import { keptNow } from "./memory.js";
import { isMainInUse, restoreMain, setOwn, swapMain } from "./motorway.js";
import { note, post, say, tell, type Island } from "./page.js";
import { loaded, reveal, setPill } from "./pill.js";
import { noPlace, placeShown } from "./state.js";

/** What an ask came to: shown; failed; or null, superseded by a newer ask, which owns the pill and the held cards: its caller does nothing. */
type Shown = boolean | null;

const done = (i: Island, ok: boolean): boolean => {
  i.slot_.classList.remove("is-updating");
  tell(i, "vf:loaded", { ok });
  return ok;
};
const fadeIn = (i: Island): void => {
  if (i.w_.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  i.slot_.classList.remove("is-new");
  void i.slot_.offsetWidth;
  i.slot_.classList.add("is-new");
};

/** No place is shown any more: the pill, the radius and the voice say so. */
export const nowGermany = (i: Island): void => {
  Object.assign(i, noPlace());
  setOwn(i, false);
  setPill(i, null, "none");
  say(i, i.words_.germany);
};
/** The cards (`own`: of the visitor's own position, asked at radius `radius`) in the page's place, the pill with them. */
const putCards = (i: Island, res: Response, html: string, at: string, how: string, own: boolean, radius: number): void => {
  i.slot_.innerHTML = html;
  if (i.road_) {
    // #890 (2.3.8): the page's main block, rendered by the server for the radius's stretch, rides in an inert
    // <template> after the block, so the stretch never enters the address (G5.3) and nothing is filtered here (M7)
    const next = i.slot_.querySelector("template#mw-main-next");
    if (next !== null && own) swapMain(i, next.innerHTML);
    // #901 review 2: also a radius that holds no junction shows the whole road's main block again
    else if (!own || i.slot_.querySelector("[data-mw-whole]") !== null) restoreMain(i);
    next?.remove();
    i.askedR_ = radius;
  }
  // whatever was held is replaced: shown before the filler is woken for the new cards
  reveal(i);
  tell(i, "vf:fill");
  fadeIn(i);
  const key = res.headers.get("place-key");
  Object.assign(i, placeShown(key ?? at, how));
  setOwn(i, own);
  note(i, null);
  // #1224 (2.5.22): the server's LOADING placeholder carries no key and no name; the page's filler asks again and names
  // the place (`vf:filled`), so the pill keeps its text and a pick its own
  if (!key) i.name_ = "";
  else {
    setPill(i, nameIn(res, "place-label"), how, key, i.slug_);
    say(i, loaded(i, i.name_));
  }
};

/**
 * Asks this origin for the cards of `at` and shows them; `how` is also what the server is told. `auto`: nobody asked
 * for it (nothing is swapped under the visitor's focus); `again`: the same place at another radius.
 */
export const load = async (i: Island, at: string, how: string, auto = false, again = false): Promise<Shown> => {
  if (!isPlaceKey(at)) return false;
  const mine = ++i.ask_;
  const superseded = (): boolean => mine !== i.ask_;
  // #1112: the cards on screen stay while the next ones load, marked as updating; never blanked
  i.slot_.classList.add("is-updating");
  // the visitor's own position: a fix, or a kept area a click on "use my location" made; a radius ask keeps what it is
  const own = again ? i.own_ : how === "browser" || (how === "saved" && keptNow(i)?.how === "browser");
  const radius = i.road_ && own ? i.road_.r : i.cfg_.rd;
  const failed = (): Shown => {
    if (superseded()) return null;
    say(i, i.words_.failed);
    return done(i, false);
  };
  try {
    const body = askBody(i.cfg_.lang, i.road_, { at_: at, signed_: i.signed_[at], how_: i.quiet_ ? "held" : how, charging_: i.charging_, own_: own, radius_: radius });
    // #1224: a server that did not answer is asked again (`lib/fragment-retry.ts`) while the slot keeps its loading
    // state; only once the waits are spent is it said as failed. A newer ask stops the asking.
    const res = (await i.retry_(i.w_, () => post(i, i.road_ ? "/fragment/motorway-around" : "/fragment/place", body), (_answer, unanswered) => !superseded() && unanswered, i.waits_, false)) as Response | null;
    if (superseded() || res?.status !== 200) return failed();
    const html = await res.text();
    if (superseded()) return null;
    if (!isCards(html)) return done(i, false);
    i.outside_ = outsideIn(res);
    if (i.outside_ === "far") {
      // its cards are all of Germany's
      i.slot_.innerHTML = html;
      reveal(i);
      note(i, null);
      nowGermany(i);
      return done(i, true);
    }
    i.slug_ = res.headers.get("place-slug");
    // nothing is swapped under the visitor's focus by an ask they did not make; the next radius change swaps both
    if (!(i.road_ && auto && isMainInUse(i))) putCards(i, res, html, at, how, own, radius);
    return done(i, true);
  } catch {
    return failed();
  }
};

/** The visitor's own position shown without a load: the block on screen is the radius's only if it was asked at that radius. */
export const ownShown = (i: Island): void => {
  setOwn(i, true);
  if (i.road_ && i.shown_ !== null && i.road_.r !== i.askedR_) void load(i, i.shown_, i.source_, true, true);
};
/** #890: the page's radius control changed the radius: the same place again, at the new one. */
export const setRadius = (i: Island, asked: unknown): void => {
  const r = Number(asked);
  if (!i.road_ || !(r >= i.cfg_.rMin && r <= i.cfg_.rMax)) return;
  i.road_.r = r;
  if (i.shown_ !== null && i.own_) void load(i, i.shown_, i.source_, false, true);
};
/** Which rung won, told once: to the consent script, which sends it only after consent and never with a place. */
export const settle = (i: Island): void => {
  if (i.settled_) return;
  i.settled_ = true;
  // #890 (2.3.8): the server's block came with the first HTML, its radius's main block did not: asked once now
  if (i.road_?.follow === true && !i.swapped_ && i.shown_ !== null && i.own_) void load(i, i.shown_, i.source_, true, true);
  // #890 (G5): a motorway page is measured, so it never says how its position was found
  if (i.road_) return;
  i.d_.documentElement.setAttribute("data-vf-location", i.source_);
  tell(i, "vf:location", { source: i.source_ });
};
