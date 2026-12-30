/**
 * The one line of sources of a card, a figure or a page (owner and data-steward, 2026-12-30): a closed native `<details>`
 * that holds the credit of every source, each once and word for word, with its licence, its notes and the licence of our own
 * figures; beside it, never in it (a link inside the control that opens it is hard to use by keyboard), what a licence
 * demands in view, short (`shared/licence-class.ts`). `lib/card-sources.ts` writes it at the end of every card.
 */
import { C, esc, shortSource, textOf } from "@viafrei/design";
import { isLang } from "../i18n/index.js";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { isRvwd } from "../shared/credit-notes.js";
import { countable, inViewOf, type InView } from "../shared/licence-class.js";
import type { Lang } from "../site/pages.js";

/** The element a line leaves as; no `<footer>` stands in it. */
export const SOURCES_LINE = { open: '<footer class="sources__line"', close: "</footer>" } as const;
/** How a credit begins: a line of an answer, one of the register's list, a sentence on a licence. */
export const CREDIT_OPENS = [
  { open: `<p class="${C.credit}`, close: "</p>" },
  { open: `<li class="${C.credit}`, close: "</li>" },
  { open: `<p class="${C.tileLicence}`, close: "</p>" },
  { open: '<p class="qa-answer__note qa-answer__offer', close: "</p>" },
] as const;
/** The mark on the credits of a card that shows no single publisher's figure. */
const OVERVIEW = " data-overview";
const CREDIT_TAG = new RegExp(`<(p|li) class="${C.credit}(?=[ "])`, "gu");
/** The credits in `html` as those of a lamp, a zero or a total made of many sources: a number may stand for most of them. */
export const overviewOf = (html: string): string => html.replace(CREDIT_TAG, (open, tag: string) => `<${tag}${OVERVIEW} ${open.slice(tag.length + 2)}`);
export const OVERVIEW_OPENS = CREDIT_OPENS.slice(0, 2).map((x) => ({ open: x.open.replace(" ", () => `${OVERVIEW} `), close: x.close }));

/** A line's parts: its notes and conditions of use, and the link to its source's entry. */
const NOTE = /(?:<br>| )?<span class="credit__(?:note|condition)"[^>]*>([\s\S]*?)<\/span>(?=\s*(?:<span class="credit__note"|$))/gu;
const ENTRY = / · <a class="credit__entry"[^>]*>[^<]*<\/a>/u;
const LICENCE = / · <a class="credit__licence"[^>]*>[^<]*<\/a>/u;
/** The page's language in a credit, whose own is German: its mark, or that of its links to the licence and to the source's entry. */
const LANG = / data-lang="([a-z]{2})"|<a class="credit__(?:licence|entry)"[^>]* lang="([a-z]{2})"/u;
const FIRST_LINK = /<a href="([^"]*)"[^>]*>/u;
const LICENCE_LINK = /<a class="credit__licence" href="([^"]*)"/u;
const CHANGED = /verändert|bearbeitet/iu;
/** The holders of rights in a line of a licence that asks for all of them: what stands between its topic and the licence. */
const HOLDERS = /^(?:[^:]{1,80}: |[^—]{1,80} — (?:Datenquelle: )?)?(.*?),? CC BY 3\.0/u;
const NOTICE = /© .*?\bdl-de\/by-2-0/u;
/** A holder a line names with the sign. */
const OWNED = /© [^,;()]+/gu;
const BY_NAME = /\s*-Mitwirkende$/u;

type Source = { html: string; readonly text: string; readonly view: InView; readonly notes: Set<string>; overview: boolean };

const link = (href: string | undefined, words: string, rel: string): string => (href === undefined || href === "" ? words : `<a href="${href}" rel="${rel}">${words}</a>`);
const name = (words: string): string => `<span lang="de" translate="no">${words}</span>`;

const publisherOf = (s: Source): string => shortSource(s.text).replace(BY_NAME, "");
/** The words in view of one source, linked to it. `all`: the publishers the line names already, or by their own sources. */
function viewHtml(lang: Lang, s: Source, all: Set<string>): string {
  const c = BLOCKS_COPY[lang].sources;
  const { view } = s;
  const source = FIRST_LINK.exec(s.html)?.[1];
  const licence = LICENCE_LINK.exec(s.html)?.[1];
  const publisher = publisherOf(s);
  const named = (words: string): string => link(source, esc(words), "noopener noreferrer");
  switch (view.form) {
    case "labelled": {
      // a database made of another one names both: "Geometrie: © …"
      const others = [...s.text.matchAll(OWNED)].map((m) => m[0].replace(BY_NAME, "")).filter((n) => !n.includes(publisher) && !publisher.includes(n) && !all.has(n));
      for (const n of others) all.add(n);
      return name(`${named(publisher)}${others.map((n) => `, ${esc(n)}`).join("")} (${link(licence, esc(view.label), "license noopener noreferrer")})`);
    }
    case "unruled": return name(`${named(publisher)} (${link(licence, esc(view.label), "license noopener noreferrer")})`);
    case "consumer": return `${name(`${named(publisher)} (${esc(view.label)})`)}, ${esc(c.consumer)}`;
    case "uncertain": return `${name(`${named(publisher)} (${esc(view.label)})`)}, ${esc(c.uncertain)}`;
    case "holders": return name(named(HOLDERS.exec(s.text)?.[1] ?? s.text));
    case "prescribed": return name(named(`Quelle: ${publisher}`));
    case "notice": return name(named(NOTICE.exec(s.text)?.[0] ?? s.text));
    default: return name(named(publisher));
  }
}

/** Whether a note may stand behind the line: one on the legal frame alone, or one the line's few words in view sum up. */
const noteInside = (s: Source, note: string): boolean => s.overview || s.view.form === "consumer" || s.view.form === "uncertain" || isRvwd(textOf(note));

/** The credits of one card, gathered as they come. */
export class CardSources {
  private readonly sources = new Map<string, Source>();
  /** The sentences on the licence of our own figures and on the copy of a database. */
  private readonly licences = new Set<string>();
  /** The notes no source of the answer carries. */
  private readonly loose = new Map<string, boolean>();
  /** The language of the page they stand on, as they say it. */
  private lang: Lang | null = null;

  /** A whole credit element (`CREDIT_OPENS`); one that broke off holds what came. */
  add(element: string): void {
    const end = element.indexOf(">") + 1;
    const tag = element.slice(0, end);
    const said = LANG.exec(element);
    const lang = said?.[1] ?? said?.[2] ?? "";
    if (isLang(lang)) this.lang = lang;
    if (!/ class="credit[ "]/u.test(tag)) {
      this.licences.add(element);
      return;
    }
    const overview = tag.includes(OVERVIEW);
    const notes: string[] = [];
    const inner = element.slice(end).replace(/<\/(?:p|li)>$/u, "").replace(NOTE, (whole: string) => {
      notes.push(whole.replace(/^(?:<br>|\s)+/u, "").replace("credit__condition", () => C.creditNote));
      return "";
    });
    const html = inner.trim();
    if (html === "") {
      for (const n of notes) this.loose.set(n, overview && this.loose.get(n) !== false);
      return;
    }
    // two sources of one publisher may say the same line and differ in their links alone: the one with its licence's stands
    const text = textOf(html.replace(ENTRY, "").replace(LICENCE, ""));
    const lic = / data-lic="([^"]*)"/u.exec(tag)?.[1];
    const held = this.sources.get(text) ?? { html, text, view: inViewOf(lic === undefined ? null : textOf(lic), text), notes: new Set<string>(), overview: true };
    if (LICENCE.test(html) && !LICENCE.test(held.html)) held.html = html;
    held.overview &&= overview;
    for (const n of notes) held.notes.add(n);
    this.sources.set(text, held);
  }

  /** Whether a source is named, or its note stands, in view beside the line. */
  get names(): boolean {
    const inView = (s: Source): boolean => s.view.form !== "inside" || [...s.notes].some((n) => !noteInside(s, n));
    return [...this.sources.values()].some(inView) || [...this.loose].some(([n, overview]) => !overview && !isRvwd(textOf(n)));
  }

  get empty(): boolean {
    return this.sources.size === 0 && this.licences.size === 0 && this.loose.size === 0;
  }

  /** The line, "" without a credit. `page`: the language where no credit says its own; `said`: the card's own markup, whose notes are not said twice. */
  html(page: Lang, said = ""): string {
    if (this.empty) return "";
    const lang = this.lang ?? page;
    const c = BLOCKS_COPY[lang].sources;
    const all = [...this.sources.values()];
    const words = (note: string): string => note.slice(note.indexOf(">") + 1, note.lastIndexOf("</span>"));
    const told = new Set<string>();
    const open: string[] = [];
    /** A note's place: in view once, unless the card says it or it may stand inside. */
    const placed = (note: string, inside: boolean): string => {
      const w = words(note);
      if (told.has(w) || said.includes(w)) return "";
      told.add(w);
      if (inside) return ` ${note}`;
      open.push(note);
      return "";
    };
    // what must stand in view is placed first, so that the same words of another source do not stand inside
    const own = all.map((s) => [...s.notes].filter((n) => !noteInside(s, n)));
    for (const n of own.flat()) placed(n, false);
    for (const [n, overview] of this.loose) if (!overview && !isRvwd(textOf(n))) placed(n, false);
    const lines = all.map((s) => `<p class="${C.credit}" lang="de">${s.html}${[...s.notes].map((n) => placed(n, true)).join("")}</p>`);
    for (const n of this.loose.keys()) {
      const rest = placed(n, true);
      if (rest !== "") lines.push(`<p class="${C.credit}">${rest.trim()}</p>`);
    }
    const inView = all.filter((s) => s.view.form !== "inside" && !(s.overview && countable(s.view)));
    const counted = all.some((s) => s.view.form !== "inside" && !inView.includes(s));
    const geo = inView.filter((s) => s.view.form === "changed");
    const publishers = new Set(inView.map(publisherOf));
    const names = [...new Map([...inView.filter((s) => s.view.form !== "changed"), ...geo].map((s) => {
      const html = viewHtml(lang, s, publishers);
      return [textOf(html), html] as const;
    })).values()];
    const changed = geo.some((s) => CHANGED.test(s.text)) ? `, ${name("Daten verändert")}` : "";
    const label = counted ? `${esc(c.creditsMore)} (${String(all.length)})` : esc(c.creditsMore);
    return (
      `${open.map((n) => `<p class="sources__note">${n}</p>`).join("")}${SOURCES_LINE.open}><details class="sources"><summary>${label}</summary><div class="sources__list">${lines.join("")}${[...this.licences].join("")}</div></details>` +
      `${names.length === 0 ? "" : `<p class="sources__view">${names.join(" · ")}${changed}</p>`}${SOURCES_LINE.close}`
    );
  }
}

const ELEMENT = new RegExp(`<(p|li)(?:${OVERVIEW})? class="(?:${C.credit}|${C.tileLicence}|qa-answer__note qa-answer__offer)(?=[ "])[\\s\\S]*?</\\1>`, "gu");
/** The credits in a card's `html`, one after the other, for a block that states the card's data. */
export const creditsIn = (html: string): string => [...html.matchAll(ELEMENT)].map(([element]) => element).join("");
/** A card's `html` without its credits. */
export const withoutCredits = (html: string): string => html.replace(ELEMENT, "");
/** Whether the credits hold a source whose licence keeps it, or a note of it, in view. */
export function namesSource(credits: string): boolean {
  const of = new CardSources();
  for (const [element] of credits.matchAll(ELEMENT)) of.add(element);
  return of.names;
}
/** The line of the credits in `html` alone, for a place a script fills (the live maps). */
export function sourcesLineHtml(lang: Lang, html: string): string {
  const of = new CardSources();
  for (const [element] of html.matchAll(ELEMENT)) of.add(element);
  return of.html(lang);
}
