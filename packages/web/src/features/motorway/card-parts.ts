/** The old sources' lines, which the cards of a motorway page share. */
import { type BlockRead, staleSourcesHtml } from "../../blocks/common.js";
import type { Lang } from "../../site/pages.js";

/** The old sources' lines of a card without a credits foot of its own (the page's foot credits it): `families`' of the answer, or all. */
export const staleOf = (lang: Lang, r: BlockRead, families: ReadonlySet<string | null | undefined> | null = null): string => staleSourcesHtml(lang, r, r.meta.attribution.filter((a) => families === null || families.has(a.family)));
