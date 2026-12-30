/** The today strip's facts: one number in one sentence each. */
import { overviewOf, unsaidOf } from "../../lib/sources-line.js";
import { esc } from "@viafrei/design";
import { landName } from "../../shared/lands.js";
import { tileCredits } from "../../shared/credit-lines.js";
import { tt } from "../copy.js";
import type { NowFacts, Outcome } from "../germany-now.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { pill, sourceUrlsOf, stateNote, type Rendered } from "./frame.js";
import { aged, attributionsOf, stateOf } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { intl } from "../../shared/moments.js";
import { percent } from "./words.js";

/** The today strip's facts, in the order the home shows them. */
type HomeFactId = "roads" | "punctuality" | "charging" | "lorry";

type FactPart = NowFacts[HomeFactId];

/** What a fact shows: unavailable without figures or without a credit line it can print, else the part's outcome. */
function factOutcome(c: RenderContext, part: FactPart): { readonly shown: Outcome; readonly credits: readonly Attribution[] | null } {
  const outcome: Outcome = part === undefined || (part.outcome === "ok" && part.figures === undefined) ? "unavailable" : part.outcome;
  const credits = part === undefined || outcome === "unavailable" ? null : attributionsOf(c, part.sources);
  return { shown: credits === null && outcome === "ok" ? "unavailable" : outcome, credits };
}

type FactFigures = NonNullable<NonNullable<FactPart>["figures"]>;
/** The fact's figure ("—" without one, a percentage for punctuality) and its sentence. */
function factWords(c: RenderContext, id: HomeFactId, f: FactFigures | undefined): { readonly figure: string; readonly sentence: string } {
  if (id !== "punctuality") return { figure: f === undefined ? "—" : intl(c.lang, f.figure), sentence: tt(c.lang, `fact.${id}`) };
  return { figure: f === undefined ? "—" : percent(f.figure), sentence: tt(c.lang, "fact.punctuality", { land: f?.ags == null ? "—" : landName(c.lang, f.ags) }) };
}

/**
 * One fact: one number in one sentence, its pill, and the credit lines of the sources behind that one number (for a
 * places fact the lead source's only, never a sum). A fact that shows nothing has the dash, its state's word and its
 * sentence (why: unavailable, too slow, or not released), and no credit.
 */
export function renderFact(id: HomeFactId, facts: NowFacts, c: RenderContext): Rendered {
  const part = facts[id];
  const { shown, credits } = factOutcome(c, part);
  const seen = part === undefined ? null : aged(part.seen, c.heldS);
  const state = stateOf(shown, seen?.stale ?? false);
  const { figure, sentence } = factWords(c, id, shown === "ok" ? part?.figures : undefined);
  const lines = shown === "ok" ? unsaidOf(credits?.length ?? 0, tileCredits(c, credits ?? [])) : shown === "empty" ? overviewOf(tileCredits(c, credits ?? [])) : "";
  const outcomeAttr = shown === "ok" ? "" : ` data-outcome="${shown}"`;
  const html =
    `<section class="tile tile--fact is-${state}" id="fact-${id}"${outcomeAttr}>` +
    `<p class="fact__line"><span class="tile__num num">${esc(figure)}</span> <span class="fact__text">${esc(sentence)}</span></p>` +
    pill(c.lang, shown, state, state === "error" ? null : seen) +
    (shown === "ok" || shown === "empty" ? "" : stateNote(c.lang, shown, state)) +
    (lines === "" ? "" : `<footer class="tile__foot">${lines}</footer>`) +
    `</section>`;
  const shownCredits = lines === "" ? [] : (credits ?? []);
  // an answered fact naming a source with no credit line in the answer shows nothing: a page that judges credits leaves it out
  const noLine = part !== undefined && part.outcome === "ok" && part.figures !== undefined && credits === null;
  return { html, credits: shownCredits.map((a) => a.family), sourceUrls: sourceUrlsOf(shownCredits), state, outcome: shown, ...(noLine ? { uncredited: true as const } : {}) };
}
