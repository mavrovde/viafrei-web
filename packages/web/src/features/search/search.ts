/**
 * #1111: the site search: viafrei-api's kinds and the site's own, merged. What was typed is one person's: it goes to
 * the API in the request and nowhere else, not logged, not stored, not sent to analytics. The suggestions are POSTed;
 * only the results page carries `?q=`, because that is what Enter does.
 */
import type { Lang } from "../../site/pages.js";
import { isSearchQuery } from "../../site/search.js";
import { deadlineOf, searchApi } from "./api-search.js";
import type { Results } from "./hit.js";
import { type SearchAsk, SEARCHED_KINDS, wants } from "./kinds.js";
import { nearestNames } from "./nearest.js";
import { ownGroups } from "./own.js";
import type { SearchApi } from "./store.js";

const NOTHING: Results = { groups: [], partial: [], credits: "" };

/** Everything a query finds; null for what is no query. The API is asked only for a kind of its own. */
export async function siteSearch(lang: Lang, q: string, ask: SearchAsk, api: SearchApi): Promise<Results | null> {
  if (!isSearchQuery(q)) return null;
  const asksApi = SEARCHED_KINDS.some((k) => wants(ask, k));
  const found = (asksApi ? await searchApi(lang, q, ask, api) : null) ?? NOTHING;
  const groups = [...found.groups, ...ownGroups(lang, q, ask)];
  // nothing found and nothing left out: the names nearest what was typed, asked only now
  const nothing = asksApi && groups.length === 0 && found.partial.length === 0;
  return { ...found, groups, nearest: nothing ? await nearestNames(lang, q, api, deadlineOf(ask, api)) : null };
}
