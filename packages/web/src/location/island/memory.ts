/**
 * What this device keeps, read and written. #1113: ONE write path of the visitor's choice, on the click itself
 * (`remember`); nothing else writes `viafrei.place` but "forget place", which deletes it. On load nothing is written
 * but the month an entry was last used (`tidy`, `touch`), and nothing is taken from an entry that does not hold its
 * shape (`kept.ts`).
 */
import { aged, germanyEntry, keptFrom, placeEntry, recentsWith, type Found, type Kept, type KeptPlace, type Picked, type Stored } from "./kept.js";
import { pageOf } from "./links.js";
import { pathNow, type Browser, type Island } from "./page.js";

const KEY = "viafrei.place";
const RECENT = "viafrei.place.recent";
/** The rule before v2.0.10 kept this without a click in the bar; deleted when present. */
const ASKED = "viafrei.place.asked";

const read = (w: Browser, key: string): unknown => {
  try {
    return JSON.parse(w.localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
/** Keeps `value`, or deletes the key when there is none; a browser that keeps nothing (private mode) is this visit only. */
const write = (w: Browser, key: string, value?: unknown): void => {
  try {
    if (value === undefined) w.localStorage.removeItem(key);
    else w.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* nothing is kept */
  }
};
/** Keeps a list of recent places; an empty one is no entry. */
const writeRecents = (w: Browser, list: readonly unknown[]): void => write(w, RECENT, list.length > 0 ? list : undefined);

const listIn = (v: unknown): Stored => (Array.isArray(v) ? (v as Stored) : []);

/** The start of a visit: leftovers of the old rule and expired entries go, an entry without a stamp gets this month's (#706). */
export const tidy = (w: Browser, month: number): void => {
  if (read(w, ASKED) !== null) write(w, ASKED);
  // written without a click, before v2.0.10
  if ((read(w, KEY) as { readonly how?: string } | null)?.how === "auto") write(w, KEY);
  const kept = read(w, KEY);
  const now = aged(kept, month);
  if (now !== kept) write(w, KEY, now);
  const list = listIn(read(w, RECENT));
  const fresh = list.map((r) => aged(r, month));
  if (fresh.some((r, n) => r !== list[n])) writeRecents(w, fresh.filter((r) => r !== undefined));
};
/** The kept choice begins a visit: it counts as used this month. */
export const touch = (i: Island, kept: Kept): void => {
  if (kept.m !== i.month_) write(i.w_, KEY, { ...kept, m: i.month_ });
};

export const keptNow = (i: Island): Kept | null => keptFrom(read(i.w_, KEY));
/** The recent places as stored; anything that is no list holds none. */
export const recents = (i: Island): Stored => listIn(read(i.w_, RECENT));
export const dropRecent = (i: Island, at: string | null): void => writeRecents(i.w_, recents(i).filter((r) => r !== null && r.at !== at));

/**
 * #1186: the object a located place is AT: the one this click found, or the remembered position's while its own page is
 * shown (the click opened it); else null.
 */
export const foundAt = (i: Island, at: string): Found | null => {
  if (i.found_?.at === at && i.found_.k) return i.found_;
  const s = keptNow(i) as KeptPlace | null;
  return s?.how === "browser" && s.at === at && pageOf(i.cfg_.lang, s.k, s.p) === pathNow(i) ? { ...s, l: s.label } : null;
};
/** #1170: one entry at the head of the recent places ("my places"); written on a click only. */
export const addRecent = (i: Island, at: string, label: string, picked: Picked | null = null): void =>
  write(i.w_, RECENT, recentsWith(recents(i), at, label, i.month_, picked, picked?.k ? null : foundAt(i, at)));
/** Keeps the visitor's choice of a place; one made by hand joins the recent places too. */
export const remember = (i: Island, at: string, label: string, how: string, picked: Picked | null = null): void => {
  write(i.w_, KEY, placeEntry(at, label, how, i.month_, i.found_));
  if (how === "manual") addRecent(i, at, label, picked);
};
/** Keeps "Ganz Deutschland", with the place it goes back to; the recent places stay. */
export const rememberGermany = (i: Island): void => write(i.w_, KEY, germanyEntry(i.back_, i.month_));
/** Forgets the choice; with `all`, the recent places too ("forget place"). */
export const forget = (i: Island, all: boolean): void => {
  write(i.w_, KEY);
  if (all) write(i.w_, RECENT);
};
