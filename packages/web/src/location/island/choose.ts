/**
 * What a choice in the bar does (#1112): a place, "Ganz Deutschland", the way back from it, the ★, "forget place". Each
 * is written on the click itself, and each retires the positions still on their way.
 */
import { openPage, placePage, setAddress } from "./address.js";
import { load, nowGermany } from "./cards.js";
import { chipsOf, keyOf, ownPlace, pickedAs, showChips, showStar } from "./chips.js";
import type { Picked } from "./kept.js";
import { pageIn, pageOf } from "./links.js";
import { addRecent, dropRecent, forget, keptNow, remember, rememberGermany } from "./memory.js";
import { restoreMain } from "./motorway.js";
import { byId, go, hrefOf, pathNow, say, setText, showKept, tell, type Island } from "./page.js";
import { loaded, reveal, setPill } from "./pill.js";
import { backAfter, newChoice, placeShown } from "./state.js";

/** Every choice begins so: no position still on its way counts any more. */
const choice = (i: Island): void => {
  Object.assign(i, newChoice(i));
  i.pill_.removeAttribute("aria-busy");
};
/** #1153: the header alone shows a place without its cards: the pill and the chips follow, nothing is loaded. */
export const putInHeader = (i: Island, at: string, label: string, how: string): void => {
  Object.assign(i, placeShown(at, how));
  setPill(i, label, how, at);
  say(i, loaded(i, label));
};

/** #1158: a town picked by its key keeps the page the answer named, so its chip opens that page. */
const withPage = (i: Island, at: string, picked: Picked | null): Picked | null =>
  picked?.k === "area" && /^(?:ags|slug):/.test(at) && pageOf(i.cfg_.lang, "place", i.slug_) !== null ? { k: "place", p: i.slug_ } : picked;

/** A place is chosen: its cards here, or (on a place page) its own page; `href` is its link where that alone names the page. */
const choose = async (i: Island, at: string, label: string, href: string | null, picked: Picked): Promise<void> => {
  choice(i);
  if (i.onPlace_) {
    // #892: the page's own place is picked by its page link (a `slug:` key) as often as by its key
    const here = pathNow(i);
    if (at === i.shown_ || (/\/place\//.test(here) && placePage(i, at, href) === here)) return;
    // remembered as on the home; nothing is swapped here
    remember(i, at, label, "manual", picked);
    openPage(i, at, href);
    return;
  }
  if (i.header_) {
    remember(i, at, label, "manual", picked);
    putInHeader(i, at, label, "manual");
  } else {
    if (!(await load(i, at, "manual"))) return;
    // remembered under the key it was picked by, with the full label its cards came back with, never only the town (v2.0.10)
    remember(i, at, i.name_ || label, "manual", withPage(i, at, picked));
  }
  showKept(i, true);
  setAddress(i, i.shown_ ?? at);
  showChips(i);
  // focus stays in the bar: on the chip of the place just chosen (now the first)
  if (!i.header_) chipsOf(i).find((c) => keyOf(c) === at)?.focus();
};

/** #1113, #1138: "Ganz Deutschland", the headline's radio: kept like a chosen place, with the place it goes back to. */
export const chooseGermany = (i: Island): void => {
  choice(i);
  reveal(i);
  i.back_ = backAfter(i, i.shown_ === null ? undefined : keptNow(i)?.how);
  rememberGermany(i);
  showKept(i, true);
  i.slot_.innerHTML = "";
  restoreMain(i);
  nowGermany(i);
  // #895: the motorway page's Ampel goes back to the whole road's (lib/motorway-ampel.ts)
  tell(i, "vf:cleared");
  setAddress(i, null);
  showChips(i);
};
/** #1088: the place radio: on "Ganz Deutschland" it goes back to its place; else it takes the visitor to the bar's search. */
export const choosePlace = async (i: Island): Promise<void> => {
  const b = i.back_;
  if (i.shown_ !== null || b === null || i.road_) {
    // #1190: told first, so a road page's folded bar shows the field before it is focused
    tell(i, "vf:search");
    i.input_?.focus();
    return;
  }
  choice(i);
  // #1113: an IP guess is no choice, so nothing is kept for it
  const guess = b.how === "ip";
  if (guess) forget(i, false);
  else remember(i, b.at, b.label, b.how);
  if (i.header_) putInHeader(i, b.at, b.label, "saved");
  else if (!(await load(i, b.at, guess ? "ip" : "saved"))) return;
  showKept(i, keptNow(i) !== null);
  setAddress(i, i.shown_ ?? b.at);
  showChips(i);
};

/** "Forget place" (the bar and the line under it): everything this device remembered, gone at once. */
export const forgetAll = (i: Island): void => {
  choice(i);
  forget(i, true);
  showChips(i);
  showKept(i, false);
  showStar(i);
  say(i, i.words_.germany);
};
/** The ★: one's own position joins the recent places (it stays the remembered choice, which follows the visitor), or a place page's place is chosen. */
export const makeMine = (i: Island): void => {
  const own = ownPlace(i);
  if (own !== null) {
    addRecent(i, own, i.name_);
    showChips(i);
    return;
  }
  // on the home the server's place is the IP guess, which is no choice (#1113): a ★ left standing there writes nothing
  const { at, label } = i.cfg_.server;
  if (!i.onPlace_ || at === null) return showStar(i);
  const name = label ?? i.held_.name_;
  choice(i);
  // #1158: kept with this page, so its chip opens it again
  remember(i, at, name, "manual", pickedAs(i, pathNow(i), at));
  // #1187: the pill then names it
  setPill(i, name, "saved", at);
  showKept(i, true);
  showChips(i);
};

/** A click in the bar: a chip's × drops it from the recent places; a chip or a suggestion is a place chosen. */
export const pick = (i: Island, e: Event): void => {
  const target = e.target as Element | null;
  const drop = target?.closest("button.chip__x");
  if (drop) {
    e.preventDefault();
    dropRecent(i, drop.getAttribute("value"));
    showChips(i);
    i.input_?.focus();
    return;
  }
  const a = target?.closest("a.place-opt");
  const at = a ? keyOf(a) : null;
  if (!a || at === null) return;
  i.signed_[at] = a.getAttribute("data-g") || undefined;
  e.preventDefault();
  const name = (a.querySelector(".place-opt__name") ?? a).textContent;
  const href = hrefOf(a);
  const picked = pickedAs(i, href, at, a.getAttribute("data-kind"));
  // #1158: a chip goes where its link goes: a station's or a town's page from anywhere, any target from a page that
  // shows no cards of its own; remembered first, so a position reaches the home through the stored place and never
  // through the address. On the home a target there changes the cards in place; a motorway page keeps every chip on its road.
  const leaves = href.startsWith("/") && href !== pathNow(i) + i.w_.location.search && (i.header_ || i.onPlace_ || pageIn(href) !== null);
  if (!i.road_ && leaves && i.list_?.contains(a)) {
    choice(i);
    remember(i, at, name, "manual", picked);
    go(i, href);
    return;
  }
  // #1158: a suggestion picked closes the list, which lies over the recent places under the field
  const hits = byId(i, "place-hresults");
  if (hits?.contains(a)) {
    hits.innerHTML = "";
    setText(byId(i, "place-hstatus"), "");
  }
  // this page's own chip: the key alone decides where a place page goes
  void choose(i, at, name, a.getAttribute("data-at") === null ? href || null : null, picked);
};
