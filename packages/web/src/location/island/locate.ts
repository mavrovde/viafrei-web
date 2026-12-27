/**
 * The visitor's position. It is read in two cases only (v2.0.10): after a click on "use my location", the one action
 * that may make the browser ask, and on a load of the home when the permission is ALREADY granted, which puts no
 * question and stores nothing. It is rounded to its ~500 m cell here, on the device; the exact position leaves this
 * file in one request alone, a click's object lookup (`spot`, #1171), in its body, and is stored nowhere.
 */
import { cellKey } from "../ladder.js";
import { spotIn, type Spot } from "./answer.js";
import { fallBack, load, ownShown, retire, settle } from "./cards.js";
import { showChips } from "./chips.js";
import { fixOf, isExact, isRough, judge, type Fix } from "./fix.js";
import { pageIn } from "./links.js";
import { keptNow, remember } from "./memory.js";
import { go, note, pathNow, post, say, setText, showKept, type Island } from "./page.js";
import { reveal, setPill } from "./pill.js";
import { openPage, setAddress } from "./address.js";
import { placeShown } from "./state.js";
import { noFix } from "./words.js";

type Position = { readonly coords: { readonly latitude: number; readonly longitude: number; readonly accuracy: number } };

/** One reading of the position: `click_` for the visitor's own. */
type Read = {
  readonly click_: boolean;
  /** Takes the reading for the caller: true once, and only while no newer choice overtook it. */
  readonly claim_: () => boolean;
};

/** #1171: is the visitor AT an object with a page? The one request with the exact position; no answer in time is none. */
const spot = (i: Island, f: Fix): Promise<Spot | null> =>
  new Promise((ok) => {
    i.w_.setTimeout(() => ok(null), i.cfg_.spotMs);
    post(i, "/fragment/spot", JSON.stringify({ lat: f.lat, lon: f.lon, acc: f.acc, lang: i.cfg_.lang })).then(
      (res) => ok(spotIn(res)),
      () => ok(null),
    );
  });

/** The browser gave no position (`code`: 1 blocked, 2 unavailable, 3 not in time). Nothing is stored. */
const failed = async (i: Island, r: Read, code: number): Promise<void> => {
  if (!r.claim_()) return;
  say(i, i.words_.noGeo);
  // written after the fallback, so it names what is shown
  if ((await fallBack(i)) && r.click_) note(i, noFix(i.words_, code, i.pillName_?.textContent || i.words_.germany));
};

/** The cards of the cell `at`; after a click the cell is remembered (owner 2026-10-12, v2.0.10). */
const loadCell = async (i: Island, r: Read, at: string): Promise<void> => {
  const ok = await load(i, at, "browser");
  if (ok === null) return;
  if (!ok) return void (await fallBack(i, at));
  if (r.click_) {
    const here = i.outside_ === null ? i.shown_ : null;
    // #1070: a position outside Germany is shown, never kept
    if (here !== null) remember(i, here, i.name_, "browser");
    showKept(i, here !== null);
    if (here !== null) {
      setAddress(i, here);
      showChips(i);
      if (i.rough_) note(i, i.words_.geoApprox);
    }
    // #863: on a place page the position's own page (or the home), never the old heading over new cards
    if (i.onPlace_) openPage(i, here);
  } else showKept(i, at === keptNow(i)?.at);
  settle(i);
};
/**
 * #1171: a click's precise fix: at one of our objects its page opens (the cell remembered, as for every click);
 * otherwise the cell's cards. #1186: the object found types what this click keeps.
 */
const loadFound = async (i: Island, r: Read, f: Fix): Promise<void> => {
  const at = cellKey(f.lat, f.lon);
  const ask = i.ask_;
  const s = await spot(i, f);
  if (ask !== i.ask_) return;
  i.found_ = s && { at, l: s.name_, ...pageIn(s.href_) };
  if (s === null || s.href_ === pathNow(i)) return loadCell(i, r, at);
  remember(i, at, s.name_, "browser");
  go(i, s.href_);
};
/** A fix read silently, on a standing permission: it replaces nothing it is not sure of (`judge`). */
const takeSilently = async (i: Island, r: Read, f: Fix): Promise<void> => {
  const v = judge(f, i.shown_, keptNow(i)?.at ?? null);
  i.rough_ = v.rough_;
  if (v.at_ === null) return void (await fallBack(i));
  if (!v.same_) return loadCell(i, r, v.at_);
  Object.assign(i, placeShown(v.at_, "browser"));
  setPill(i, i.name_, "browser");
  reveal(i);
  ownShown(i, v.at_);
  settle(i);
};

/** Reads the position: after a click, which is a choice like any other, fresh and precise; else (a standing permission) cheaply. */
export const locate = (i: Island, click_: boolean): void => {
  if (click_) retire(i);
  const mine = i.locate_;
  let open = true;
  const r: Read = {
    click_,
    claim_: () => {
      if (!open || mine !== i.locate_) return false;
      open = false;
      return true;
    },
  };
  if (click_) {
    note(i, null);
    setText(i.pillHow_, i.words_.locating);
    i.pill_.setAttribute("aria-busy", "true");
    // a prompt nobody answers never calls back (its timeout starts after the answer): no fix in time
    i.w_.setTimeout(() => void failed(i, r, 3), i.cfg_.giveUpMs);
  }
  const c = i.cfg_;
  const geo = i.w_.navigator.geolocation as Geolocation | undefined;
  if (!geo) return void failed(i, r, 2);
  geo.getCurrentPosition(
    (p: Position) => {
      if (!r.claim_()) return;
      const f = fixOf(p.coords);
      if (!click_) return void takeSilently(i, r, f);
      i.rough_ = isRough(f);
      void (isExact(f) && c.spot !== false ? loadFound(i, r, f) : loadCell(i, r, cellKey(f.lat, f.lon)));
    },
    (e) => void failed(i, r, Number((e as GeolocationPositionError | undefined)?.code)),
    click_ ? { enableHighAccuracy: true, maximumAge: 0, timeout: c.geoPreciseMs } : { enableHighAccuracy: false, maximumAge: c.geoMaxAgeMs, timeout: c.geoCoarseMs },
  );
};
