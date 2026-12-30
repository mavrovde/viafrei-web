/**
 * The credit of a source, written once. A licence's notes are law: word for word, never lost, each in the line of the
 * source it belongs to (`meta.notesByFamily`). A note of the answer that no source carries is printed after its lines,
 * as are all of an answer that does not split them. Every function here that prints a line prints its notes too, and no other module may write one
 * (`test/credits-335.test.ts`), so a block cannot show a source without what its licence asks for.
 *
 * Two kinds of line: of an API answer (`creditLines`, `creditsOf` and those with a form of their own), and of the
 * register's list of sources (`registerCreditHtml`), whose condition stands in the same item.
 */
import { creditLine as creditFrame, esc, raw } from "@viafrei/design";
import { tt } from "../home/copy.js";
import type { Attribution, NowMeta } from "./answer-meta.js";
import { t } from "../i18n/index.js";
import { ADAPTER_LICENCE } from "../site/adapter-licence.js";
import { datedCredit } from "../site/attribution-year.js";
import type { Lang } from "../site/pages.js";
import { entryLinkHtml } from "../site/source-entry.js";
import { licenceNameOf, sourceCredit, type SourceCredit } from "../site/source-list.js";
import { creditTextOf } from "../site/summary-credit.js";
import { noteHtml, ownNoteHtml, type OwnNote } from "./credit-notes.js";
import { escQuoted } from "./html.js";

/** The page's language and the answer whose sources are credited. */
type CreditContext = { readonly lang: Lang; readonly meta: NowMeta };
type Notes = { readonly condition: readonly string[]; readonly purpose: readonly string[] };

const allOf = (n: Notes): readonly string[] => [...n.condition, ...n.purpose];

/** A source's own notes; none where the answer does not split them (`looseNotes` prints those). */
export function notesOf(meta: NowMeta, family: string): readonly string[] {
  const own = meta.notesByFamily[family];
  return own === undefined ? [] : allOf(own);
}

/** The notes of an answer that no source of it carries: its own caveat, or all of an answer that does not split them. */
function unowned(meta: NowMeta): readonly string[] {
  const owned = new Set(Object.values(meta.notesByFamily).flatMap(allOf));
  return allOf(meta.notes).filter((n) => !owned.has(n));
}
/** The notes of the one line of an answer that takes the unowned ones too (the fuel prices'). */
export const notesOfLine = (meta: NowMeta, family: string): readonly string[] => [...notesOf(meta, family), ...unowned(meta)];
/** An answer whose unowned notes are printed elsewhere: its lines carry their sources' own alone. */
export const withoutUnowned = (meta: NowMeta): NowMeta => ({ ...meta, notes: { condition: [], purpose: [] } });

/** An answer's unowned notes in one line, those `told` beside a source left out; "" for none. */
function looseNotes(c: CreditContext, told: readonly string[] = []): string {
  return looseLine(c.lang, looseOf(c, told));
}
const looseLine = (lang: Lang, notes: string): string => (notes === "" ? "" : `<p class="credit credit--note" data-lang="${lang}">${notes}</p>`);
/** The provider's notes a block prints beside the lines of its answer, in the language they are given in; "" for none. */
export const notesLine = (lang: Lang, notes: readonly string[], noteLang: Lang): string => looseLine(lang, notes.map((n) => `<span class="credit__note" lang="${noteLang}">${esc(n)}</span>`).join(" "));
/** The notes the site says in its own words, which the card's line of sources takes in; "" for none. */
export const ownNotesHtml = (lang: Lang, notes: readonly OwnNote[]): string => looseLine(lang, notes.map((n) => ownNoteHtml(lang, n)).join(" "));
const looseOf = (c: CreditContext, told: readonly string[] = []): string =>
  unowned(c.meta).filter((n) => !told.includes(n)).map((n) => noteHtml(c, n)).join(" ");

/** Each family of `list` once, its first line. */
export const oncePerFamily = (list: readonly Attribution[]): readonly Attribution[] => list.filter((a, i) => list.findIndex((b) => b.family === a.family) === i);
/** `list` without a source whose words, links, licence and notes an earlier one says already (a publisher's list of sites and its counts). */
export const oncePerText = (meta: NowMeta, list: readonly Attribution[]): readonly Attribution[] =>
  list.filter((a, i) => !list.slice(0, i).some((b) => b.text === a.text && b.sourceUrl === a.sourceUrl && b.licence === a.licence && b.licenceUrl === a.licenceUrl && notesOf(meta, a.family).every((n) => notesOf(meta, b.family).includes(n))));

/** An answer without the notes a card says in its own words already. */
export function withoutNotes(meta: NowMeta, said: (note: string) => boolean): NowMeta {
  const keep = <T extends Notes>(n: T): T => ({ ...n, condition: n.condition.filter((x) => !said(x)), purpose: n.purpose.filter((x) => !said(x)) });
  return { ...meta, notes: keep(meta.notes), notesByFamily: Object.fromEntries(Object.entries(meta.notesByFamily).map(([f, n]) => [f, keep(n)])) };
}

/** The first answer with the notes of every one, each beside its source: for a block that credits the sources of several. */
export const withNotesOf = (first: NowMeta, others: readonly (NowMeta | undefined)[]): NowMeta => ({
  ...first,
  notesByFamily: Object.assign({}, ...others.map((m) => m?.notesByFamily ?? {}), first.notesByFamily) as NowMeta["notesByFamily"],
});

// ---------------------------------------------------------------------------
// Lines of an API answer
// ---------------------------------------------------------------------------

type Line = { readonly body: string; readonly after: string; readonly notes: string; readonly noted: "credit--note" | "credit--fuel"; /** The page's language and the licence the API names: what the card's line of sources reads (`lib/sources-line.ts`). */ readonly lang: Lang; readonly licence?: string };

/** An address a line may link; a broken one (a space in it) leaves the line as plain text. */
const https = (u: string | null): u is string => u !== null && /^https:\/\/\S+$/u.test(u);
const linked = (text: string, href: string | null): string => (https(href) ? `<a href="${esc(href)}" rel="license noopener noreferrer">${esc(text)}</a>` : esc(text));
/** The licence's text beside a line that owes it, in the page's language; "" without an https address. */
const licenceLink = (lang: Lang, url: string | null): string => (https(url) ? ` · <a class="credit__licence" href="${esc(url)}" rel="license noopener noreferrer" lang="${lang}">${esc(tt(lang, "tile.licenceText"))}</a>` : "");
const lineHtml = (l: Line): string => creditFrame({ body: raw(l.body), after: raw(l.after + l.notes), attrs: { "data-lang": l.lang, ...(l.licence === undefined ? {} : { "data-lic": l.licence }) }, ...(l.notes !== "" ? { modifier: l.noted } : {}) });
const ownNotes = (c: CreditContext, family: string): string => notesOf(c.meta, family).map((n) => ` ${noteHtml(c, n)}`).join("");

/** One source's line: its text linked to it, the licence's text, the link to its entry, its notes. */
const sourceLine = (c: CreditContext, a: Attribution): string =>
  lineHtml({ body: linked(creditTextOf(a), a.sourceUrl), after: licenceLink(c.lang, a.licenceUrl) + entryLinkHtml(c.lang, a), notes: ownNotes(c, a.family), noted: "credit--note", lang: c.lang, licence: a.licence });

/** Beside a share-alike source: the licence our adapted figures are released under. */
const adapterLine = (c: CreditContext, a: Attribution | undefined): string =>
  a?.shareAlike === true ? `<p class="tile__licence" lang="${c.lang}">${esc(tt(c.lang, "tile.adapterLicence"))} <a href="${esc(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${esc(ADAPTER_LICENCE.name)}</a></p>` : "";

/** Whether an answer credits one of `list`: only then its loose notes stand under their lines. */
const credits = (meta: NowMeta, list: readonly Attribution[]): boolean => meta.attribution.some((a) => list.some((b) => b.family === a.family));
/** The line of each source, each once (two feeds of one publisher may say the same one), then the answer's loose notes. */
const withLoose = (c: CreditContext, list: readonly Attribution[], line: (a: Attribution) => string): readonly string[] =>
  [...new Set(list.map(line)), credits(c.meta, list) ? looseNotes(c) : ""].filter((x) => x !== "");

/** The lines of `list`, apart, for a block that joins the lines of several answers. */
export const creditLines = (c: CreditContext, list: readonly Attribution[] = c.meta.attribution): readonly string[] => withLoose(c, list, (a) => sourceLine(c, a));

/** The same with the licence of our adapted figures, once, when a source is share-alike. */
export const creditBlocks = (c: CreditContext, list: readonly Attribution[] = c.meta.attribution): readonly string[] => {
  const adapted = list.find((a) => a.shareAlike);
  return withLoose(c, list, (a) => sourceLine(c, a) + (a === adapted ? adapterLine(c, a) : ""));
};
/** The credits of a block, as it prints them. */
export const creditsOf = (c: CreditContext, list: readonly Attribution[] = c.meta.attribution): string => creditBlocks(c, list).join("");

/** A block whose rows each carry their own source's line: `print` writes it, asking for the line of a row's source; the loose notes stand once after it. */
export const creditedRows = (c: CreditContext, list: readonly Attribution[], print: (line: (a: Attribution) => string) => string): string =>
  print((a) => sourceLine(c, a) + adapterLine(c, a)) + (credits(c.meta, list) ? looseNotes(c) : "");

/** The credits of a home tile: the licence of our adapted figures beside each share-alike source. */
export const tileCredits = (c: CreditContext, list: readonly Attribution[]): string => withLoose(c, list, (a) => sourceLine(c, a) + adapterLine(c, a)).join("");

type SeveralOptions = {
  /** Whether the licence of our adapted figures stands under them. */
  readonly adapted?: boolean;
  /** Whose loose notes stand here: every answer's, or the first one's where each other answer has a card with its own. */
  readonly looseOf?: "all" | "first";
};
/** The credits of a block that shows several answers: `list` from any of them, each note beside its source, then the loose ones. */
export function creditsOfSeveral(lang: Lang, answers: readonly [NowMeta, ...(NowMeta | undefined)[]], list: readonly Attribution[], { adapted = true, looseOf = "all" }: SeveralOptions = {}): string {
  const [first, ...others] = answers;
  const c = { lang, meta: withNotesOf(first, others) };
  const told = list.flatMap((a) => notesOf(c.meta, a.family));
  const loose = (looseOf === "first" ? [first] : answers).flatMap((meta) => (meta === undefined || !credits(meta, list) ? [] : [looseNotes({ lang, meta }, told)]));
  const sa = adapted ? list.find((a) => a.shareAlike) : undefined;
  return [...new Set([...list.map((a) => sourceLine(c, a) + (a === sa ? adapterLine(c, a) : "")), ...loose])].join("");
}

/** The line of marks that sum a source up: what they show in the page's language, the source's own words for that case, its notes. */
export function summaryCredit(lang: Lang, shows: string, line: string, of: { readonly meta: NowMeta; readonly source: Attribution } | null): string {
  const body = `<span lang="${lang}">${esc(shows)}</span> ${esc(line)}`;
  if (of === null) return lineHtml({ body, after: "", notes: "", noted: "credit--note", lang });
  const c = { lang, meta: of.meta };
  return lineHtml({ body, after: entryLinkHtml(lang, of.source), notes: ownNotes(c, of.source.family), noted: "credit--note", lang, licence: of.source.licence }) + looseNotes(c);
}

type PricesSource = { readonly family: string; readonly text: string; readonly licence?: string; readonly licenceUrl: string | null };
/** The fuel prices' line: the notes the answer gives stand in the same element, word for word and unmarked. */
export const pricesCredit = (lang: Lang, a: PricesSource, href: string | null, notes: readonly string[]): string =>
  lineHtml({ body: linked(a.text, href), after: licenceLink(lang, a.licenceUrl) + entryLinkHtml(lang, a), notes: notes.map((n) => ` <span class="credit__note">${esc(n)}</span>`).join(""), noted: "credit--fuel", lang, ...(a.licence === undefined ? {} : { licence: a.licence }) });

/** The line of a source whose publisher prescribes which words link where: the register's links when its text is the register's, else linked as any line. */
export function prescribedCredit(c: CreditContext, a: Attribution, now: Date): string {
  const text = datedCredit(a.text, now);
  const reg = sourceCredit(a.family);
  const parts = reg !== undefined && datedCredit(reg.text, now) === text ? reg.parts : null;
  const line = lineHtml({
    body: parts === null ? linked(text, a.sourceUrl) : parts.map((p) => linked(datedCredit(p.text, now), p.href)).join(""),
    after: (parts === null ? licenceLink(c.lang, a.licenceUrl) : "") + entryLinkHtml(c.lang, a),
    notes: ownNotes(c, a.family),
    noted: "credit--note",
    lang: c.lang,
    licence: a.licence,
  });
  return line + looseNotes(c);
}

// ---------------------------------------------------------------------------
// Lines of the register
// ---------------------------------------------------------------------------

type RegisterOptions = {
  /** The sentence sums the source up: it is credited by the line it prescribes for that (`altered`), where it does. */
  readonly summarised?: boolean;
  readonly now?: Date;
  /** The source's legal entry, on the page that lists the sources (null: it has none); absent: a link to that entry. */
  readonly entry?: string | null;
};

/**
 * One line of the register, German, as a list item: linked to its source with the licence's text beside it, or, for a
 * licensor that prescribes which words link where, exactly those links; then the publisher's condition of use.
 */
export function registerCreditHtml(c: SourceCredit, lang: Lang, { summarised = false, now = new Date(), entry }: RegisterOptions = {}): string {
  const own = summarised && c.altered !== null ? datedCredit(c.altered, now) : null;
  const licence = c.licence === null ? "" : ` · <a class="credit__licence" href="${escQuoted(c.licence.url)}" rel="license noopener noreferrer" lang="${lang}">${escQuoted(t(lang, "sources.licenceText"))}</a>`;
  const parts = c.parts?.map((p) => (p.href === null ? escQuoted(p.text) : `<a href="${escQuoted(p.href)}" rel="license noopener noreferrer">${escQuoted(p.text)}</a>`));
  const body = parts !== undefined && own === null ? parts.join("") : `<a href="${escQuoted(c.url)}" rel="noopener noreferrer">${escQuoted(own ?? datedCredit(c.text, now))}</a>${licence}`;
  const condition = c.condition === null ? "" : `<br><span class="credit__condition">${escQuoted(c.condition)}</span>`;
  // on the page that lists the sources a line is its entry; anywhere else it is a card's credit (`lib/sources-line.ts`)
  if (entry !== undefined) return `<li lang="de">${body}${condition}${entry ?? ""}</li>`;
  const name = licenceNameOf(c);
  const named = name === null ? "" : ` data-lic="${escQuoted(name)}"`;
  return `<li class="credit" lang="de" data-lang="${lang}"${named}>${body}${entryLinkHtml(lang, { family: c.id, text: c.text })}${condition}</li>`;
}
