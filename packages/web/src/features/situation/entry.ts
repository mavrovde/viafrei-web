/**
 * One road situation as a driver reads it (viafrei-web#13): the main app's entry (its shared entry renderer) by
 * meaning, written from viafrei-api's RoadSituation, in one order on every page that lists situations — the motorway,
 * exit and place pages alike:
 *
 *   1. where — the junction pair or the one junction the answer names, then the town and the Land;
 *   2. which direction — the carriageway's signed destination, as published;
 *   3. when — start and end with the weekday, and a relative hint;
 *   4. what it means for a driver — the published closure, lanes and delay only, never guessed;
 *   5. what it is — the situation's kind in the page's words;
 *
 * then the map link, the source, and the publisher's own wording once (German, marked so on a translated page).
 * The words are the main app's entry words (`BLOCKS_COPY.entries`); nothing here is a second translation.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapLink } from "../../blocks/map-app.js";
import { explanationOf, workFactsHtml } from "../../blocks/work-facts.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { whatLine } from "./headline.js";
import { messageTextHtml, wordingHtml } from "./message.js";
import type { Situation } from "./situation.js";
import { whenText } from "./when.js";
import { directionHtml, type JunctionHref, whereHtml } from "./where.js";

type EntryInput = {
  readonly situation: Situation;
  /** The publishers' names of every source that carries it (the attribution titles). */
  readonly sources: readonly string[];
  /** The row's anchor. */
  readonly id?: string;
  /** The what line in a card's own words (a roadworks row's published title), instead of the kind. */
  readonly what?: string;
  /** The wording line already written (a road card's message text, `messageTextHtml`), instead of `wordingHtml`. */
  readonly wordingHtml?: string;
  /** Leave the publisher's wording out (a card that says it in its own detail line). */
  readonly wordingHidden?: boolean;
  /** Extra HTML after the lines (a card's detail, as the main app's motorway jam rows carry). */
  readonly tail?: string;
  /** A road page's link of a junction the row names to that junction's exit page (its name, its register number); null: plain. */
  readonly junctionHref?: JunctionHref;
};

/** The order the parties of a roadwork are named in; a role the API added since has no word here and is not said. */
const WORKS_ROLES = ["client", "contractor", "responsible", "requester"] as const;
/** The kinds of party that may be named: a person never is, nor a kind the API added since. */
const WORKS_KINDS: ReadonlySet<string> = new Set(["public", "company"]);
/** Whom a city roadwork is done for or by: the names of each role as published, each once. */
export function partiesOf(s: Pick<Situation, "works">): readonly { readonly role: (typeof WORKS_ROLES)[number]; readonly names: readonly string[] }[] {
  const all: NonNullable<Situation["works"]> = Array.isArray(s.works) ? s.works : [];
  return WORKS_ROLES.flatMap((role) => {
    const names = [...new Set(all.filter((w) => w.role === role && WORKS_KINDS.has(w.kind) && typeof w.name === "string").map((w) => w.name.trim()))].filter((n) => n !== "");
    return names.length === 0 ? [] : [{ role, names }];
  });
}
const worksHtml = (lang: Lang, s: Situation): string => partiesOf(s).map((x) => fillHtml(BLOCKS_COPY[lang].entries.works[x.role], { names: x.names.map(nameHtml).join(", ") })).join(" · ");

/** Line 4: what it means — the published closure, lanes and delay; "not stated" when none is published. */
export function impactHtml(lang: Lang, s: Situation): string {
  const c = BLOCKS_COPY[lang].entries.impact;
  const xs: string[] = [];
  if (s.blocked) xs.push(s.closureScope === "ramp" ? c.ramp_closed : s.closureScope === "carriageway" ? c.carriageway_closed : c.full_closure);
  const n = s.lanes?.closed ?? null;
  const of = s.lanes?.total ?? null;
  if (!s.blocked && n !== null && n > 0) xs.push(of === null ? fill(c.lanes_closed_n, { n }) : fill(c.lanes_closed, { n, of }));
  if (s.kind === "jam") xs.push(c.jam);
  if (s.kind === "hazard") xs.push(c.danger);
  return xs.length === 0 ? `<span class="entry__unknown">${esc(c.unknown)}</span>` : `<strong>${esc(xs.join(" · "))}</strong>`;
}

/** A jam's published delay, its own line after the sources ("+25 min"), as the main app's jam rows say it. */
export function delayText(lang: Lang, s: Situation): string {
  return s.kind !== "jam" || s.delayMin === null || s.delayMin <= 0 ? "" : esc(fill(BLOCKS_COPY[lang].motorwayTop.delay, { m: s.delayMin }));
}

/** The map link of the situation's point, or nothing when it has none (or one outside Germany's box). */
export function mapHtml(lang: Lang, s: Situation): string {
  return s.location === null ? "" : mapLink(lang, s.location.lat, s.location.lon);
}

/** The whole entry, its lines in the rule's order (each line's class a literal: the class vocabulary reads literals). */
export function entryHtml(lang: Lang, input: EntryInput, now: Date): string {
  const s = input.situation;
  const c = BLOCKS_COPY[lang].entries;
  const line = (open: string, html: string): string => (html === "" ? "" : `${open}${html}</span>`);
  // the publishers' names as every publisher name on the site: proper names a page does not translate
  const sources = input.sources.length === 0 ? "" : fillHtml(c.sources, { list: input.sources.map(nameHtml).join(", ") });
  // what is built and why: shortened in the row, whole on opening
  const reason = explanationOf(s);
  const why = reason === null ? null : messageTextHtml(lang, reason, null);
  const src = [sources, mapHtml(lang, s)].filter((x) => x !== "").join(" · ");
  return (
    `<div class="entry"${input.id === undefined ? "" : ` id="${esc(input.id)}"`}>` +
    line('<span class="entry__l entry__where">', whereHtml(lang, s, input.junctionHref)) +
    line('<span class="entry__l entry__dir">', directionHtml(lang, s)) +
    line('<span class="entry__l entry__when">', esc(whenText(lang, s, now))) +
    line('<span class="entry__l entry__impact">', impactHtml(lang, s)) +
    line('<span class="entry__l entry__impact">', workFactsHtml(lang, s, input.sources[0] ?? null, now)) +
    line('<span class="entry__l entry__what">', esc(input.what ?? whatLine(lang, s))) +
    line('<span class="entry__l entry__src">', src) +
    line('<span class="entry__l">', delayText(lang, s)) +
    line('<span class="entry__l">', worksHtml(lang, s)) +
    line('<span class="entry__l entry__wording">', input.wordingHidden === true ? "" : (input.wordingHtml ?? wordingHtml(lang, s))) +
    line('<span class="entry__l entry__wording">', why?.line ?? "") +
    (input.tail ?? "") +
    (why?.fold ?? "") +
    `</div>`
  );
}

/** The footnote: situations no publisher placed, counted, never listed as if placed. */
export function footnoteHtml(lang: Lang, n: number): string {
  return n <= 0 ? "" : `<p class="pcard__note entry__footnote">${esc(fill(BLOCKS_COPY[lang].entries.footnote, { n }))}</p>`;
}
