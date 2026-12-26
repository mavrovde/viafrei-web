/** The credit lines the names of a search owe. */
import type { BlockRead } from "../../blocks/common.js";
import { offerOsmHtml } from "../../lib/answer-html.js";
import { creditBlocks } from "../../shared/credit-lines.js";
import type { Lang } from "../../site/pages.js";
import type { SourcedHit } from "./hit.js";

/** The families the hits of a read name, and those a derived row came from. */
export function familiesOf(hits: readonly SourcedHit[], read: BlockRead): { readonly named: ReadonlySet<string>; readonly derived: ReadonlySet<string> } {
  const own = hits.flatMap((h) => (h.read === read && h.family !== null ? [{ family: h.family, derived: h.derived === true }] : []));
  return { named: new Set(own.map((x) => x.family)), derived: new Set(own.filter((x) => x.derived).map((x) => x.family)) };
}

/** Per read, the attribution of each family its shown hits carry, and the § 4.6 offer of a share-alike source a derived row came from; each line once. */
export function creditsHtml(lang: Lang, hits: readonly SourcedHit[]): string {
  const reads = [...new Set(hits.flatMap((h) => h.read ?? []))];
  const lines = reads.flatMap((r) => {
    const { named, derived } = familiesOf(hits, r);
    const list = r.meta.attribution.filter((a) => named.has(a.family));
    const offers = list.flatMap((a) => (derived.has(a.family) && a.shareAlike && a.shareAlikeOffer !== null && /^https:\/\//u.test(a.shareAlikeOffer) ? [offerOsmHtml(lang, a.shareAlikeOffer)] : []));
    return [...creditBlocks({ lang, meta: r.meta }, list), ...offers];
  });
  return [...new Set(lines)].join("");
}

/** Each credit paragraph of a markup once, in the order first met. */
export const oneCreditEach = (html: string): string => [...new Set([...html.matchAll(/<p\b[\s\S]*?<\/p>/g)].map((m) => m[0]))].join("");
