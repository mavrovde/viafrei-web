/**
 * The credits of a page, from this one place (data-steward 2026-12-30): every block writes its own (`blocks/common.ts`
 * `sourcesFoot`: the publishers' names, the lines that stay in view, the others folded), and as the page leaves the folded
 * ones move to one list at the page's foot, each once and word for word, the names in the block linking there. The Open
 * Database License's line stands whole at the first block that shows it, short at the later ones. A part loaded into a page
 * keeps its own lines: its page's foot may not hold them.
 */
import { C, esc, shortSource, textOf } from "@viafrei/design";
import { shortCredit } from "../shared/credit-lines.js";
import { ADAPTER_LICENCE } from "../site/adapter-licence.js";

/** Where the page's list stands, and what it is called: `Base.astro` writes it at the end of `main`. */
export const pageCreditsSlot = (label: string): string => `<!--page-credits:${esc(label)}-->`;
const SLOT = /<!--page-credits:([^>]*)-->/u;
const PAGE_CREDITS_ID = "page-sources";

const FOLD = '<details class="sources"><summary>';
const FOLD_END = "</details>";
const NAMES = '<p class="sources__line"';
const P_END = "</p>";
/** How every credit line begins, whatever its modifier. */
const LINE = ["<p class=", C.credit].join('"');
const ODBL_NAME = "ODbL";
const ODBL = /Open Database License|ODbL/u;

/** The elements this rewrite reads whole: a piece of a page never ends inside one (`lib/html-stream.ts`). */
export const CREDIT_FORMS = [
  { open: NAMES, close: FOLD_END },
  { open: FOLD, close: FOLD_END },
  { open: LINE, close: P_END },
] as const;

/** The addresses of a line's first two links: its source and the text of its licence. */
const TWO_LINKS = / href="([^"]*)"[\s\S]*? href="([^"]*)"/u;
const link = (words: string): string => `<a href="#${PAGE_CREDITS_ID}">${words}</a>`;

/** The short form of an ODbL line that stood whole on the page before: whose data, linked, and the licence, linked. One with a condition of use stays whole. */
function shortLine(line: string): string {
  const links = TWO_LINKS.exec(line);
  const body = textOf(/<a [^>]*>([\s\S]*?)<\/a>/u.exec(line)?.[1] ?? "");
  if (links === null || !ODBL.test(body) || line.includes("credit__note")) return line;
  return shortCredit(esc(shortSource(body)), links[1] ?? "", links[2] ?? "", ODBL_NAME);
}

const BLOCK = /<(p|div|li)\b[^>]*>[\s\S]*?<\/\1>/gu;
/** A line of the register is an item of its block's list (`CreditItem`): a line like the others in the page's. */
const asLine = (block: string): string => (block.startsWith("<li") ? `${LINE}" lang="de">${block.slice(block.indexOf(">") + 1, -"</li>".length)}${P_END}` : block);
/** The link to a source's entry: two sources of one publisher may say the same line and differ in it alone. */
const ENTRY = / · <a class="credit__entry"[^>]*>[^<]*<\/a>/u;

/** The page's list: each line once, behind it the sentence on our adapted figures where a block says it of that source. */
class CreditList {
  private readonly lines = new Map<string, { readonly line: string; adapted: string }>();

  /** The lines of a fold; `view`: the lines in view above it, of which an adapted source's stands in the list too, with its sentence. */
  add(folded: string, view: string): void {
    let of = (view.match(BLOCK) ?? []).find((b) => ODBL.test(b)) ?? "";
    for (const block of (folded.match(BLOCK) ?? []).map(asLine)) {
      const adapted = !block.startsWith(LINE) && block.includes(ADAPTER_LICENCE.url);
      if (!adapted) of = block;
      const key = of.replace(ENTRY, "");
      const held = this.lines.get(key) ?? { line: of, adapted: "" };
      if (adapted) held.adapted = block;
      this.lines.set(key, held);
    }
  }
  html(): string {
    return [...this.lines.values()].map((x) => x.line + x.adapted).join("");
  }
}

/** What `indexOf` answers of a text that is not there. */
const NONE = -1;

/** What stands before a fold, from `from` on: where its block's names begin, what they say, and the lines in view between them and the fold. A fold without names is said by its own words, `called`. */
function beforeFold(html: string, from: number, fold: number, called: string): { readonly at: number; readonly said: string; readonly view: string } {
  const at = html.lastIndexOf(NAMES, fold);
  if (at < from) return { at: fold, said: called, view: "" };
  const open = html.indexOf(">", at) + 1;
  const end = html.indexOf(P_END, open);
  return { at, said: / data-overview="([^"]*)"/u.exec(html.slice(at, open))?.[1] ?? html.slice(open, end), view: html.slice(end + P_END.length, fold) };
}

type PageCredits = {
  /** The next piece of the document, rewritten. */
  readonly piece: (html: string) => string;
  /** The list of a document that ended before the place for it came (its render broke off): the folds have left without their lines. */
  readonly rest: () => string;
};
/** `CREDIT_FORMS` over a document that arrives in pieces, each holding every element it starts whole; the last one may break off inside one. `document` false: a part loaded into a page. */
export function pageCreditsRewriter(document: boolean): PageCredits {
  if (!document) return { piece: (html) => html, rest: () => "" };
  const list = new CreditList();
  const whole = new Set<string>();
  let any = false;
  let placed = false;
  /** What the page calls such a list: the last fold's own words, for a page that broke off before its list's. */
  let called = "";
  const listHtml = (label: string): string => (!any ? "" : `<div class="wrap pagesources"><details class="sources"><summary>${label}</summary><div class="pagesources__list" id="${PAGE_CREDITS_ID}">${list.html()}</div></details></div>`);
  /** The lines in view: an ODbL one that the page has said whole is short from then on. */
  const inView = (html: string): string => {
    let out = "";
    let from = 0;
    for (let at = html.indexOf(LINE); at !== NONE; at = html.indexOf(LINE, from)) {
      const close = html.indexOf(P_END, at);
      if (close === NONE) break;
      const end = close + P_END.length;
      const line = html.slice(at, end);
      const said = whole.has(line);
      whole.add(line);
      out += html.slice(from, at) + (said ? shortLine(line) : line);
      from = end;
    }
    return out + html.slice(from);
  };
  const piece = (html: string): string => {
    let out = "";
    let from = 0;
    for (let fold = html.indexOf(FOLD); fold !== NONE; fold = html.indexOf(FOLD, from)) {
      const close = html.indexOf(FOLD_END, fold);
      // broken off inside the fold: it holds the lines that came
      const end = close === NONE ? html.length : close;
      const summary = html.indexOf("</summary>", fold);
      if (summary === NONE) break;
      any = true;
      called = html.slice(fold + FOLD.length, summary);
      const { at, said, view } = beforeFold(html, from, fold, called);
      list.add(html.slice(summary, end), view);
      out += `${inView(html.slice(from, at))}<p class="sources__line">${link(said)}</p>${inView(view)}`;
      from = Math.min(html.length, end + FOLD_END.length);
    }
    out += inView(html.slice(from));
    // a function: a credit's own "$&" is text
    return out.replace(SLOT, (_, label: string) => {
      placed = true;
      return listHtml(label);
    });
  };
  return { piece, rest: () => (placed ? "" : listHtml(called)) };
}
