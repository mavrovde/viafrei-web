/** A search's answer as markup: the box's list and the search page's groups, every word in the visitor's language. */
import { t } from "../../i18n/index.js";
import { PLACE_KEY_SCOPE, signedAsk } from "../../lib/fragment-ask.js";
import { escQuoted } from "../../shared/html.js";
import { type Lang, pathFor } from "../../site/pages.js";
import { searchPath } from "../../site/search.js";
import { type Group, type Hit, type Nearest, ranked, type Results } from "./hit.js";
import { isSearchedKind, type Kind, type missingIn, type SearchAsk } from "./kinds.js";
import { RESULTS_PER_PAGE } from "./limits.js";

/** A station's point, which the location island takes; it is the server's, so it carries the server's signature and the island asks it as it is (`lib/fragment-ask.ts`). */
function pointAttrs(h: Hit): string {
  if (h.at === undefined) return "";
  const signed = h.at.startsWith("pt:") ? signedAsk(PLACE_KEY_SCOPE, [h.at]).g : undefined;
  return ` data-at="${escQuoted(h.at)}" data-kind="${h.kind}"${signed === undefined ? "" : ` data-g="${signed}"`}`;
}

/** One hit. What the API names is a proper name; the site's own pages and entries are named in the page's language. */
export function itemHtml(lang: Lang, h: Hit): string {
  const proper = isSearchedKind(h.kind);
  const words = h.where.filter((x) => x.trim() !== "").map((x) => escQuoted(x)).join(", ");
  const where = words === "" ? "" : ` <span class="place-opt__where">· ${proper ? `<span translate="no">${words}</span>` : words}</span>`;
  const alt = h.alt === undefined ? "" : ` <a class="ss-alt" href="${escQuoted(h.alt)}">${escQuoted(t(lang, "search.alt"))}</a>`;
  return `<li class="place-sug place-sug--${h.kind}"><a class="place-opt" href="${escQuoted(h.href)}"${pointAttrs(h)}><span class="place-opt__name"${proper ? ' translate="no"' : ""}>${escQuoted(h.name)}</span>${where}</a>${alt}</li>`;
}

const listHtml = (lang: Lang, hits: readonly Hit[]): string => `<ul class="place-suggest__list">${hits.map((h) => itemHtml(lang, h)).join("")}</ul>`;
const partialHtml = (lang: Lang): string => `<p class="ss-partial">${escQuoted(t(lang, "search.partial"))}</p>`;
const moreHtml = (href: string, words: string): string => `<p class="ss-more"><a href="${escQuoted(href)}">${escQuoted(words)}</a></p>`;

/** The search page's address for a query, one kind and a page of it. */
export function searchHref(lang: Lang, q: string, kind: Kind | null = null, page = 1): string {
  const u = new URLSearchParams({ q: q.trim() });
  if (kind !== null) u.set("kind", kind);
  if (page > 1) u.set("page", String(page));
  return `${searchPath(lang)}?${u.toString()}`;
}

/** The pages of a kind: the one before, where one is, the one after. */
function pagerHtml(lang: Lang, q: string, g: Group, page: number): string {
  const pages = Math.max(1, Math.ceil(g.total / RESULTS_PER_PAGE));
  const link = (rel: "prev" | "next", to: number): string => `<a rel="${rel}" href="${escQuoted(searchHref(lang, q, g.kind, to))}">${escQuoted(t(lang, `search.${rel}`))}</a>`;
  const parts = [...(page > 1 ? [link("prev", page - 1)] : []), `<span>${escQuoted(t(lang, "search.pageOf", { page: String(page), pages: String(pages) }))}</span>`, ...(page < pages ? [link("next", page + 1)] : [])];
  return `<nav class="ss-pager" aria-label="${escQuoted(t(lang, "search.pager"))}">${parts.join(" ")}</nav>`;
}

function groupHtml(lang: Lang, q: string, g: Group, ask: SearchAsk): string {
  const h = ask.mode === "suggest" ? "h3" : "h2";
  const head = `<${h} class="ss-group__head">${escQuoted(t(lang, `search.kind.${g.kind}`))}${g.total > 1 ? ` <span class="ss-group__n">(${String(g.total)})</span>` : ""}</${h}>`;
  let more = "";
  if (ask.mode === "page" && ask.kind === null && g.total > RESULTS_PER_PAGE) more = moreHtml(searchHref(lang, q, g.kind), t(lang, "search.showAll"));
  if (ask.mode === "page" && ask.kind === g.kind) more = pagerHtml(lang, q, g, ask.page);
  return `<section class="ss-group ss-group--${g.kind}">${head}${listHtml(lang, g.hits)}${more}</section>`;
}

/** The results: the box's list, or the search page's groups. */
export function renderResults(lang: Lang, q: string, r: Results, ask: SearchAsk): string {
  const groups = ranked(r.groups).map((g) => groupHtml(lang, q, g, ask));
  const all = ask.mode === "suggest" && groups.length > 0 ? moreHtml(searchHref(lang, q), t(lang, "search.allResults")) : "";
  return `<div class="place-suggest site-results">${groups.join("")}${r.partial.length === 0 ? "" : partialHtml(lang)}${all}${r.credits}</div>`;
}

/**
 * The empty state: said in words, with the nearest names (each a search for it), the motorway index and, when a kind did
 * not answer (`missing: "some"`), that some are missing. `"all"`: no kind answered, so nothing is claimed of the query.
 */
export function renderNone(lang: Lang, q: string, nearest: Nearest | null, missing: ReturnType<typeof missingIn> = "none"): string {
  const near = nearest === null ? "" : `<p>${escQuoted(t(lang, "search.nearest"))}</p>${listHtml(lang, nearest.names.map((name) => ({ kind: "exit", name, where: [], href: searchHref(lang, name), score: 0 })))}`;
  const index = `<p><a href="${escQuoted(pathFor("motorways", lang))}">${escQuoted(t(lang, "search.motorwayIndex"))}</a></p>`;
  return `<div class="place-suggest site-results ss-none"><p class="ss-none__say">${escQuoted(missing === "all" ? t(lang, "search.unavailable") : t(lang, "search.none", { q: q.trim() }))}</p>${near}${index}${nearest?.credits ?? ""}${missing === "some" ? partialHtml(lang) : ""}</div>`;
}
