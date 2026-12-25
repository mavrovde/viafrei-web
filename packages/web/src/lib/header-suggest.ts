/**
 * #1153: the header's ONE search suggests as you type, grouped by kind (owner 2026-11-03: "one dynamic search field"):
 * the site search's groups (`site-search.ts`, its kinds read from viafrei-api) — the places, districts, postcodes,
 * addresses and points of interest, each a place KEY or a place page the location island takes; the motorways, the
 * Bundes- and Landesstraßen (2.5.8), the stations, the junctions; and the site's pages and News entries. POST
 * `/fragment/suggest`, `{ q, lang }`; what was typed travels in the body, never in an address.
 *
 * The groups are ordered by their best match (exact, then prefix, then a word), the kinds' order breaking a tie
 * (`ranked`), so "A7" leads with the motorway, "Köln Hbf" with the station and "Köln" with the place. Each credit
 * line the answer owes is printed once.
 */
import type { Lang } from "../site/pages.js";
import { t } from "../i18n/index.js";
import { escQuoted as esc } from "../shared/html.js";
import { renderNone, renderResults, siteSearch, type Group, type Kind, type Results } from "./site-search.js";
import { SEARCH_SUGGEST_DEADLINE_MS, type ApiSearchOptions } from "../blocks/site-search.js";
import { SETTINGS } from "./settings.js";

/** The site search's kinds the header lists: every one (since the move to viafrei-api the places, areas and POIs are its own too). */
export const HEADER_SITE_KINDS: readonly Kind[] = ["motorway", "road", "place", "station", "exit", "area", "poi", "page", "news"];

const CREDIT = /<p\b[\s\S]*?<\/p>/g;

/** Each credit line once, in the order first met. */
export function oneCreditEach(...parts: readonly string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts)
    for (const m of p.matchAll(CREDIT)) {
      if (seen.has(m[0])) continue;
      seen.add(m[0]);
      out.push(m[0]);
    }
  return out.join("");
}

/**
 * #1111 AC 7 (2.5.8): how long the header's suggestions wait at most — a suggestion at p95 within 300 ms (the cap of
 * the search's own suggest deadline). The 2 s a tile may take is a page's deadline.
 */
export const HEADER_SUGGEST_TIMEOUT_MS = SETTINGS.headerSuggestTimeoutMs;

/**
 * The list as the header's results box shows it. Never nothing (2.5.8): a kind that did not answer is left out and
 * said ("some results not shown"), and when nothing answered the box says so in words — the route answers 200, never
 * a 502 for a query it accepted.
 */
export function mergeSuggest(lang: Lang, q: string, site: Results | null): string {
  const groups: Group[] = stationPlaceLines(site === null ? [] : site.groups.filter((g) => HEADER_SITE_KINDS.includes(g.kind)));
  const partial = site === null ? [] : site.partial.filter((k) => HEADER_SITE_KINDS.includes(k));
  if (groups.length === 0) {
    const said = site === null || partial.length > 0 ? `<p class="ss-partial">${esc(t(lang, "search.partial"))}</p>` : "";
    return renderNone(lang, q, site?.nearest ?? null).replace(/<\/div>$/, `${said}</div>`);
  }
  return renderResults(lang, q, { groups, partial, credits: oneCreditEach(site?.credits ?? "") }, { mode: "suggest" });
}

const STATION_POINT = / data-at="pt:[-\d.,]+" data-kind="station"/;
const ITEM = /<li class="place-sug[ "][\s\S]*?<\/li>/g;

/**
 * #1153 with #1158, as 0.11.7's header listed a station: its line in the stations' group is an ordinary link to its
 * page (followed: "Köln Hbf" opens the station page), and its point (`data-at`, `data-kind="station"`) rides in the
 * places' group (0.11.7's "Orte", the place list's station line), which the location island keeps as a station with
 * that page. The places' group keeps its own rank (its places' best), so a station named exactly leads with its page.
 */
function stationPlaceLines(groups: readonly Group[]): Group[] {
  const st = groups.find((g) => g.kind === "station");
  const lines = st === undefined ? [] : [...st.items.matchAll(ITEM)].map((m) => m[0]).filter((li) => STATION_POINT.test(li));
  if (st === undefined || lines.length === 0) return [...groups];
  const plain: Group = { ...st, items: st.items.replace(new RegExp(STATION_POINT.source, "g"), "") };
  const place = groups.find((g) => g.kind === "place");
  const withPoints: Group = place === undefined ? { kind: "place", best: 0, total: lines.length, items: lines.join("") } : { ...place, total: place.total + lines.length, items: place.items + lines.join("") };
  const out = groups.map((g) => (g === st ? plain : g === place ? withPoints : g));
  return place === undefined ? [...out, withPoints] : out;
}

/** The site search under the header's deadline. Null only for what is no question (fewer than 2 or more than 80 characters). */
export async function headerSuggest(lang: Lang, q: string, api: ApiSearchOptions): Promise<string | null> {
  const typed = q.trim();
  if (typed.length < 2 || typed.length > 80) return null;
  // #1158: a station line carries its point and kind, so the location island keeps it as a station with its page
  const s = await siteSearch(lang, typed, { mode: "suggest" }, { ...api, stationPoints: true, deadlineMs: Math.min(api.deadlineMs ?? SEARCH_SUGGEST_DEADLINE_MS, HEADER_SUGGEST_TIMEOUT_MS) });
  return mergeSuggest(lang, typed, s);
}
