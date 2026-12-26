/** What a search finds: a hit, the hits of a kind, the whole answer. As data: `print.ts` writes it. */
import type { BlockRead } from "../../blocks/common.js";
import type { Lang } from "../../site/pages.js";
import { type Kind, KINDS, type SearchAsk, type SearchedKind } from "./kinds.js";
import { RESULTS_PER_PAGE, SUGGEST_PER_KIND } from "./limits.js";
import type { MatchScore } from "./query.js";

export type Hit = {
  readonly kind: Kind;
  readonly name: string;
  /** What is said beside the name. */
  readonly where: readonly string[];
  readonly href: string;
  /** How well it matches: 3 the name is what was typed, 2 it begins with it, 1 a word of it does. */
  readonly score: number;
  /** A Gemeinde's second address: the home's cards at it. */
  readonly alt?: string;
  /** #1158: a station's point (`pt:<lat>,<lon>`), in the header's list only: the location island keeps the line as a station with its page. */
  readonly at?: string;
};

/** A hit of viafrei-api's, with what its credit needs. */
export type SourcedHit = Hit & {
  readonly kind: SearchedKind;
  readonly score: MatchScore;
  /** The family whose credit the hit's name carries; null for a name no source gave (a road's number). */
  readonly family: string | null;
  /** The read the hit came from. */
  readonly read: BlockRead | null;
  /**
   * The hit is a row computed from a share-alike database (a postcode's area, from OpenStreetMap's addresses): beside
   * it stands the ODbL § 4.6 offer its read's attribution gives (`shareAlikeOffer`), not only the credit line.
   */
  readonly derived?: true;
};

/** A kind that found something: the hits shown of `total`, and the best score of them. */
export type Group = { readonly kind: Kind; readonly best: number; readonly total: number; readonly hits: readonly Hit[] };

/** The names nearest what was typed, and the credit lines they owe. */
export type Nearest = { readonly names: readonly string[]; readonly credits: string };

export type Results = {
  readonly groups: readonly Group[];
  /** The kinds that did not answer in time: said, never waited for. */
  readonly partial: readonly Kind[];
  readonly credits: string;
  /** 2.5.8 (AC 4): only when the search found nothing and left nothing out. */
  readonly nearest?: Nearest | null;
};

/** The slice of a kind's hits an ask shows. */
export function shownOf<T>(hits: readonly T[], ask: SearchAsk): readonly T[] {
  if (ask.mode === "suggest") return hits.slice(0, SUGGEST_PER_KIND);
  const from = (Math.max(1, ask.page) - 1) * RESULTS_PER_PAGE;
  return hits.slice(from, from + RESULTS_PER_PAGE);
}

/** Every group, best first, the kinds' order breaking a tie. */
export const ranked = (groups: readonly Group[]): Group[] => [...groups].sort((a, b) => b.best - a.best || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));

/** One hit per address: the first kept. */
export function distinct<T extends Hit>(hits: readonly T[]): readonly T[] {
  const seen = new Set<string>();
  return hits.filter((h) => !seen.has(h.href) && seen.add(h.href));
}

/** The better match first, then by name. */
export const byScore = (a: Hit, b: Hit): number => b.score - a.score || a.name.localeCompare(b.name, "de");

/** The home at an addressable key (`?at=`), the place sheet's no-script target. */
export const homeAt = (lang: Lang, key: string): string => `/${lang}?at=${key}`;

/** Whether a hit may be named: its name's family carries its line in the answer it came from (a withheld family's does not). */
export const attributed = (h: SourcedHit): boolean => h.family === null || h.read === null || h.read.meta.attribution.some((a) => a.family === h.family);
