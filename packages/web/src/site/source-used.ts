/**
 * The source families the API itself credited in an answer this process read. Until the API says of a source whether it
 * may be shown (`shown` of `/v1/sources`), a source the site did not know is listed only once it stands here: a source
 * that is held back is credited by no answer, so it can never appear by accident (`source-list.ts`).
 */
const used = new Set<string>();
/** More families than the API could ever credit: the set stops growing here. */
const MOST = 5000;

/** Every answer's meta passes here (`shared/answer-meta.ts` `metaOf`). */
export function noteUsed(attribution: readonly { readonly family: string }[]): void {
  for (const a of attribution) if (!used.has(a.family) && used.size < MOST) used.add(a.family);
}
export const isUsed = (family: string): boolean => used.has(family);
/** Grows whenever a further family was credited. */
export const usedCount = (): number => used.size;
/** Forget them (tests: each starts from an empty process). */
export const clearUsed = (): void => used.clear();
