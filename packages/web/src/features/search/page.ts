/**
 * #1111: what the search page shows for its address: `?q=` (2–60 characters), optionally `&kind=<kind>&page=<n>` (one
 * kind's page of 20). No query: the box alone. A query with nothing found: the empty state, never an empty page.
 */
import { t } from "../../i18n/index.js";
import { escQuoted } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { isSearchQuery, SEARCH_MAX } from "../../site/search.js";
import { isKind, type SearchAsk } from "./kinds.js";
import { SEARCH_PAGE_TIMEOUT_MS, SEARCH_RESULTS_DEADLINE_MS } from "./limits.js";
import { renderNone, renderResults } from "./print.js";
import { siteSearch } from "./search.js";
import type { SearchApi } from "./store.js";

/** The kind and the page an address asks; a malformed one is none, the first. */
export function pageAskOf(params: URLSearchParams): SearchAsk {
  const kind = params.get("kind") ?? "";
  const page = params.get("page") ?? "";
  return { mode: "page", kind: isKind(kind) ? kind : null, page: /^[1-9]\d{0,2}$/.test(page) ? Number(page) : 1 };
}

export async function resolveSearchPage(lang: Lang, params: URLSearchParams, api: SearchApi): Promise<{ readonly q: string; readonly html: string }> {
  const q = (params.get("q") ?? "").trim().slice(0, SEARCH_MAX * 2);
  if (q === "") return { q, html: "" };
  if (!isSearchQuery(q)) return { q, html: `<p class="ss-hint">${escQuoted(t(lang, "search.hint"))}</p>` };
  const ask = pageAskOf(params);
  const r = await siteSearch(lang, q, ask, { ...api, deadlineMs: Math.min(api.deadlineMs ?? SEARCH_RESULTS_DEADLINE_MS, SEARCH_PAGE_TIMEOUT_MS) });
  if (r !== null && r.groups.length > 0) return { q, html: renderResults(lang, q, r, ask) };
  return { q, html: renderNone(lang, q, r?.nearest ?? null, r !== null && r.partial.length > 0) };
}
