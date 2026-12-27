/**
 * A source's legal entry (owner 2026-12-23: "Show on the site all legal info also"): on the page that lists the sources,
 * under the source's credit line, its publisher and dataset, its licence with a link to the text, our changes, its terms
 * and the day they were last checked, what a share-alike licence asks and where the copy of our database can be had, and
 * every note to show word for word — each as the API states it (`source-list.ts`), none guessed: a part it does not
 * state is left out. The entry is one closed line under the credit line, which itself stands whole; print shows it open.
 * A credit line on a card links to the entry of its source: the anchor is the fold itself, whose line is seen
 * without a script, and the header's script opens it (`lib/connect-how.ts`).
 *
 * The labels are the site's (`source-legal.json`, every language); licence names, credit lines and notes stay in their
 * own words. A class of use without a licence text is never called a licence: the entry says that there is none.
 *
 * The page carries some 300 entries, two thirds of its elements: a part is a `dt` and a `dd` with no box around them, a
 * fact that is one text has no element of its own, and the credit's `<li lang="de">` already says what is German.
 */
import { esc, textOf } from "@viafrei/design";
import { ORIGINAL_LANG, showsOriginal } from "../i18n/original.js";
import { dateTimeFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import { ADAPTER_LICENCE } from "./adapter-licence.js";
import { pathFor, type Lang } from "./pages.js";
import copy from "./source-legal.json" with { type: "json" };
import { entryAnchor } from "./source-anchor.js";
import { listedIdOf, listedSources, type ListedSource, type SourceCondition } from "./source-list.js";

export const LEGAL_COPY: Readonly<Record<Lang, (typeof copy)["de"]>> = copy;

const outside = (url: string, text: string, rel = "noopener noreferrer"): string => `<a href="${esc(url)}" rel="${rel}">${esc(text)}</a>`;
const ODBL = /ODbL|Open Database Licen[cs]e/u;

/**
 * What the licence or the publisher asks beyond the credit line, a line each: a text word for word, in German on every page
 * and in the page's own language beside it where the API holds one (English for a page without), or, for a condition with
 * no text, the site's words for its kind. A text the entry or its credit line prints already is not printed twice.
 */
function conditionLines(lang: Lang, all: readonly SourceCondition[], printed: ReadonlySet<string | null>): readonly string[] {
  const c = LEGAL_COPY[lang];
  const own: Readonly<Record<string, string>> = { no_redistribution: c.noRedistribution, accept_terms: c.acceptTerms };
  const beside = all.some((x) => x.lang === lang) ? lang : "en";
  const linked = (x: SourceCondition, html: string): string => (x.url === null ? html : `<a href="${esc(x.url)}" rel="noopener noreferrer">${html}</a>`);
  const out = all.flatMap((x) => {
    if (x.text === null) {
      const said = Object.hasOwn(own, x.kind) ? own[x.kind] : undefined;
      if (said !== undefined) return [linked(x, `<span lang="${lang}">${esc(said)}</span>`)];
      return x.url === null || x.kind === "share_alike" ? [] : [`<span lang="${lang}">${outside(x.url, c.termsLink)}</span>`];
    }
    if (printed.has(x.text) || (x.lang !== null && x.lang !== ORIGINAL_LANG && x.lang !== beside) || (showsOriginal(lang) && x.lang === "en" && all.some((y) => y.lang === ORIGINAL_LANG && y.kind === x.kind))) return [];
    return [linked(x, `<span${x.lang === null ? "" : ` lang="${esc(x.lang)}"`}>${esc(x.text)}</span>`)];
  });
  return [...new Set(out)];
}

/** What stands under the source's credit line; "" for a source whose facts the API does not state. */
export function sourceEntryHtml(lang: Lang, s: ListedSource): string {
  const f = s.facts;
  if (f === null) return "";
  const c = LEGAL_COPY[lang];
  const own = showsOriginal(lang) ? "" : ` lang="${lang}"`;
  const said = (html: string): string => (own === "" ? html : `<span${own}>${html}</span>`);
  const row = (label: string, body: string, attrs = ""): string => `<dt${own}>${esc(label)}</dt><dd${attrs}>${body}</dd>`;
  const named = (label: string, v: string | null): string => (v === null ? "" : row(label, esc(v), ' translate="no"'));
  let licence = "";
  if (f.licence.kind === "text") licence = row(c.licence, outside(f.licence.url, f.licence.name, "license noopener noreferrer"));
  else if (f.licence.kind === "named") licence = row(c.licence, outside(f.licence.url, f.licence.name));
  else if (f.licence.kind === "none") licence = row(c.licence, `<span translate="no">${esc(f.licence.name)}</span> · ${said(esc(c.noText))}`);
  // our version of a share-alike source, in the API's own words, with the offer of a copy where it states one; for an
  // answer without these words, an ODbL database's version stays under its own licence, any other's under the adapter's
  let shareAlike = "";
  const alike = f.conditions.filter((x) => x.kind === "share_alike" && x.text !== null);
  if (alike.length > 0) {
    const offer = f.offerUrl === null ? [] : [said(outside(f.offerUrl, c.offerLink))];
    // a page in a language the API holds no words of it in says it in the site's, never in English, beside the German
    const ours = f.licence.kind === "text" && !alike.some((x) => x.lang === lang) ? [`${said(esc(c.adapted))} ${outside(f.licence.url, f.licence.name, "license noopener noreferrer")}`] : [];
    const theirs = ours.length === 0 ? alike : alike.filter((x) => x.lang !== "en");
    shareAlike = row(c.shareAlike, [...conditionLines(lang, theirs, new Set()), ...ours, ...offer].join("<br />"));
  } else if (f.shareAlike) {
    const same = f.licence.kind === "text" && ODBL.test(f.licence.name) ? f.licence : null;
    const under = same ?? ADAPTER_LICENCE;
    const offer = same === null || f.offerUrl === null ? "" : ` · ${said(outside(f.offerUrl, c.offerLink))}`;
    shareAlike = row(c.shareAlike, `${said(esc(c.adapted))} ${outside(under.url, under.name, "license noopener noreferrer")}${offer}`);
  }
  const conditions = conditionLines(lang, f.conditions.filter((x) => !alike.includes(x)), new Set([s.credit.condition, ...f.notes.de, ...f.notes.en]));
  // the notes word for word: the German ones on every page, the API's English ones beside them on a page that is not German
  const notes = [...f.notes.de.map((n) => ({ lang: ORIGINAL_LANG, n })), ...(showsOriginal(lang) ? [] : f.notes.en.filter((n) => !f.notes.de.includes(n)).map((n) => ({ lang: "en", n })))];
  const day = f.checked === null ? null : dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" }).format(f.checked);
  const sameLink = f.termsUrl === null || f.termsUrl === s.credit.url || (f.licence.kind === "text" && f.termsUrl === f.licence.url);
  const rows = [
    named(c.publisher, f.publisherName),
    named(c.dataset, f.sourceName),
    named(c.database, f.databaseName),
    licence,
    f.changes === null ? "" : row(c.changes, esc(f.changes)),
    shareAlike,
    ...conditions.map((x) => row(c.conditions, x)),
    f.summary === null || f.summary === s.credit.text ? "" : row(c.summary, esc(f.summary), ' translate="no"'),
    f.parts.length === 0 ? "" : row(c.parts, f.parts.map((p) => esc(p)).join("<br />"), ' translate="no"'),
    sameLink ? "" : row(c.terms, outside(f.termsUrl ?? "", c.termsLink), own),
    day === null ? "" : row(c.checked, esc(day), own),
    // a condition the credit line prints already is not printed twice
    ...notes.filter((x) => x.n !== s.credit.condition).map((x) => row(c.notes, esc(x.n), ` lang="${x.lang}"`)),
  ].join("");
  return rows === "" ? "" : `<details class="credit__legal" id="${entryAnchor(s.credit.id)}"><summary${own}>${esc(c.entryLink)}</summary><dl class="credit__facts">${rows}</dl></details>`;
}

/** The entries of the page that lists the sources, by source id. */
export const sourceEntries = (lang: Lang): ReadonlyMap<string, string> => new Map(listedSources().map((s) => [s.credit.id, sourceEntryHtml(lang, s)] as const));

/** A credit line's link to its source's entry; "" while the list has none for it (the API was not read yet, or states nothing of it). */
export function entryLinkHtml(lang: Lang, a: { readonly family: string; readonly text: string }): string {
  const id = listedIdOf(a);
  return id === null ? "" : ` · <a class="credit__entry" href="${esc(pathFor("connect", lang))}#${entryAnchor(id)}" lang="${lang}">${esc(LEGAL_COPY[lang].entryLink)}</a>`;
}

/**
 * A credit line kept as finished HTML (a map's base, whose words and links its publisher prescribes), untouched, with the
 * link to its source's entry after it: the source is found by the line's own words.
 */
export const withEntryLink = (lang: Lang, line: string): string => line.replace(/<\/p>$/u, () => `${entryLinkHtml(lang, { family: "", text: textOf(line).trim() })}</p>`);
