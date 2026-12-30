/**
 * The credits of a page, from this one place (data-steward 2026-12-30): every block writes its own (`blocks/common.ts`
 * `sourcesFoot`: the publishers' names, the lines that stay in view, the others folded), and as the page leaves the folded
 * ones move to one list at the page's foot, each once and word for word, the names in the block linking there. The Open
 * Database License's line stands whole at the first block that shows it, short at the later ones. A part loaded into a page
 * keeps its own lines: its page's foot may not hold them.
 */
import { C, esc, shortSource } from "@viafrei/design";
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

const hrefs = (html: string): readonly string[] => [...html.matchAll(/ href="([^"]*)"/gu)].map((m) => m[1] ?? "");
const textOf = (html: string): string => html.replace(/<[^>]*>/gu, "");
const link = (words: string): string => `<a href="#${PAGE_CREDITS_ID}">${words}</a>`;

/** The short form of an ODbL line that stood whole on the page before: whose data, linked, and the licence, linked. One with a condition of use stays whole. */
function shortLine(line: string): string {
  const [source, licence] = hrefs(line);
  const body = textOf(/<a [^>]*>([\s\S]*?)<\/a>/u.exec(line)?.[1] ?? "");
  if (source === undefined || licence === undefined || !ODBL.test(body) || line.includes("credit__note")) return line;
  return shortCredit(shortSource(body), source, licence, ODBL_NAME);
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

/** `CREDIT_FORMS` over a document that arrives in pieces, each holding every element it starts whole. `document` false: a part loaded into a page. */
export function pageCreditsRewriter(document: boolean): (piece: string) => string {
  if (!document) return (html) => html;
  const list = new CreditList();
  const whole = new Set<string>();
  let any = false;
  /** The lines in view: an ODbL one that the page has said whole is short from then on. */
  const inView = (html: string): string => {
    let out = "";
    let from = 0;
    for (let at = html.indexOf(LINE); at >= 0; at = html.indexOf(LINE, from)) {
      const end = html.indexOf(P_END, at) + P_END.length;
      const line = html.slice(at, end);
      const said = whole.has(line);
      whole.add(line);
      out += html.slice(from, at) + (said ? shortLine(line) : line);
      from = end;
    }
    return out + html.slice(from);
  };
  return (html) => {
    let out = "";
    let from = 0;
    for (let fold = html.indexOf(FOLD); fold >= 0; fold = html.indexOf(FOLD, from)) {
      const end = html.indexOf(FOLD_END, fold);
      const names = html.lastIndexOf(NAMES, fold);
      const at = names < from ? fold : names;
      const summary = html.indexOf("</summary>", fold);
      any = true;
      const open = names < from ? fold : html.indexOf(">", names) + 1;
      const said = names < from ? html.slice(fold + FOLD.length, summary) : (/ data-overview="([^"]*)"/u.exec(html.slice(names, open))?.[1] ?? html.slice(open, html.indexOf(P_END, open)));
      const view = names < from ? "" : html.slice(html.indexOf(P_END, open) + P_END.length, fold);
      list.add(html.slice(summary, end), view);
      out += `${inView(html.slice(from, at))}<p class="sources__line">${link(said)}</p>${inView(view)}`;
      from = end + FOLD_END.length;
    }
    out += inView(html.slice(from));
    // a function: a credit's own "$&" is text
    return out.replace(SLOT, (_, label: string) =>
      !any ? "" : `<div class="wrap pagesources"><details class="sources"><summary>${label}</summary><div class="pagesources__list" id="${PAGE_CREDITS_ID}">${list.html()}</div></details></div>`,
    );
  };
}
