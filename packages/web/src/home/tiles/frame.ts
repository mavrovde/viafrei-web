/** The frame of a tile: its title, its state's word, its figure, its note and its credit lines. */
import { overviewOf, unsaidOf } from "../../lib/sources-line.js";
import { agePill, esc, raw, tileNote, tileShell, type Html, type TileState } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { tileCredits } from "../../shared/credit-lines.js";
import type { Lang } from "../../site/pages.js";
import { tt, type TileKey } from "../copy.js";
import type { Outcome, PartBase } from "../germany-now.js";
import type { Attribution, NowSeen } from "../../shared/answer-meta.js";
import { judgePart, stateOf, unanswered, type ShownPart } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { ageWords } from "./words.js";

const NOTE_KEY: Readonly<Record<Exclude<Outcome, "ok">, TileKey>> = { empty: "tile.emptyNote", unavailable: "tile.errorNote", timeout: "tile.timeoutNote", withheld: "tile.withheldNote" };

/** The pill: the state's word, the age when there is a figure to age. */
export function pill(lang: Lang, outcome: Outcome, state: TileState, seen: NowSeen | null): Html {
  const word = outcome === "withheld" ? tt(lang, "tile.withheld") : tt(lang, `tile.${state}`);
  const showsAge = (state === "ok" || state === "stale") && seen !== null;
  return agePill({ word: esc(word), ...(showsAge ? { time: esc(ageWords(lang, seen)) } : {}) });
}

/** The sentence a state owes: why nothing is shown, or that the figure is old. */
export function stateNote(lang: Lang, outcome: Outcome, state: TileState): string {
  if (outcome !== "ok") return tileNote(esc(tt(lang, NOTE_KEY[outcome])));
  return state === "stale" ? tileNote(esc(tt(lang, "tile.staleNote"))) : "";
}

/**
 * One rendered tile, with the families its credit lines name, and for each the page the source register names for it
 * (the line's `sourceUrl`, null when the API states none): the business page classes an API credit by it (#1190).
 */
export type Rendered = {
  readonly html: string;
  readonly credits: readonly string[];
  readonly sourceUrls?: Readonly<Record<string, string | null>>;
  readonly state: TileState;
  readonly outcome: Outcome;
  /** It names a source the answer carries no credit line for, so it shows nothing: a page that judges credits leaves it out (#1190, B7). */
  readonly uncredited?: true;
};

/** A tile with nothing to show because a source it names has no credit line in the answer. */
export const uncredited = (r: Rendered): Rendered => ({ ...r, uncredited: true });

/** Each credited family's register page (`Rendered.sourceUrls`). */
export const sourceUrlsOf = (list: readonly Attribution[]): Readonly<Record<string, string | null>> => Object.fromEntries(list.map((a) => [a.family, a.sourceUrl]));

type Piece = {
  readonly title: string;
  readonly outcome: Outcome;
  readonly state: TileState;
  readonly seen: NowSeen | null;
  readonly figure?: { readonly value: string | null; readonly unit: string };
  readonly body: string;
  readonly credits: readonly Attribution[];
  /** Credit HTML written by the tile itself (a places tile's source rows); the families are still `credits`. */
  readonly creditHtml?: string;
  readonly note?: string;
  /** Extra class tokens on the tile's root (#717 C-4: the fuel tile's Clarity stop marker). */
  readonly marker?: string;
};

/** One tile in its frame. */
export function section(id: string, c: RenderContext, p: Piece): Rendered {
  const credits = p.creditHtml ?? (p.outcome === "empty" ? overviewOf(tileCredits(c, p.credits)) : unsaidOf(p.credits.length, tileCredits(c, p.credits)));
  const html = tileShell({
    id,
    state: p.state,
    title: esc(p.title),
    pill: pill(c.lang, p.outcome, p.state, p.seen),
    ...(p.figure === undefined ? {} : { figure: { value: p.figure.value === null ? null : esc(p.figure.value), unit: esc(p.figure.unit) } }),
    note: raw(p.note === undefined ? stateNote(c.lang, p.outcome, p.state) : tileNote(esc(p.note))),
    body: raw(p.body),
    credits: credits === "" ? [] : [raw(credits)],
    ...(p.outcome === "ok" ? {} : { attrs: { "data-outcome": p.outcome } }),
    ...(p.marker === undefined ? {} : { marker: p.marker }),
  });
  return { html, credits: p.credits.map((a) => a.family), sourceUrls: sourceUrlsOf(p.credits), state: p.state, outcome: p.outcome };
}

/** A part that shows nothing: its state, its word and its sentence; no figure, no body, no credit. */
export function quietTile(id: string, c: RenderContext, title: string, outcome: Outcome, seen: NowSeen | null, extra: Partial<Piece> = {}): Rendered {
  const state = stateOf(outcome, false);
  return section(id, c, { title, outcome, state, seen: state === "empty" ? seen : null, body: "", credits: [], ...extra });
}

const gapWords = (lang: Lang): string => BLOCKS_COPY[lang].gap.note;
/** The note of a tile that holds nothing while a source it asked did not answer: that, in the place of "nothing reported"; nothing to change when every one did. */
export const gapNote = (lang: Lang, part: PartBase): { readonly note?: string } => (unanswered(part) ? { note: gapWords(lang) } : {});
/** That a source the tile asked did not answer (`missingSources`), as its figures leave it out; "" when every one did. */
export const gapHtml = (lang: Lang, part: PartBase): string => (unanswered(part) ? `<p class="tile__sub">${esc(gapWords(lang))}</p>` : "");

/** The part a tile may print (`judgePart`), or the quiet tile of one that shows nothing. */
export function framed<P extends PartBase & { readonly figures?: unknown }>(id: string, c: RenderContext, title: string, part: P | undefined): ShownPart<P> | Rendered {
  const judged = judgePart(c, part);
  if (judged.shows) return judged;
  const tile = quietTile(id, c, title, judged.outcome, judged.seen, judged.gap ? { note: gapWords(c.lang) } : {});
  return judged.uncredited ? uncredited(tile) : tile;
}
export const isRendered = (x: object): x is Rendered => "html" in x;
