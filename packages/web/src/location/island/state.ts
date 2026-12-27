/**
 * What the page shows and what is under way, as plain data, and what each event makes of it. A change is a value (the
 * fields that move); the page object takes it over whole, so two parts never disagree about the place shown.
 *
 * A field that ends in an underscore is the island's own: the build shortens exactly those names
 * (`scripts/inline-min.ts`), never one that is stored, sent or read by another script.
 */
import type { IslandConfig } from "./config.js";
import type { Found, Kept, KeptPlace } from "./kept.js";

/** The place "Ganz Deutschland" goes back to; `how` "ip" for a guess, which is never kept. */
type Back = Pick<KeptPlace, "at" | "how" | "label">;

export type State = {
  /** The key of the place whose cards are shown; null for Germany. */
  shown_: string | null;
  /** The rung that won: "ip", "manual", "browser", "saved" or "none". */
  source_: string;
  /**
   * The place's own name, as remembered; on a motorway page the pill SHOWS it after the road ("A7 · Kassel"), but the
   * road is never part of what is stored (review 2.3.6, #890).
   */
  name_: string;
  /** The browser fix shown is coarse: the pill says "approximate", never "exact". */
  rough_: boolean;
  /** #1070: the last answer's position outside Germany ("border": the nearest German place's cards; "far": all of Germany); never remembered. */
  outside_: string | null;
  /** #1088: the place "Ganz Deutschland" can go back to: the last place shown, else the IP guess. */
  back_: Back | null;
  /** #890 (owner 2026-10-21): the place is the visitor's OWN position, the only one with a radius. */
  own_: boolean;
  /** A motorway page's main block is the radius's, not the page's own. */
  swapped_: boolean;
  /** #564: the home's automatic reload opened the page and nobody has touched it: nothing it does by itself asks for prices. */
  quiet_: boolean;
  /** The server's cards are held hidden until the remembered ones came. */
  pending_: boolean;
  settled_: boolean;
  /** #1158: the place page the last answer named (`place-slug`). */
  slug_: string | null;
  /** #1186: the object the last click found the visitor AT, with its type and its page. */
  found_: Found | null;
  /** 2.4.4: the number of the newest ask for cards; an answer to an older one changes nothing. */
  ask_: number;
  /** The number of the newest "use my location"; an answer to an older one changes nothing. */
  locate_: number;
};

type Server = IslandConfig["server"];
/** Whether the address or the page names the place (or Germany): nothing remembered and no position replaces it. */
export const isFixed = (s: Server["source"]): boolean => /page|chosen|germany/.test(s);

/** An address's or a page's place counts as chosen; the IP's is a guess. */
const howOf = (s: Server): string => (s.source === "ip" ? "ip" : "manual");

/** The state the server's page starts in; `name` is the pill's own text (a motorway's pill names its road first, so there it is the server's label). */
export const stateOf = (s: Server, name: string, quiet_: boolean): State => ({
  shown_: s.at,
  source_: /ip|page|chosen/.test(s.source) ? howOf(s) : "none",
  name_: name,
  rough_: false,
  outside_: null,
  // #1113: an address's or a page's place is kept as chosen when the visitor goes back to it; an IP guess is not kept
  back_: s.at !== null && s.label !== null ? { at: s.at, how: howOf(s), label: s.label } : null,
  own_: false,
  swapped_: false,
  quiet_,
  pending_: false,
  settled_: false,
  slug_: null,
  found_: null,
  ask_: 0,
  locate_: 0,
});

/** No place: "Ganz Deutschland", or an answer far outside Germany. */
export const noPlace = (): Partial<State> => ({ shown_: null, source_: "none" });
/** The cards of `at` are shown, found by `how`. */
export const placeShown = (at: string, how: string): Partial<State> => ({ shown_: at, source_: how });
/**
 * A later choice (a place, "Ganz Deutschland", "forget") retires every position answer still on its way: the last
 * thing the visitor chose wins (owner 2026-10-13, "I chose koln hbf, I want stay there").
 */
export const newChoice = (s: State): Partial<State> => ({ locate_: s.locate_ + 1, found_: null });
/**
 * The place "Ganz Deutschland" goes back to when it is chosen now; `kept` is the kept choice. While the place shown has
 * no name yet (its cards are still loading) it has the one it is known by, never another place's.
 */
export const backAfter = (s: State, kept: Kept | null): Back | null => {
  if (s.shown_ === null) return s.back_;
  const how = s.source_ === "saved" ? kept?.how : s.source_;
  return { at: s.shown_, how: how === "manual" || how === "browser" ? how : "ip", label: s.name_ || ([kept, s.back_].find((p) => p?.at === s.shown_)?.label ?? "") };
};

/** Where a page that names no place itself begins, by the order of the ladder. */
type Rung = "germany" | "fix" | "kept" | "server";
/**
 * A choice made by hand beats a fix; a fix is read only on a permission ALREADY given (v2.0.10: nothing here makes the
 * browser ask); a kept browser area beats the server's guess.
 */
export const rungOf = (permission: string, kept: { readonly how: string } | null): Rung =>
  kept?.how === "germany" ? "germany" : permission === "granted" && kept?.how !== "manual" ? "fix" : kept !== null ? "kept" : "server";
