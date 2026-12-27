/** Where a choice leads: another page, or this page's own address changed in place. */
import { pageIn, queryAfter, slugPage } from "./links.js";
import { go, setQuery, type Island } from "./page.js";

/** #892: the page of a place: its own link when that is a place page, its slug's, else the home. */
export const placePage = (i: Island, at: string | null, href: string | null): string => (pageIn(href ?? "")?.k === "place" ? String(href) : (slugPage(i.cfg_.lang, at) ?? `/${i.cfg_.lang}`));
/**
 * #863: a place page IS its place: its address, heading, title and canonical all name it. Another place chosen there is
 * that place's own page (a navigation, so Back returns to this one); a point without a page is the home, which shows
 * what was just remembered. Swapping the cards alone left a page headed by the old place.
 */
export const openPage = (i: Island, at: string | null, href: string | null): void => go(i, placePage(i, at, href));
/** #1112: the address follows a choice made in the bar (`queryAfter`): a reload shows it, Back leaves the page. */
export const setAddress = (i: Island, at: string | null): void => {
  if (!i.onPlace_ && !i.header_) setQuery(i.w_, queryAfter(i.w_.location.search, at));
};
