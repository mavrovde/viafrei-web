/** What the cards of a motorway page share: the old sources' lines, and a copy line with a name in it. */
import { type BlockRead, staleSourcesHtml } from "../../blocks/common.js";
import { fillHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";

/** The old sources' lines of a card without a credits foot of its own (the page's foot credits it): `families`' of the answer, or all. */
export const staleOf = (lang: Lang, r: BlockRead, families: ReadonlySet<string | null | undefined> | null = null): string => staleSourcesHtml(lang, r, r.meta.attribution.filter((a) => families === null || families.has(a.family)));

/** A copy line with one slot `{key}` filled by markup (a name), the rest escaped as text. */
export function withHtml(text: string, vars: Readonly<Record<string, string | number>>, key: string, html: string): string {
  return fillHtml(text, { [key]: html }, vars);
}
