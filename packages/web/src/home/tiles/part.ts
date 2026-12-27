/** What a tile may show of its part of the answer: decided here, printed by `frame.ts`. */
import type { RenderedState } from "@viafrei/design";
import type { Lang } from "../../site/pages.js";
import { isShownSource } from "../../site/source-list.js";
import type { GermanyNow, Outcome, PartBase } from "../germany-now.js";
import type { Attribution, NowSeen } from "../../shared/answer-meta.js";

/** What one render needs beyond the part: the answer's frame and the page. */
export type RenderContext = {
  readonly lang: Lang;
  readonly meta: GermanyNow["meta"];
  /** How long the site's cache has held the answer, in seconds; every age grows by it. */
  readonly heldS: number;
};

/** The moment the page is read: the answer's own, plus the time the cache held it. */
export const nowOf = (c: RenderContext): Date => new Date(Date.parse(c.meta.generatedAt) + c.heldS * 1000);

/** The part's seen, aged by the time the cache held the answer. */
export function aged(seen: NowSeen, heldS: number): NowSeen {
  if (seen.ageS === null || heldS <= 0) return seen;
  const ageS = seen.ageS + heldS;
  return { ...seen, ageS, stale: seen.stale || ageS > seen.staleAfterS };
}

/** The rendered state of an outcome: unavailable, timeout and withheld all show nothing. */
export function stateOf(outcome: Outcome, stale: boolean): RenderedState {
  if (outcome === "ok") return stale ? "stale" : "ok";
  return outcome === "empty" ? "empty" : "error";
}

/** The attribution of each family, in the order given; null when one is missing (then nothing may be shown). */
export function attributionsOf(c: RenderContext, families: readonly string[]): readonly Attribution[] | null {
  const out: Attribution[] = [];
  for (const f of new Set(families)) {
    const a = c.meta.attribution.find((x) => x.family === f);
    if (a === undefined) return null;
    out.push(a);
  }
  return out;
}

/**
 * Whether a source the tile may show did not answer. The API names in `missingSources` also the families it may not give
 * under their licence; those the source list says it does not show (`shown`), or that it does not list, are no failure.
 */
export const unanswered = (part: PartBase): boolean => part.missingSources.some(isShownSource);

type Figured = PartBase & { readonly figures?: unknown };
/** A part with its figures, the credit line of every source it names, and its age as the page is read. */
export type ShownPart<P extends Figured> = { readonly shows: true; readonly part: P & { readonly figures: NonNullable<P["figures"]> }; readonly credits: readonly Attribution[]; readonly seen: NowSeen };
type QuietOutcome = Exclude<Outcome, "ok">;
/** A part that shows nothing: why; `gap` where it is empty while a source did not answer, `uncredited` where a source it names has no credit line. */
type QuietPart = { readonly shows: false; readonly outcome: QuietOutcome; readonly seen: NowSeen | null; readonly gap: boolean; readonly uncredited: boolean };

const quiet = (outcome: QuietOutcome, seen: NowSeen | null, o: { readonly gap?: boolean; readonly uncredited?: boolean } = {}): QuietPart => ({ shows: false, outcome, seen, gap: false, uncredited: false, ...o });

/** What every tile judges first: a part that is not ok, has no figures, or names a source without a credit line shows nothing. */
export function judgePart<P extends Figured>(c: RenderContext, part: P | undefined): ShownPart<P> | QuietPart {
  if (part === undefined) return quiet("unavailable", null);
  const seen = aged(part.seen, c.heldS);
  if (part.outcome !== "ok") return quiet(part.outcome, seen, { gap: part.outcome === "empty" && unanswered(part) });
  if (part.figures === undefined) return quiet("unavailable", seen);
  const credits = attributionsOf(c, part.sources);
  if (credits === null) return quiet("unavailable", null, { uncredited: true });
  return { shows: true, part: part as ShownPart<P>["part"], credits, seen };
}
