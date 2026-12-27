/**
 * The addresses the island reads and writes, as values: which page a kind of place has, which place a link names, and
 * what the page's own query carries on.
 */
import { CHARGING_PAIR } from "../../lib/charging-pair.js";
import { isPlaceKey } from "../ladder.js";

/** #1186: a kind of place and its page (`<kind>/<p>`), as a kept entry stores them. */
type PageRef = { readonly k: string; readonly p: string };

const PAGE = /^(?:station|place|fuel|charging|autobahn|road)(?:\/[a-z0-9][a-z0-9-]*){1,3}$/;
/** #1186: whether a kind has pages of its own and `p` is one: the one rule every entry is read by. */
export const isPage = (k: unknown, p: unknown): p is string => typeof p === "string" && p.length <= 90 && PAGE.test(`${String(k)}/${p}`);
/** The address of a kind's page, or null. */
export const pageOf = (lang: string, k: unknown, p: unknown): string | null => (isPage(k, p) ? `/${lang}/${String(k)}/${encodeURI(p)}` : null);
/** #1186: the kind and the page a path names (`/de/station/x`: station, x), or null. */
export const pageIn = (path: string): PageRef | null => {
  const m = /^\/[a-z]{2}\/([a-z]+)\/(.+)$/.exec(path);
  return m !== null && isPage(m[1], m[2]) ? { k: m[1] ?? "", p: m[2] } : null;
};
/** The place page a `slug:` key names, or null. */
export const slugPage = (lang: string, at: string | null | undefined): string | null => pageOf(lang, "place", /^slug:(.+)$/.exec(at ?? "")?.[1]);

/**
 * #1143, #1112: THE link of a place, the pill's and every recent chip's, so a chip works without JavaScript too: the
 * place's own page when it has one (a slug), `base` with `?at=` for another addressable key, else `base` itself (a
 * position never stands in an address). A motorway page (`road`) keeps every place on its road.
 */
export const placeHref = (lang: string, road: boolean, base: string, at: string | null | undefined, slug: string | null): string =>
  (road ? null : (pageOf(lang, "place", slug) ?? slugPage(lang, at))) ?? (isPlaceKey(at) && !/^pt:/.test(at) ? `${base}?at=${encodeURI(at)}` : base);

/** The key a link names, or null: a point (`#pt:…`), a remembered place's no-script target (`…?at=…`) or a place page's slug (#892). */
export const keyIn = (href: string): string | null => {
  for (const named of [/^#((?!slug:).+)$/, /[?&]at=((?!pt:|slug:)[^&]+)$/]) {
    const at = named.exec(href)?.[1];
    if (isPlaceKey(at)) return at;
  }
  const slug = /\/place\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(href)?.[1];
  return !slug || /\d{5}/.test(slug) ? null : `slug:${slug}`;
};

const pairs = (search: string): string[] => search.replace(/^\?/, "").split("&");
const queryOf = (kept: readonly string[]): string => (kept.join("&") && `?${kept.join("&")}`);

/** Whether the home's automatic reload opened the page (`?r=auto`, site/pages.ts HOME_REFRESH_URL). */
export const isAutomatic = (search: string): boolean => /(?:^\?|&)r=auto(?:&|$)/.test(search);
/** The query without the automatic reload's mark. */
export const withoutAutomatic = (search: string): string => queryOf(pairs(search).filter((p) => p !== "r=auto"));
/**
 * #1112: the query after a choice in the bar: `?at=` for a key that may stand in one, `?scope=de` for Germany (null),
 * neither for a position (a point never enters an address).
 */
export const queryAfter = (search: string, at: string | null): string => {
  const kept = pairs(search).filter((p) => p && !/^(?:at|scope)=/.test(p));
  if (at === null) kept.push("scope=de");
  else if (/^(?:ags|slug|dst|plz|poi):/.test(at)) kept.push(`at=${at}`);
  return queryOf(kept);
};
/** #1081: the charging filter of the address (`ev_*`): it rides with every ask, so the cards swapped in stay filtered. */
export const chargingIn = (search: string): string => pairs(search).filter((p) => CHARGING_PAIR.test(p)).slice(0, 64).join("&");
