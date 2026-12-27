/**
 * The place bar's pill: which place it names, how that was found, and where it leads; and the hold that keeps the
 * server's cards hidden until the remembered ones are there.
 */
import { isPlaceKey } from "../ladder.js";
import type { KeptPlace } from "./kept.js";
import { placeHref } from "./links.js";
import { keptNow } from "./memory.js";
import { setText, tell, type Island } from "./page.js";
import { fillIn, foundBy, pillName } from "./words.js";

/** THE link of a place on this page. #1112: the page that shows a key from `?at=` is this one, except a place page, which IS its place: there, the home. */
export const linkOf = (i: Island, at: string | null | undefined, slug: string | null): string => placeHref(i.cfg_.lang, !!i.road_, i.onPlace_ ? `/${i.cfg_.lang}` : i.base_, at, slug);

/**
 * Names `named` in the pill, found by `how`; null is no place. #1143: the link names the place the text names. `at`
 * undefined: the same place renamed (or found another way), so the link stays; anything else moves it with the text.
 *
 * #1198, THE rule of the pill's name: the place the visitor chose is named as they chose it (the remembered choice's
 * label), whatever name an answer gave its cards: a motorway's "around you" names its stretch by the nearest
 * junction's town ("A5 · Butzbach" for a remembered Alsdorf). Every name passes here. A position ("use my location")
 * is no choice: its answer names it.
 * Naming it ends "locating".
 */
export const setPill = (i: Island, named: string | null, how: string, at?: string | null, slug: string | null = null): void => {
  const kept = keptNow(i);
  const label = kept?.how === "manual" && kept.at === at ? kept.label : named;
  const words = i.words_;
  i.name_ = label ?? "";
  i.pill_.removeAttribute("aria-busy");
  if (label === null || at !== undefined) i.pill_.setAttribute("href", label === null ? i.base_ : linkOf(i, at, slug));
  setText(i.pillName_, pillName(label, i.road_?.road, i.back_?.label, words.choose));
  setText(i.pillHow_, label === null ? words.choose : how === "browser" && i.rough_ ? words.rough : (foundBy(words, how, kept?.how) ?? ""));
  // #1088: the headline (`lib/place-head.ts`) follows: which radio is on, the source line, "aktualisiert für"
  tell(i, "vf:place", { label, how, outside: i.outside_ });
};
/** The line that says which place's cards are there now. */
export const loaded = (i: Island, label: string): string => fillIn(i.words_.loaded, "place", label);

/** Shows what is held, whatever it is by now. */
export const reveal = (i: Island): void => {
  i.pending_ = false;
  i.slot_.removeAttribute("data-pending");
  i.slot_.removeAttribute("aria-busy");
};
/** Ends the hold with the server's cards: the pill says again what it said before (or what the filler named since). */
export const unhold = (i: Island): void => {
  if (!i.pending_) return;
  setText(i.pillName_, i.held_.text_);
  i.name_ = i.held_.name_;
  setText(i.pillHow_, i.held_.how_);
  i.pill_.removeAttribute("aria-busy");
  i.pill_.setAttribute("href", i.held_.href_);
  reveal(i);
  tell(i, "vf:place", { label: i.shown_ === null ? null : i.held_.name_, how: i.source_, outside: i.outside_ });
};
/**
 * Holds the server's cards before the first paint (owner 2026-10-12: a swap from the IP's place to the remembered one
 * "is visible and looks ugly"), at most `holdMs`; the pill names the kept
 * place at once.
 */
export const hold = (i: Island, kept: KeptPlace): void => {
  i.pending_ = true;
  // armed first, so nothing below can leave the slot hidden for good
  i.w_.setTimeout(() => unhold(i), i.cfg_.holdMs);
  i.slot_.setAttribute("data-pending", "");
  i.slot_.setAttribute("aria-busy", "true");
  setPill(i, kept.label, "saved", kept.at);
};

/** The filler filled the place cards (`vf:filled`, lib/fill.ts): the pill names the place now, or will once the hold ends. */
export const filled = (i: Island, d: { readonly id?: unknown; readonly label?: unknown; readonly key?: unknown; readonly slug?: unknown } | null): void => {
  if (d?.id !== "place-cards" || typeof d.label !== "string" || !d.label) return;
  const at = isPlaceKey(d.key) ? d.key : null;
  const slug = typeof d.slug === "string" ? d.slug : null;
  if (at !== null) i.shown_ = at;
  // #1187: on a place's own page the pill is the visitor's place (or none), never the page's: its late cards rename nothing
  if (i.onPlace_) return;
  if (!i.pending_) return setPill(i, d.label, i.source_, at, slug);
  const h = i.held_;
  h.text_ = h.name_ = d.label;
  h.how_ = foundBy(i.words_, i.source_, keptNow(i)?.how) ?? h.how_;
  h.href_ = linkOf(i, at, slug);
};
