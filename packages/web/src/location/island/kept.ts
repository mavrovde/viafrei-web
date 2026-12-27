/**
 * What this device keeps (`viafrei.place`, `viafrei.place.recent`) as values: which entry counts, how old one may be,
 * and what a choice writes. Nothing here reads or writes the storage (`memory.ts` does).
 */
import { isPlaceKey } from "../ladder.js";
import { isPage } from "./links.js";

/** A kept place: its key, its name, how it was found, the month it was last used, and (#1186) the page it was found at. */
export type KeptPlace = { readonly at: string; readonly label: string; readonly how: string; readonly m?: number; readonly k?: string | undefined; readonly p?: string | undefined };
/** #1113: "Ganz Deutschland" kept like a chosen place, with the place it goes back to. */
type KeptGermany = { readonly at: null; readonly label: string; readonly how: "germany"; readonly m?: number; readonly back?: unknown };
export type Kept = KeptPlace | KeptGermany;
/** A recent place; every field is checked as it is read back. */
export type Recent = { readonly at: string; readonly label: string; readonly m?: number; readonly k?: string; readonly p?: string };
/** What a place was picked as: its kind, and its page where it has one. */
export type Picked = { readonly k: string; readonly p?: string | null | undefined };
/** #1186: an object of ours the visitor stands at: the cell, its name, its kind and its page. */
export type Found = { readonly at: string; readonly l: string; readonly k?: string | undefined; readonly p?: string | undefined };

const isPlace = (v: unknown): v is KeptPlace => {
  const s = v as KeptPlace | null | undefined;
  return s != null && isPlaceKey(s.at) && typeof s.label === "string" && s.label.length <= 200 && (s.how === "browser" || s.how === "manual");
};
/** The kept choice, or null for an entry that does not count. */
export const keptFrom = (v: unknown): Kept | null => {
  const s = v as Kept | null;
  return (s !== null && s.how === "germany" && s.at === null) || isPlace(s) ? s : null;
};
/** #1113: the place a kept "Ganz Deutschland" goes back to, or null. */
export const backFrom = (s: KeptGermany): KeptPlace | null => (isPlace(s.back) ? { at: s.back.at, how: s.back.how, label: s.back.label } : null);

/** #706: an entry not used for this many months is deleted (data-steward L4). */
const KEEP_MONTHS = 12;
/** The month an entry is stamped with: months since year 0, UTC. No day, no time. */
export const monthOf = (ms: number): number => {
  const at = new Date(ms);
  return at.getUTCFullYear() * 12 + at.getUTCMonth();
};
/** An entry as a visit's start leaves it: undefined when expired, stamped with this month when it had no stamp, else itself. */
export const aged = <T>(e: T, month: number): T | undefined => {
  if (e === null || typeof e !== "object") return e;
  const { m } = e as { readonly m?: unknown };
  return typeof m !== "number" ? { ...e, m: month } : month - m >= KEEP_MONTHS ? undefined : e;
};

/** The entry a chosen or located place is kept as; #1186: a located one with the object it was found at. */
export const placeEntry = (at: string, label: string, how: string, m: number, found: Found | null): Kept =>
  ({ at, label, how, m, ...(how === "browser" && found?.at === at && found.l === label ? { k: found.k, p: found.p } : {}) });
/** The entry of "Ganz Deutschland", with the place it goes back to when that may be kept (an IP guess is no choice). */
export const germanyEntry = (back: unknown, m: number): Kept => ({ at: null, label: "", how: "germany", ...(isPlace(back) ? { back: { at: back.at, label: back.label, how: back.how } } : {}), m });

/** The recent places as they are stored: entries of any shape. */
export type Stored = readonly (Recent | null)[];
const valid = (kept: Stored): readonly Recent[] => kept.filter((r): r is Recent => r !== null && isPlaceKey(r.at));
/** #1112: the recent places as the bar shows them: at most five, each a key and a name. */
export const shownRecents = (kept: Stored): readonly Recent[] =>
  valid(kept)
    .filter((r) => typeof r.label === "string")
    .slice(0, 5);
/**
 * #1170: the recent places with one more at their head, at most five. #1158: with what it was picked as, so its chip
 * opens that page again; #1186: a located place as the object it was `found` at, any other point as a point.
 */
export const recentsWith = (kept: Stored, at: string, label: string, m: number, picked: Picked | null, found: Found | null): Stored =>
  [
    { at, label: found?.l || label, m, ...(picked?.k ? picked : found !== null ? { k: found.k, p: found.p } : /^pt:/.test(at) ? { k: "point" } : {}) } as Recent,
    ...valid(kept).filter((r) => r.at !== at),
  ].slice(0, 5);
/** #1158, #1186: a place's kind: as it was picked, when that is a kind we know, else by its key. */
export const kindOf = (at: string, k: unknown): string => (isPage(k, "x") || /^(?:poi|point|area)$/.test(k as string) ? (k as string) : /^poi:/.test(at) ? "poi" : /^pt:/.test(at) ? "point" : "area");
