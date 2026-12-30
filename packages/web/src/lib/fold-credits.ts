/**
 * The shell's own folds of EXAMPLES: the connect page's further questions and live cards, the home's moments. An example
 * crediting Tankerkönig never folds (data-steward FS5, #423: a price stands in view with its credit).
 */
const FUEL = new Set(["tankerkoenig", "tankerkoenig_hist"]);

/** Whether an example credited to these register ids may stand inside a fold (FS5). */
export function mayFold(ids: readonly string[]): boolean {
  return ids.every((id) => !FUEL.has(id));
}

/** #1179, #1182: how many examples of one list stand before its fold (the connect page's two lists, each domain of the examples page). */
export const EXAMPLES_OPEN = 3;
/**
 * The first `n` examples stand open, and so does every later one that may not fold (FS5), in its place; the rest
 * fold, in their order.
 */
export function splitFold<T>(items: readonly T[], n: number, idsOf: (x: T) => readonly string[]): { readonly open: readonly T[]; readonly folded: readonly T[] } {
  const open: T[] = [];
  const folded: T[] = [];
  items.forEach((x, i) => (i < n || !mayFold(idsOf(x)) ? open : folded).push(x));
  return { open, folded };
}
