/**
 * The one line of sources of a card, a figure or a page (owner and data-steward, 2026-12-30): a closed native `<details>`
 * that holds the credit of every source, each once and word for word, with its licence, its notes and the licence of our own
 * figures; beside it, never in it (a link inside the control that opens it is hard to use by keyboard), the short names a
 * licence demands in view (`shared/licence-class.ts`), and the few words of a note that changes what a figure says
 * (`shared/note-kinds.ts`), after the name they concern. `lib/card-sources.ts` writes it at the end of every card.
 *
 * This is the one place that decides what stands in view, for a page as served, a part of one, a card read anew and a
 * place a script fills (owner 2026-12-30):
 *  - only the name of a source a row or a figure in the card comes from; one that was only asked is marked (`overviewOf`);
 *  - the line with its names never takes more than two rows of a phone 360 px wide (`fits`). The names are placed in the order the
 *    law asks for them; one that finds no room stands inside with the rest, and the line says how many sources it holds.
 */
import { C, esc, shortSource, textOf } from "@viafrei/design";
import { isLang } from "../i18n/index.js";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { inViewOf, type InView, rankOf } from "../shared/licence-class.js";
import { AT_FIGURE, type Caution, cautionsIn, type FigureCaution, isNoticeNote } from "../shared/note-kinds.js";
import { textWidth } from "../shared/text-width.js";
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
/** The mark on the credits of sources that were asked, but have no row and no figure of their own in the card. */
const OVERVIEW = " data-overview";
const CREDIT_TAG = new RegExp(`<(p|li) class="${C.credit}(?=[ "])`, "gu");
/** The credits in `html` as those of sources that were only asked (a lamp, a zero, a total, an answer that does not say whose rows it gives): named inside the line alone. */
export const overviewOf = (html: string): string => html.replace(CREDIT_TAG, (open, tag: string) => `<${tag}${OVERVIEW} ${open.slice(tag.length + 2)}`);
/** The credits of `n` sources of an answer that does not say which of them its rows and figures are from: of several none is named in view; a single one gave them all. */
export const unsaidOf = (n: number, html: string): string => (n > 1 ? overviewOf(html) : html);
/**
 * The mark on the credits a page gives for itself, beside those of its cards: their line names in view only what no line
 * above it does. `end`: they stand on the page's own line, its last; `here`: the page has a list for them.
 */
const PAGE = { end: ' data-page="end"', here: ' data-page="here"' } as const;
type PagePlace = keyof typeof PAGE;
const ANY_TAG = new RegExp(`<(p|li)(?=(?:${OVERVIEW})? class="(?:${C.credit}|${C.tileLicence}|qa-answer__note qa-answer__offer)[ "])`, "gu");
export const pageCreditsOf = (html: string, at: PagePlace): string => html.replace(ANY_TAG, (open) => open + PAGE[at]);
export const pagePlaceOf = (tag: string): PagePlace | null => (tag.includes(PAGE.end) ? "end" : tag.includes(PAGE.here) ? "here" : null);
/** The credits so marked: those of a sum (`overviewOf`), of a page (`pageCreditsOf`), of both. */
export const MARKED_OPENS = [OVERVIEW, ...Object.values(PAGE).flatMap((x) => [x, x + OVERVIEW])].flatMap((mark) => CREDIT_OPENS.map((x) => ({ open: x.open.replace(" ", () => `${mark} `), close: x.close })));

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
const NOTICE = /© BKG\b.*?\bdl-de\/by-2-0/u;
/** What the DWD prescribes for its data once it was changed, in place of "Quelle: …". */
const BASIS = /(Datenbasis: Deutscher Wetterdienst)(?:, \p{Ll}[\p{Ll} ]*)?/u;
/** A holder a line names with the sign. */
const OWNED = /© [^,;()]+/gu;
const BY_NAME = /\s*-Mitwirkende$/u;

/** A note as it is printed, and the kinds of what it warns of; null: its words name none. */
type Note = { readonly html: string; readonly text: string; readonly cautions: readonly Caution[] | null };
type Source = { html: string; readonly text: string; readonly view: InView; readonly notes: Map<string, Note>; overview: boolean };
/** What may stand in view of one or more sources of one name: the name, and the words said after it. */
type Seen = { html: string; /** The name without the words on what was made of the data, where the law words both as one. */ short: string; rank: number; /** "Daten verändert": the name is not said without it. */ changed: boolean; readonly words: Set<FigureCaution>; /** A publisher's own notice, once on a page. */ readonly notice: boolean };
type Named = readonly [key: string, seen: Seen];

/** What the lines of a page have shown so far, for its own line, the last. */
export class PageView {
  /** The names in view (`keyOf`). */
  readonly shown = new Set<string>();
  /** The publishers a line names inside alone, and says so by its number. */
  readonly counted = new Set<string>();
  /** The publishers' own notices in view, and those a line held back because it may be replaced or stands folded. */
  readonly notices = new Set<string>();
  readonly owed = new Set<string>();
}
/** Where a line stands. */
type Place = {
  /** The card's own markup, whose notes are not said twice. */
  readonly said?: string;
  /** Null in a part loaded into a page. */
  readonly page: PageView | null;
  /** Nobody has to open it, and no refresh of its card replaces it: what it names counts as shown. */
  readonly counts?: boolean;
  /** Nor does a script fill its box anew: a publisher's own notice may stand on it. */
  readonly lasts?: boolean;
  /** The page's own line. */
  readonly last?: boolean;
};
/** A publisher under one name, whatever sign, article, year, account or word on its data stands with it in a source's line. */
const keyOf = (words: string): string => words.replace(/^Datenbasis: ([^,]+).*$/u, "$1").replace(/^(?:Quelle: |© )+/u, "").replace(/ \| .*$/u, "").replace(/ 20\d\d$/u, "").replace(/^(?:Der|Die|Das) /u, "");
/** A publisher's own notice in a credit's text. */
export const noticeIn = (text: string): string | null => NOTICE.exec(text)?.[0] ?? null;

const link = (href: string | undefined, words: string, rel: string): string => (href === undefined || href === "" ? words : `<a href="${href}" rel="${rel}">${words}</a>`);
const name = (words: string): string => `<span lang="de" translate="no">${words}</span>`;

const publisherOf = (s: Source): string => shortSource(s.text).replace(BY_NAME, "");
const nameKey = (s: Source): string => keyOf(publisherOf(s));
/** The words in view of one source, linked to it. `all`: the publishers the line names already, or by their own sources. */
function viewHtml(s: Source, all: Set<string>): string {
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
    case "cautioned": return name(`${named(publisher)} (${esc(view.label)})`);
    case "holders": return name(named(HOLDERS.exec(s.text)?.[1] ?? s.text));
    case "prescribed": return name(named(BASIS.exec(s.text)?.[0] ?? `Quelle: ${publisher}`));
    case "notice": return name(named(noticeIn(s.text) ?? s.text));
    default: return name(named(publisher));
  }
}

const KINDS = / data-kinds="[^"]*"/u;
function noteOf(html: string): Note {
  const text = textOf(html);
  return { html: html.replace(KINDS, ""), text, cautions: cautionsIn(html, text) };
}
/** The kinds of `said` that change what a figure says, in the order they are said. */
const atFigure = (said: Iterable<Caution | null | undefined>): readonly FigureCaution[] => {
  const kinds = new Set(said);
  return AT_FIGURE.filter((k) => kinds.has(k));
};
/** A phone 360 px wide, less the page's margins and those of a tile, the wider ones: what a row of the line holds, px; the mark before the closed line, the space after it. */
const ROW_W = 278;
const MARK_W = 15;
const GAP_W = 12;
/** Whether the closed line's `label` and the names after it (`words`) take two rows of a phone at most, broken as words are (the styles let them run on in its row). */
export function fits(label: string, words: string): boolean {
  let row = 1;
  let x = MARK_W;
  const place = (text: string): void => {
    for (const word of text.split(" ").filter((w) => w !== "")) {
      const w = textWidth(word);
      if (x > 0 && x + w > ROW_W) [row, x] = [row + 1, 0];
      x += w + textWidth(" ");
    }
  };
  place(label);
  // a label that takes both rows leaves no room beside it
  if (row > 1) return words === "";
  x += GAP_W;
  place(words);
  return row <= 2;
}

/** The names as they stand in view: those with the same words together, those without first, the words after the last name they concern; the notices at the end. */
function viewOf(names: readonly Named[], caution: Readonly<Record<FigureCaution, string>>): string {
  // data changed under the GeoNutzV: said once for all of its publishers
  const said = names.filter(([, x]) => !x.notice).map(([, x]) => ({ html: x.html, words: [...(x.changed ? [name("Daten verändert")] : []), ...AT_FIGURE.filter((k) => x.words.has(k)).map((k) => esc(caution[k]))] }));
  const order = [...new Set(said.map((x) => x.words.join("|")))].sort((x, y) => Number(x !== "") - Number(y !== ""));
  const sorted = order.flatMap((key) => said.filter((x) => x.words.join("|") === key));
  const end = new Map(sorted.flatMap((x, i) => x.words.map((w) => [w, i] as const)));
  const parts = sorted.map((x, i) => {
    const now = x.words.filter((w) => end.get(w) === i);
    return now.length === 0 ? x.html : `${x.html}, ${now.join("; ")}`;
  });
  return [...parts, ...names.filter(([, x]) => x.notice).map(([, x]) => `<span class="sources__notice">${x.html}</span>`)].join(" · ");
}

/** The credits of one card, gathered as they come. */
export class CardSources {
  private readonly sources = new Map<string, Source>();
  /** The sentences on the licence of our own figures and on the copy of a database. */
  private readonly licences = new Set<string>();
  /** The notes no source of the answer carries. */
  private readonly loose = new Map<string, { readonly note: Note; overview: boolean }>();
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
      this.licences.add(element.replace(/ data-page="[a-z]+"/u, ""));
      return;
    }
    const overview = tag.includes(OVERVIEW);
    const notes: string[] = [];
    const html = element.slice(end).replace(/<\/(?:p|li)>$/u, "").replace(NOTE, (whole: string) => {
      notes.push(whole.replace(/^(?:<br>|\s)+/u, "").replace("credit__condition", () => C.creditNote));
      return "";
    });
    if (html === "") {
      for (const n of notes.map(noteOf)) this.loose.set(n.text, { note: n, overview: overview && this.loose.get(n.text)?.overview !== false });
      return;
    }
    // two sources of one publisher may say the same line and differ in their links alone: the one with its licence's stands
    const text = textOf(html.replace(ENTRY, "").replace(LICENCE, ""));
    const lic = / data-lic="([^"]*)"/u.exec(tag)?.[1];
    const held = this.sources.get(text) ?? { html, text, view: inViewOf(lic === undefined ? null : textOf(lic), text), notes: new Map<string, Note>(), overview: true };
    if (LICENCE.test(html) && !LICENCE.test(held.html)) held.html = html;
    held.overview &&= overview;
    for (const n of notes.map(noteOf)) if (!held.notes.has(n.text)) held.notes.set(n.text, n);
    this.sources.set(text, held);
  }

  /**
   * Whether these credits must be read with what they credit: a licence asks for a name, in view or by the line's number, or a
   * note says something of the figure. What is quoted without its line (a search result) leaves such a figure out.
   */
  get names(): boolean {
    const says = (n: Note): boolean => n.cautions === null || n.cautions.length > 0;
    return [...this.sources.values()].some((s) => s.view.form !== "inside" || (!s.overview && [...s.notes.values()].some(says))) || [...this.loose.values()].some((x) => !x.overview && says(x.note));
  }

  get empty(): boolean {
    return this.sources.size === 0 && this.licences.size === 0 && this.loose.size === 0;
  }

  /** The source of the line a loose note belongs to: the one it names, or the only one there is. */
  private ownerOf(n: Note): Source | undefined {
    const all = [...this.sources.values()];
    return all.find((s) => n.text.includes(nameKey(s))) ?? (all.length === 1 ? all[0] : undefined);
  }

  /** What may stand in view beside the line, each name once, the one the law asks for first. */
  private wanted(said: string): readonly Named[] {
    const all = [...this.sources.values()].filter((s) => !s.overview);
    const loose = [...this.loose.values()].filter((x) => !x.overview).map((x) => x.note);
    // a note the card prints at its data is not said again
    const printed = (n: Note): boolean => said.includes(esc(n.text));
    const kindsOf = (s: Source): readonly FigureCaution[] =>
      atFigure([s.view.caution, ...[...s.notes.values(), ...loose.filter((n) => this.ownerOf(n) === s)].flatMap((n) => (printed(n) ? [] : n.cautions))]);
    const shown = all.filter((s) => s.view.form !== "inside" || kindsOf(s).length > 0);
    const publishers = new Set(shown.map(publisherOf));
    const names = new Map<string, Seen>();
    const add = (key: string, html: string, x: Omit<Seen, "html" | "words" | "short">, words: readonly FigureCaution[], asksMore: boolean, short = html): void => {
      const held = names.get(key) ?? { ...x, html, short, words: new Set<FigureCaution>() };
      // one publisher under two licences: as the one that asks for more names it; its data as it is before what was made of it
      if (asksMore) held.html = held.short = html;
      held.rank = Math.min(held.rank, x.rank);
      held.changed ||= x.changed;
      for (const w of words) held.words.add(w);
      names.set(key, held);
    };
    for (const s of shown) {
      const html = viewHtml(s, publishers);
      const [notice, geo] = [s.view.form === "notice", s.view.form === "changed"];
      const [whole = "", basis = ""] = BASIS.exec(textOf(html)) ?? [];
      add(notice ? textOf(html) : nameKey(s), html, { rank: rankOf(s.view), notice, changed: geo && CHANGED.test(s.text) }, kindsOf(s), geo || (s.view.form === "prescribed" && !BASIS.test(s.text)), html.replace(whole, basis));
    }
    for (const n of [...all.flatMap((s) => [...s.notes.values()]), ...loose]) if (isNoticeNote(n.text) && !printed(n)) add(n.text, name(esc(n.text)), { rank: 0, notice: true, changed: false }, [], false);
    return [...names].sort(([, a], [, b]) => a.rank - b.rank);
  }

  /** The line, "" without a credit. `fallback`: the language where no credit says its own. */
  html(fallback: Lang, place: Place): string {
    if (this.empty) return "";
    const lang = this.lang ?? fallback;
    const c = BLOCKS_COPY[lang].sources;
    const { said = "", page, counts, lasts, last } = place;
    const all = [...this.sources.values()];
    const told = new Set<string>();
    const inside = (of: Iterable<Note>): string =>
      [...of].map((n) => {
        if (told.has(n.text) || said.includes(n.html.slice(n.html.indexOf(">") + 1, n.html.lastIndexOf("</span>")))) return "";
        told.add(n.text);
        return ` ${n.html}`;
      }).join("");
    const lines = all.map((s) => `<p class="${C.credit}" lang="de">${s.html}${inside(s.notes.values())}</p>`);
    for (const { note } of this.loose.values()) {
      const rest = inside([note]);
      if (rest !== "") lines.push(`<p class="${C.credit}">${rest.trim()}</p>`);
    }
    const list = lines.join("") + [...this.licences].join("");

    // the page's own line leaves out what a line above it has in view, or says by its number
    const above = (key: string): boolean => last === true && (page?.shown.has(key) === true || page?.counted.has(key) === true);
    // a publisher's own notice stands once on every page that holds its data, whoever only asked it
    for (const s of all) if (s.overview && s.view.form === "notice") page?.owed.add(textOf(viewHtml(s, new Set())));
    /** The names a licence asks for that `names` leaves inside. */
    const keys = all.filter((s) => s.view.form !== "inside" && s.view.form !== "notice").map(nameKey).filter((key) => !above(key));
    const leftBy = (names: readonly Named[]): readonly string[] => keys.filter((key) => !names.some(([k]) => k === key));
    const labelOf = (names: readonly Named[]): string => c.creditsMore + (leftBy(names).length > 0 ? ` (${String(all.length)})` : "");
    let chosen: readonly Named[] = [];
    // a publisher's notice may stand on another line of the page: it takes no other name's room, but on the page's last
    const wanted = this.wanted(said);
    for (const [key, x] of last === true ? wanted : [...wanted.filter(([, y]) => !y.notice), ...wanted.filter(([, y]) => y.notice)]) {
      if (above(key) || (x.notice && page?.notices.has(key) !== false)) continue;
      if (x.notice && lasts !== true) {
        page?.owed.add(key);
        continue;
      }
      // with its words, else the name alone, at last without what was made of its data; the number is reckoned in while names are left inside
      const bare = { ...x, words: new Set<FigureCaution>() };
      const room = [x, bare, { ...bare, html: x.short }].map((y): readonly Named[] => [...chosen, [key, y]]).find((names) => fits(labelOf(names), textOf(viewOf(names, c.caution))));
      if (room !== undefined) chosen = room;
      else if (x.notice) page?.owed.add(key);
    }
    for (const [key, x] of chosen) if (x.notice) page?.notices.add(key);
    if (counts === true) {
      for (const [key, x] of chosen) if (!x.notice) page?.shown.add(key);
      for (const key of leftBy(chosen)) page?.counted.add(key);
    }
    const view = viewOf(chosen, c.caution);
    return (
      `${SOURCES_LINE.open}><details class="sources"><summary>${esc(labelOf(chosen))}</summary><div class="sources__list">${list}</div></details>` +
      `${view === "" ? "" : `<p class="sources__view">${view}</p>`}${SOURCES_LINE.close}`
    );
  }
}

const ELEMENT = new RegExp(`<(p|li)(?: data-page="[a-z]+")?(?:${OVERVIEW})? class="(?:${C.credit}|${C.tileLicence}|qa-answer__note qa-answer__offer)(?=[ "])[\\s\\S]*?</\\1>`, "gu");
/** The credits in a card's `html`, one after the other, for a block that states the card's data. */
export const creditsIn = (html: string): string => [...html.matchAll(ELEMENT)].map(([element]) => element).join("");
/** A card's `html` without its credits. */
export const withoutCredits = (html: string): string => html.replace(ELEMENT, "");
/** Whether what the credits are for must not be quoted without them (`CardSources.names`). */
export function namesSource(credits: string): boolean {
  const of = new CardSources();
  for (const [element] of credits.matchAll(ELEMENT)) of.add(element);
  return of.names;
}
/** The line of the credits in `html` alone, for a place a script fills (the live maps): a publisher's own notice stands on the page's line. */
export function sourcesLineHtml(lang: Lang, html: string): string {
  const of = new CardSources();
  for (const [element] of html.matchAll(ELEMENT)) of.add(element);
  return of.html(lang, { page: null });
}
