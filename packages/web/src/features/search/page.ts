/**
 * #1111: what the search page shows for its address: `?q=` (2–60 characters), optionally `&kind=<kind>&page=<n>` (one
 * kind's page of 20). No query: the box alone. A query with nothing found: the empty state, never an empty page. A query
 * no kind of the API answered, with nothing of the site's own to show: the page says so under the code of a page nobody
 * can tell now (`codeOf`), as "nothing found" would be a claim. One kind that answered makes it a page.
 * While the server is busy (`overload/busy.ts`) an ask that would read the API reads nothing and is told the same, with the
 * measured time to come back after: an ask of the site's own pages or News alone is answered as always.
 */
import { t } from "../../i18n/index.js";
import { codeOf } from "../../lib/page-answer.js";
import { escQuoted } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { isSearchQuery, SEARCH_MAX } from "../../site/search.js";
import { logLine } from "../../lib/log.js";
import type { Busy } from "../../overload/busy.js";
import { isKind, missingIn, type SearchAsk, SEARCHED_KINDS, wants } from "./kinds.js";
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

type SearchPage = { readonly q: string; readonly html: string; readonly code?: ReturnType<typeof codeOf> };

export async function resolveSearchPage(lang: Lang, params: URLSearchParams, api: SearchApi, busyNow: () => Promise<Busy | null> = () => Promise.resolve(null)): Promise<SearchPage> {
  const q = (params.get("q") ?? "").trim().slice(0, SEARCH_MAX * 2);
  if (q === "") return { q, html: "" };
  const ask = pageAskOf(params);
  const busy = isSearchQuery(q) && SEARCHED_KINDS.some((k) => wants(ask, k)) ? await busyNow() : null;
  if (busy !== null) {
    logLine(40, { kind: "page_busy", key: "/:lang/search", ...busy }, "a search was not started: the server is busy");
    return { q, html: renderNone(lang, q, null, "all"), code: codeOf({ state: "untold", retryAfterS: busy.retryAfterS }) };
  }
  const r = await siteSearch(lang, q, ask, { ...api, deadlineMs: Math.min(api.deadlineMs ?? SEARCH_RESULTS_DEADLINE_MS, SEARCH_PAGE_TIMEOUT_MS) });
  if (r === null) return { q, html: `<p class="ss-hint">${escQuoted(t(lang, "search.hint"))}</p>` };
  if (r.groups.length > 0) return { q, html: renderResults(lang, q, r, ask) };
  const missing = missingIn(r.partial, ask);
  const html = renderNone(lang, q, r.nearest ?? null, missing);
  return missing === "all" ? { q, html, code: codeOf({ state: "untold" }) } : { q, html };
}
