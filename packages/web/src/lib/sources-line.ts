/**
 * The one line of sources of a card, a figure or a page (owner and data-steward, 2026-12-30): a closed native `<details>`
 * that holds the credit of every source, each once and word for word, with its licence, its notes and the licence of our own
 * figures; beside it, never in it (a link inside the control that opens it is hard to use by keyboard), what a licence
 * demands in view, short (`shared/licence-class.ts`), and the few words of what a source's notes warn of
 * (`shared/note-kinds.ts`), after the names they concern. `lib/card-sources.ts` writes it at the end of every card.
 */
import { C, esc, shortSource, textOf } from "@viafrei/design";
import { isLang } from "../i18n/index.js";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { countable, inViewOf, type InView } from "../shared/licence-class.js";
import { aboutOf, type Caution, cautionsIn, CAUTIONS, isNoticeNote } from "../shared/note-kinds.js";
import type { Lang } from "../site/pages.js";
import { BUILT_CREDITS } from "../site/source-list.js";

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
const BASIS = /Datenbasis: Deutscher Wetterdienst(?:, \p{Ll}[\p{Ll} ]*)?/u;
/** A holder a line names with the sign. */
const OWNED = /© [^,;()]+/gu;
const BY_NAME = /\s*-Mitwirkende$/u;

/** A note as it is printed, and the kinds of what it warns of; null: its words name none. */
type Note = { readonly html: string; readonly text: string; readonly cautions: readonly Caution[] | null };
type Source = { html: string; readonly text: string; readonly view: InView; readonly notes: Map<string, Note>; overview: boolean };
/** What stands in view of one or more sources of one name: the name, and the words said after it. */
type Seen = { html: string; readonly words: Set<string>; /** A publisher's own notice, once on a page. */ readonly notice: boolean; /** A word for the data, where no publisher is known. */ readonly topic: boolean };

/** What the lines of a page have shown so far, for its own line, the last. */
export class PageView {
  /** The names in view (`keyOf`), and the notes that stand open. */
  readonly shown = new Set<string>();
  /** The publishers a number stands for. */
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
/** Whether a note of a figure in the card stands whole in view: nobody has said yet in which few words it may. */
const isOpen = (n: Note): boolean => n.cautions === null && !isNoticeNote(n.text);
/** Kinds in the order they are said; "may be inaccurate" says more than "no warranty". */
const ordered = (said: ReadonlySet<Caution | null | undefined>): readonly Caution[] => CAUTIONS.filter((k) => said.has(k) && !(k === "no_warranty" && said.has("uncertain")));
/** The kinds a source's words in view say: those of its licence and of its notes, but for a note `told` in the card itself. */
function cautionsOfSource(s: Source, told: (n: Note) => boolean = () => false): readonly Caution[] {
  return ordered(new Set([s.view.caution, ...(s.overview ? [] : [...s.notes.values()].flatMap((n) => (told(n) ? [] : n.cautions)))]));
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

  /** Whether a source is named, or something its notes say stands, in view beside the line. */
  get names(): boolean {
    const inView = (s: Source): boolean => s.view.form !== "inside" || cautionsOfSource(s).length > 0 || (!s.overview && [...s.notes.values()].some((n) => isOpen(n) || isNoticeNote(n.text)));
    return [...this.sources.values()].some(inView) || [...this.loose.values()].some((x) => !x.overview && (x.note.cautions === null || x.note.cautions.length > 0));
  }

  get empty(): boolean {
    return this.sources.size === 0 && this.licences.size === 0 && this.loose.size === 0;
  }

  /** The source of the line a loose note belongs to: the one it names, or the only one there is. */
  private ownerOf(n: Note): Source | undefined {
    const all = [...this.sources.values()];
    return all.find((s) => n.text.includes(keyOf(publisherOf(s)))) ?? (all.length === 1 ? all[0] : undefined);
  }

  /** What stands in view beside the line: names, each once, the words said after the last name they concern, then the notices. */
  private seen(lang: Lang, { said = "", page, counts, lasts, last }: Place): string {
    const c = BLOCKS_COPY[lang].sources;
    const all = [...this.sources.values()];
    const printed = (n: Note): boolean => said.includes(esc(n.text));
    // a kind whose words the card says at its data itself is not said again
    const unsaid = (kinds: Iterable<Caution | null>): readonly Caution[] => ordered(new Set([...kinds].filter((k) => !said.includes(` data-said="${k}"`))));
    const loose = [...this.loose.values()].filter((x) => !x.overview && !printed(x.note)).map((x) => x.note);
    const kindsOf = (s: Source): readonly Caution[] => unsaid([...cautionsOfSource(s, printed), ...loose.filter((n) => this.ownerOf(n) === s).flatMap((n) => n.cautions)]);
    const shown = all.filter((s) => kindsOf(s).length > 0 || (s.view.form !== "inside" && !isCounted(s, last ? page : null)));
    if (counts && page) for (const s of all) if (isCounted(s, null)) page.counted.add(keyOf(publisherOf(s)));
    // data changed under the GeoNutzV: said once for all of its publishers
    const changed = shown.some((s) => s.view.form === "changed" && CHANGED.test(s.text));
    const publishers = new Set(shown.map(publisherOf));
    const names = new Map<string, Seen>();
    const add = (html: string, words: readonly string[], o: { readonly notice?: boolean; readonly topic?: boolean; readonly asksMore?: boolean } = {}): void => {
      const key = o.notice === true ? textOf(html) : keyOf(textOf(html));
      const held = names.get(key) ?? { html, words: new Set<string>(), notice: o.notice === true, topic: o.topic === true };
      // one publisher under two licences: as the one that asks for more names it; its data as it is before what was made of it
      if (o.asksMore === true) held.html = html;
      for (const w of words) held.words.add(w);
      names.set(key, held);
    };
    const cautioned = (kinds: readonly Caution[]): string[] => kinds.map((k) => esc(c.caution[k]));
    for (const s of shown) add(viewHtml(s, publishers), [...(changed && s.view.form === "changed" ? [name("Daten verändert")] : []), ...cautioned(kindsOf(s))], { notice: s.view.form === "notice", asksMore: s.view.form === "changed" || (s.view.form === "prescribed" && !BASIS.test(s.text)) });
    // a note no source of the line carries: after its publisher as the register knows it, else after a word for its data
    for (const n of loose.filter((x) => this.ownerOf(x) === undefined)) {
      const kinds = unsaid(n.cautions ?? []);
      // on the legal frame alone, or said at the data itself: nothing is left to say, and no name either
      if (kinds.length === 0) continue;
      // a publisher with a condition of its own; one that a note only mentions has not written it
      const own = BUILT_CREDITS.find((x) => x.condition === n.text) ?? BUILT_CREDITS.find((x) => x.condition !== null && n.text.includes(shortSource(x.text)));
      add(own === undefined ? esc(c.about[aboutOf(kinds)]) : name(esc(shortSource(own.text))), cautioned(kinds), { topic: own === undefined });
    }
    for (const n of [...all.filter((s) => !s.overview).flatMap((s) => [...s.notes.values()]), ...loose]) if (isNoticeNote(n.text) && !printed(n)) add(name(esc(n.text)), [], { notice: true });
    // the page's own line leaves out a name, and with it its words, that a line above has in view
    const marks = (key: string, x: Seen): readonly string[] => (x.topic ? [...x.words].map((w) => `${key}: ${w}`) : [key]);
    if (last) for (const [key, x] of names) if (marks(key, x).every((k) => page?.shown.has(k) === true)) names.delete(key);
    if (counts && page) for (const [key, x] of names) if (!x.notice) for (const k of marks(key, x)) page.shown.add(k);
    // names with the same words stand together, those without first
    const order = [...new Set([...names.values()].map((x) => [...x.words].join("|")))].sort((x, y) => Number(x !== "") - Number(y !== ""));
    const sorted = order.flatMap((key) => [...names.values()].filter((x) => !x.notice && [...x.words].join("|") === key));
    const end = new Map(sorted.flatMap((x, i) => [...x.words].map((w) => [w, i] as const)));
    const parts = sorted.flatMap((x, i) => {
      const now = [...x.words].filter((w) => end.get(w) === i);
      if (now.length === 0) return x.topic ? [] : [x.html];
      return [`${x.html}${x.topic ? ":" : ","} ${now.join("; ")}`];
    });
    for (const [words, x] of names) if (x.notice && holds(words, page, lasts)) parts.push(`<span class="sources__notice">${x.html}</span>`);
    return parts.join(" · ");
  }

  /** The line, "" without a credit. `fallback`: the language where no credit says its own. */
  html(fallback: Lang, place: Place): string {
    if (this.empty) return "";
    const lang = this.lang ?? fallback;
    const c = BLOCKS_COPY[lang].sources;
    const { said = "", page, counts, last } = place;
    const all = [...this.sources.values()];
    const told = new Set<string>();
    const placed = (n: Note): string => {
      if (told.has(n.text) || said.includes(n.html.slice(n.html.indexOf(">") + 1, n.html.lastIndexOf("</span>")))) return "";
      told.add(n.text);
      return ` ${n.html}`;
    };
    // what must stand in view whole is placed first, so that the same words of another source do not stand inside
    const notes = [...all.filter((s) => !s.overview).flatMap((s) => [...s.notes.values()]), ...[...this.loose.values()].filter((x) => !x.overview).map((x) => x.note)];
    const open = notes.filter((n) => isOpen(n) && !(last && page?.shown.has(n.text) === true));
    if (counts && page) for (const n of open) page.shown.add(n.text);
    const opened = open.map(placed).filter((n) => n !== "").map((n) => n.trim());
    const inside = (of: readonly Note[]): string => of.map(placed).join("");
    const lines = all.map((s) => `<p class="${C.credit}" lang="de">${s.html}${inside([...s.notes.values()])}</p>`);
    for (const { note } of this.loose.values()) {
      const rest = inside([note]);
      if (rest !== "") lines.push(`<p class="${C.credit}">${rest.trim()}</p>`);
    }
    const list = lines.join("") + [...this.licences].join("");
    const counted = all.some((s) => isCounted(s, last ? page : null));
    const label = esc(list.includes(`class="${C.creditNote}"`) ? c.creditsNotes : c.creditsMore) + (counted ? ` (${String(all.length)})` : "");
    const view = this.seen(lang, place);
    return (
      `${opened.map((n) => `<p class="sources__note">${n}</p>`).join("")}${SOURCES_LINE.open}><details class="sources"><summary>${label}</summary><div class="sources__list">${list}</div></details>` +
      `${view === "" ? "" : `<p class="sources__view">${view}</p>`}${SOURCES_LINE.close}`
    );
  }
}

/** Whether a number stands for the source's name: a sum's, or, on the page's own line, one a line above counted (`page`). */
const isCounted = (s: Source, page: PageView | null): boolean => s.view.form !== "inside" && countable(s.view) && (s.overview || page?.counted.has(keyOf(publisherOf(s))) === true);
/** Whether a line holds a publisher's own notice in view: the first of a page that lasts; a part loaded into one holds none. */
function holds(words: string, page: PageView | null, lasts: boolean | undefined): boolean {
  if (page === null || page.notices.has(words)) return false;
  (lasts === true ? page.notices : page.owed).add(words);
  return lasts === true;
}

const ELEMENT = new RegExp(`<(p|li)(?: data-page="[a-z]+")?(?:${OVERVIEW})? class="(?:${C.credit}|${C.tileLicence}|qa-answer__note qa-answer__offer)(?=[ "])[\\s\\S]*?</\\1>`, "gu");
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
/** The line of the credits in `html` alone, for a place a script fills (the live maps): a publisher's own notice stands on the page's line. */
export function sourcesLineHtml(lang: Lang, html: string): string {
  const of = new CardSources();
  for (const [element] of html.matchAll(ELEMENT)) of.add(element);
  return of.html(lang, { page: null });
}
