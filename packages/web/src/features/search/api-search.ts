/**
 * The kinds read from viafrei-api, each within its own deadline and never waited for past it: a late kind is left out
 * of THAT answer and said ("some results not shown").
 */
import { readWithin } from "../../lib/failed-reads.js";
import type { Lang } from "../../site/pages.js";
import { creditsHtml } from "./credits.js";
import { attributed, type Group, type Results, shownOf, type SourcedHit } from "./hit.js";
import { findJunctions } from "./junctions.js";
import { type SearchAsk, type SearchedKind, SEARCHED_KINDS, wants } from "./kinds.js";
import { SEARCH_RESULTS_DEADLINE_MS, SEARCH_SUGGEST_DEADLINE_MS } from "./limits.js";
import { motorwayHits } from "./motorways.js";
import { findPlaces, PLACE_LIST_KINDS } from "./place-list.js";
import { parseSearchQuery, type SearchQuery } from "./query.js";
import { findRoads } from "./roads.js";
import { findStations, readStationPoints } from "./stations.js";
import { need, readHeldMotorways, type SearchApi } from "./store.js";

/** What a source found of its kinds, and those of them a part of it could not answer. */
type Found = Partial<Record<SearchedKind, readonly SourcedHit[]>> & { readonly missing?: readonly SearchedKind[] };
type Source = { readonly kinds: readonly SearchedKind[]; readonly find: () => Promise<Found> };

/** One source per read of the kinds an ask wants. The stations' points are asked here, first of all: they have the least time. */
function sourcesOf(lang: Lang, q: SearchQuery, ask: SearchAsk, o: SearchApi, ms: number): readonly Source[] {
  const points = wants(ask, "station") ? readStationPoints(lang, q, o, ms) : Promise.resolve(null);
  const all: readonly Source[] = [
    { kinds: ["motorway"], find: async () => ({ motorway: motorwayHits(lang, need(await readHeldMotorways(o.cache, false)), q) }) },
    { kinds: ["road"], find: async () => ({ road: await findRoads(lang, q.text, o) }) },
    { kinds: ["exit"], find: async () => ({ exit: await findJunctions(lang, q, o, ms) }) },
    { kinds: ["station"], find: async () => ({ station: await findStations(lang, q, o, points) }) },
    { kinds: PLACE_LIST_KINDS, find: () => findPlaces(lang, q, o, ms) },
  ];
  return all.filter((s) => s.kinds.some((k) => wants(ask, k)));
}

/** The deadline of a kind for an ask. */
export const deadlineOf = (ask: SearchAsk, o: SearchApi): number => o.deadlineMs ?? (ask.mode === "page" ? SEARCH_RESULTS_DEADLINE_MS : SEARCH_SUGGEST_DEADLINE_MS);

/** The kinds wanted, from what each source found (null: it failed or came too late); a kind that found nothing is absent. */
export function groupsOf(answers: readonly { readonly kinds: readonly SearchedKind[]; readonly found: Found | null }[], ask: SearchAsk): { readonly groups: readonly (Group & { readonly hits: readonly SourcedHit[] })[]; readonly partial: readonly SearchedKind[] } {
  const partial = new Set(answers.flatMap(({ kinds, found }) => (found === null ? kinds : (found.missing ?? []))).filter((k) => wants(ask, k)));
  const groups = answers.flatMap(({ kinds, found }) =>
    kinds
      .filter((k) => wants(ask, k))
      .flatMap((kind) => {
        const all = (found?.[kind] ?? []).filter(attributed);
        const hits = shownOf(all, ask);
        return hits.length === 0 ? [] : [{ kind, best: Math.max(...hits.map((h) => h.score)), total: all.length, hits }];
      }),
  );
  return { groups, partial: SEARCHED_KINDS.filter((k) => partial.has(k)) };
}

/** What viafrei-api finds for what was typed; null when it is no query (`parseSearchQuery`). */
export async function searchApi(lang: Lang, raw: string, ask: SearchAsk, o: SearchApi): Promise<Results | null> {
  const q = parseSearchQuery(raw);
  if (q === null) return null;
  const ms = deadlineOf(ask, o);
  const sources = sourcesOf(lang, q, ask, o, ms);
  const answers = await Promise.all(sources.map(async ({ kinds, find }) => ({ kinds, found: await readWithin(`search ${kinds.join(" ")}`, find(), ms) })));
  const { groups, partial } = groupsOf(answers, ask);
  return { groups, partial, credits: creditsHtml(lang, groups.flatMap((g) => g.hits)) };
}
