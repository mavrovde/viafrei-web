/**
 * One live answer as HTML (#744, #745): the `.qa-answer` card the moments use —
 * a head with "live", the data's time in an age pill and the tool; the
 * sentence, with the data's names `translate="no"`; a register credit line per
 * answering source; the result's legal notes verbatim; the ODbL
 * offer when an ODbL database answered.
 *
 * A string, not a component, because the place cards are a digest fragment the
 * shell splices answers into (`lib/place-asks.ts`); the home's `LiveAsk` and the
 * sign use the same functions, so a live answer is credited the same wherever
 * it stands. The credit line is `CreditItem.astro`'s markup, and
 * `test/answer-html.test.ts` holds the two to the same output.
 */
import type { ConnectSource } from "@viafrei/design";
import { sourceCredit, type SourceCredit as Credit } from "../site/source-list.js";
import { entryLinkHtml } from "../site/source-entry.js";
import { datedCredit } from "../site/attribution-year.js";
import { t } from "../i18n/index.js";
import { pathFor, type Lang } from "../site/pages.js";
import { answerParts, answerState, answerTime, type AskEntry, type AskNote } from "./ask.js";
import { connectNoteHtml } from "./connect-note.js";
import { showsOriginal } from "../i18n/original.js";
import { escQuoted } from "../shared/html.js";



/** The escape by the name the legal pages' frame reads it: that file is part of their dated content, so an import in it is not moved for tidiness. */
export { escQuoted as esc } from "../shared/html.js";

/**
 * `CreditItem.astro`, as a string. `summarised`: the sentence is our summary of the source's values, so a source that
 * prescribes a line for that case (`altered`, the DWD's "Datenbasis: …, zusammengefasst") is credited by it, never by its
 * "Quelle:" line (data-steward 2026-10-15, C1); its licence link stays.
 */
export function creditHtml(c: Credit, lang: Lang, summarised = false, now: Date = new Date()): string {
  // #804: a line naming the year of retrieval says the reader's Berlin year, by this request's clock.
  const own = summarised && c.altered !== null ? datedCredit(c.altered, now) : null;
  const body =
    c.parts !== null && own === null
      ? c.parts.map((p) => (p.href === null ? escQuoted(p.text) : `<a href="${escQuoted(p.href)}" rel="license noopener noreferrer">${escQuoted(p.text)}</a>`)).join("")
      : `<a href="${escQuoted(c.url)}" rel="noopener noreferrer">${escQuoted(own ?? datedCredit(c.text, now))}</a>` +
        (c.licence !== null ? ` · <a class="credit__licence" href="${escQuoted(c.licence.url)}" rel="license noopener noreferrer" lang="${lang}">${escQuoted(t(lang, "sources.licenceText"))}</a>` : "");
  const condition = c.condition !== null ? `<br><span class="credit__condition">${escQuoted(c.condition)}</span>` : "";
  return `<li lang="de">${body}${entryLinkHtml(lang, { family: c.id, text: c.text })}${condition}</li>`;
}

/** The ODbL databases an answer may come from, and the name its § 4.6 offer gives each (the digest's, on the place cards). */
const ODBL_OSM = "osm";
export const ODBL_DATABASES: Readonly<Record<string, string>> = { mobilithek_park_trucklounge: "Trucklounge Ecopark", mobilithek_park_trucklounge_occ: "Trucklounge Ecopark" };

const HOLE = "\u0000";
/** A deck sentence with markup in its holes: the words escaped, each `{name}` replaced by its HTML. */
function fillHtml(lang: Lang, key: "ask.offerOsm" | "ask.offerDb", holes: Readonly<Record<string, string>>): string {
  const names = Object.keys(holes);
  const text = t(lang, key, Object.fromEntries(names.map((k, i) => [k, `${HOLE}${String(i)}${HOLE}`])));
  return text
    .split(HOLE)
    .map((part, i) => (i % 2 === 1 ? (holes[names[Number(part)] ?? ""] ?? "") : escQuoted(part)))
    .join("");
}

/**
 * The ODbL § 4.6 offer for every ODbL database the answer came from (data-steward C2), in the page's language and
 * linking the Impressum: the sentence the place cards print beside the same rows. The § 4.3 notice is the credit line.
 */
export function offerHtml(lang: Lang, sources: readonly string[]): string {
  const link = `<a href="${escQuoted(pathFor("impressum", lang))}">${escQuoted(t(lang, "ask.offerLink"))}</a>`;
  const out: string[] = [];
  if (sources.includes(ODBL_OSM)) out.push(fillHtml(lang, "ask.offerOsm", { link }));
  const dbs = [...new Set(sources.map((id) => ODBL_DATABASES[id]).filter((d): d is string => d !== undefined))];
  for (const db of dbs) out.push(fillHtml(lang, "ask.offerDb", { db: `<span translate="no">${escQuoted(db)}</span>`, link }));
  return out.map((o) => `<p class="qa-answer__note qa-answer__offer">${o}</p>`).join("");
}

/**
 * The OpenStreetMap § 4.6 offer as the API's attribution gives it: the same sentence, its link the answer's
 * `shareAlikeOffer` (viafrei-web#90: the site search's postcode row, computed from OpenStreetMap's addresses).
 */
export function offerOsmHtml(lang: Lang, offerUrl: string): string {
  const link = `<a href="${escQuoted(offerUrl)}">${escQuoted(t(lang, "ask.offerLink"))}</a>`;
  return `<p class="qa-answer__note qa-answer__offer" lang="${lang}">${fillHtml(lang, "ask.offerOsm", { link })}</p>`;
}

/** The server's share-alike note (CC BY-SA § 3(b)(2)): the licence our adaptation is passed on under, its URI inside. */
const SHARE_ALIKE_NOTE = /^Diese Angaben stehen unter (CC BY-SA) \(Share-alike\), so lizenziert sie die Quelle; unsere Bearbeitung geben wir unter (CC BY-SA [0-9.]+) \((https:\/\/creativecommons\.org\/licenses\/by-sa\/[0-9.]+\/)\) weiter/u;

/**
 * One legal note of an answer, verbatim, marked with the language it is written in (unmarked when unknown); the share-alike note on a translated page in the page's own words
 * (#449), its licence named and linked as the note links it, so its URI is never lost (C6); both licence names come
 * from the note, never from the copy deck (A7: a catalogue value names no licence).
 */
function noteHtml(lang: Lang, n: AskNote): string {
  const sa = showsOriginal(lang) ? null : SHARE_ALIKE_NOTE.exec(n.text);
  if (sa === null) return `<p class="qa-answer__note"${n.lang === null ? "" : ` lang="${escQuoted(n.lang)}"`}>${escQuoted(n.text)}</p>`;
  const licence = `<a href="${escQuoted(sa[3] ?? "")}" rel="license noopener noreferrer">${escQuoted(sa[2] ?? "")}</a>`;
  return `<p class="qa-answer__note" lang="${lang}">${escQuoted(t(lang, "ask.shareAlike", { source: sa[1] ?? "", licence: "\u0000" })).replace("\u0000", () => licence)}</p>`;
}

/**
 * What stands under every live answer, wherever it is shown (the cards, the place cards, the sign — C3): a register
 * credit line per answering source with its licence link and condition, the result's legal notes verbatim,
 * and the ODbL offer. A source the shell's catalogue does not know is never left uncredited: then the tool's own
 * attribution is shown whole.
 */
export function answerCreditsHtml(lang: Lang, e: AskEntry): string {
  const credits = e.projection.sources.map(sourceCredit);
  const known = credits.every((c): c is Credit => c !== undefined) ? credits : null;
  const creditBlock =
    known !== null
      ? `<ul class="credits qa-answer__credits">${known.map((c) => creditHtml(c, lang, e.projection.summarised === true)).join("")}</ul>`
      : `<p class="qa-answer__credits live-ask__credit" lang="de">${escQuoted(e.projection.attribution)}</p>`;
  // A legal note the register already prints under its credit line (the condition) is not printed twice.
  const notes = (e.projection.notes ?? []).filter((n) => !(known ?? []).some((c) => c.condition === n.text));
  return creditBlock + notes.map((n) => noteHtml(lang, n)).join("") + offerHtml(lang, e.projection.sources);
}

/**
 * The answer's card and, under it, the "works only with ViaFrei connected" note of the surface it stands on (#1001),
 * or null when it cannot be said in this language (then nothing is shown).
 */
export function answerHtml(lang: Lang, e: AskEntry, now: Date, source: ConnectSource): string | null {
  const parts = answerParts(lang, e);
  if (parts === null) return null;
  // Fresh while the ask is younger than one refresh cycle (`answerState`); the pill's shape differs as well as its colour.
  const state = answerState(e, now);
  return (
    `<div class="qa-answer live-ask__answer ${state}" data-ask="${e.key}">` +
    `<p class="qa-answer__head"><strong>${escQuoted(t(lang, "ask.live"))}</strong> ` +
    `<span class="age"><span class="age__dot" aria-hidden="true"></span><time datetime="${escQuoted(e.projection.asOf)}">${escQuoted(t(lang, "ask.asOf", { time: answerTime(lang, e) }))}</time></span> ` +
    `<span><span class="visually-hidden">${escQuoted(t(lang, "ask.tool"))}: </span><code translate="no">${escQuoted(e.tool)}</code></span></p>` +
    `<p class="qa-answer__text">${parts.map((p) => (p.name ? `<span translate="no">${escQuoted(p.text)}</span>` : escQuoted(p.text))).join("")}</p>` +
    answerCreditsHtml(lang, e) +
    `</div>` +
    connectNoteHtml(lang, source)
  );
}
