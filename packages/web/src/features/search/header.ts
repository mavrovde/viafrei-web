/**
 * #1153: the header's ONE search suggests as you type, grouped by kind (owner 2026-11-03: "one dynamic search field"):
 * POST `/fragment/suggest`, `{ q, lang }`; what was typed travels in the body, never in an address. The groups stand by
 * their best match, so "A7" leads with the motorway, "Köln Hbf" with the station and "Köln" with the place.
 */
import type { Lang } from "../../site/pages.js";
import { oneCreditEach } from "./credits.js";
import type { Group, Results } from "./hit.js";
import { missingIn } from "./kinds.js";
import { HEADER_SUGGEST_TIMEOUT_MS, SEARCH_SUGGEST_DEADLINE_MS } from "./limits.js";
import { renderNone, renderResults } from "./print.js";
import { siteSearch } from "./search.js";
import type { SearchApi } from "./store.js";

/**
 * #1153 with #1158: a station's line in the stations' group is an ordinary link to its page (followed: "Köln Hbf" opens
 * the station page), and its point rides in the places' group, which the location island keeps as a station with that
 * page. The places' group keeps its own rank (its places' best), so a station named exactly leads with its page.
 */
export function withStationPoints(groups: readonly Group[]): readonly Group[] {
  const pointed = groups.find((g) => g.kind === "station")?.hits.filter((h) => h.at !== undefined) ?? [];
  if (pointed.length === 0) return groups;
  const places = groups.find((g) => g.kind === "place") ?? { kind: "place", best: 0, total: 0, hits: [] };
  const withPoints: Group = { ...places, total: places.total + pointed.length, hits: [...places.hits, ...pointed] };
  const plain = groups.map((g) => (g.kind === "station" ? { ...g, hits: g.hits.map(({ at: _at, ...h }) => h) } : g.kind === "place" ? withPoints : g));
  return plain.includes(withPoints) ? plain : [...plain, withPoints];
}

/** The box's list. Never nothing (2.5.8): a kind that did not answer is left out and said, and so is an answer that found none; when no kind answered, it says that instead. `r` null: a text that is no query. */
export function headerHtml(lang: Lang, q: string, r: Results | null): string {
  if (r === null || r.groups.length === 0) return renderNone(lang, q, r?.nearest ?? null, missingIn(r?.partial ?? [], { mode: "suggest" }));
  return renderResults(lang, q, { ...r, groups: withStationPoints(r.groups), credits: oneCreditEach(r.credits) }, { mode: "suggest" });
}

/** The site search under the header's deadline. Null only for what is no question (fewer than 2 or more than 80 characters). */
export async function headerSuggest(lang: Lang, q: string, api: SearchApi): Promise<string | null> {
  const typed = q.trim();
  if (typed.length < 2 || typed.length > 80) return null;
  return headerHtml(lang, typed, await siteSearch(lang, typed, { mode: "suggest" }, { ...api, stationPoints: true, deadlineMs: Math.min(api.deadlineMs ?? SEARCH_SUGGEST_DEADLINE_MS, HEADER_SUGGEST_TIMEOUT_MS) }));
}
