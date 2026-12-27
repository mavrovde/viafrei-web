/** The module of the mutation check's own test (`mutation-run-335.test.ts`): each decision here is there for one case of it. */
export const LIMIT = Math.min(3, 5);

const asked: string[] = [];

/** The first names in the alphabet, as many as the limit; a caller may be counted. */
export function firstNames(names: readonly string[], who?: string): string[] {
  if (who !== undefined) asked.push(who);
  return [...names].sort().slice(0, LIMIT);
}

export const askedBy = (): number => asked.length;

let open = 0;
/** What is not closed again keeps the next one out. */
export function enter(most: number): boolean {
  if (open >= most) return false;
  open += 1;
  try {
    return true;
  } finally {
    open -= 1;
  }
}

export function countDown(from: number): number {
  let left = from;
  while (left > 0) left -= 1;
  return left;
}

/** Read by no test. */
export const isLong = (name: string): boolean => name.length > 20;
