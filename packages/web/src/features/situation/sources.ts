/** Who states a situation. */
import type { Situation } from "./situation.js";

/** Every family that states a situation: its own, then those the API listed it once with (`alsoFrom`). */
export const familiesOfSituation = (s: Pick<Situation, "sourceFamily" | "alsoFrom">): readonly string[] =>
  [...new Set([s.sourceFamily, ...(Array.isArray(s.alsoFrom) ? s.alsoFrom.filter((f): f is string => typeof f === "string") : [])])];

/** The names of every source that states a situation, each once (`EntryInput.sources`). */
export const sourcesOfSituation = (attribution: Parameters<typeof sourceNames>[0], s: Pick<Situation, "sourceFamily" | "alsoFrom">): readonly string[] =>
  [...new Set(familiesOfSituation(s).flatMap((f) => sourceNames(attribution, f)))];

/** The publisher names of a family's credit lines: each attribution's title, before its ": " (the main app's `sourceTitle`). */
export function sourceNames(attribution: readonly { readonly family: string; readonly text: string }[], family: string): string[] {
  const titles = attribution.filter((a) => a.family === family).map((a) => {
    const i = a.text.indexOf(": ");
    return i > 0 ? a.text.slice(0, i) : a.text;
  });
  return [...new Set(titles)];
}
