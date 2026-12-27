/** The kinds of things the site search finds, and what a search asks for. */

/** The kinds read from viafrei-api, in the order a tie is broken by. */
export const SEARCHED_KINDS = ["motorway", "road", "place", "station", "exit", "area", "poi"] as const;
export type SearchedKind = (typeof SEARCHED_KINDS)[number];
/** Every kind: those and the site's own, its pages and its News entries. */
export const KINDS = [...SEARCHED_KINDS, "page", "news"] as const;
export type Kind = (typeof KINDS)[number];
export const isKind = (k: string): k is Kind => (KINDS as readonly string[]).includes(k);
export const isSearchedKind = (k: Kind): k is SearchedKind => (SEARCHED_KINDS as readonly Kind[]).includes(k);

/** What is asked: a box's suggestions, or a results page: a page of one kind, or (null) the first of every kind. */
export type SearchAsk = { readonly mode: "suggest" } | { readonly mode: "page"; readonly kind: Kind | null; readonly page: number };

export const wants = (ask: SearchAsk, k: Kind): boolean => ask.mode === "suggest" || ask.kind === null || ask.kind === k;
