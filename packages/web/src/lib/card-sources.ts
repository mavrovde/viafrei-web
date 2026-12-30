/**
 * One line of sources for every card and every page, from this one place (owner 2026-12-30): every block writes its credits
 * where it reads them, and as the page leaves, those of a card move to the one line at its end (`sources-line.ts`). A card
 * is an `<article>` or an element of a class of `CARDS`, whatever stands in it; outside of one, the innermost section,
 * figure caption or aside is what the credits belong to, and at last the page. A part loaded into a page has its own.
 *
 * It reads a document that arrives in pieces, each holding every element it starts whole (`lib/html-stream.ts`), and holds
 * nothing back but the opening tags of a box that may turn out to hold credits alone, which leaves with them.
 */
import type { Lang } from "../site/pages.js";
import { isLang } from "../i18n/index.js";
import { CardSources, CREDIT_OPENS, OVERVIEW_OPENS, SOURCES_LINE } from "./sources-line.js";

const CREDITS = [...CREDIT_OPENS, ...OVERVIEW_OPENS];
/** The elements this rewrite reads whole: a piece of a page never ends inside one. */
export const CREDIT_FORMS = [...CREDITS, SOURCES_LINE] as const;

/** The classes of a card that is no `<article>`: the frames of a place's, a motorway's and a station's cards, a tile, a page's first block, an answer. */
const CARDS = /\bclass="(?:[^"]* )?(?:pcard|tile|pagefirst|qa-answer)[ "]/u;
/** Elements whose credits are their own where no card holds them. */
const BLOCKS: ReadonlySet<string> = new Set(["section", "figcaption", "aside"]);
/** Boxes that leave with the credits they held alone. */
const BOXES: ReadonlySet<string> = new Set(["footer", "div", "ul", "li"]);
/** Text that is no markup until its own end. */
const RAW: ReadonlyMap<string, string> = new Map([["script", "</script"], ["style", "</style"], ["textarea", "</textarea"], ["title", "</title"], ["!--", "-->"]]);
const TAG = /<(?:(!--)|(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>)/gu;

/** `html`: what stands in it so far, so that a note the card says is not said twice. */
type Scope = { readonly tag: string; readonly card: boolean; depth: number; html: string; readonly sources: CardSources };
type Box = { readonly tag: string; html: string; credited: boolean };

type CardSourcesRewriter = {
  /** The next piece of the document, rewritten. */
  readonly piece: (html: string) => string;
  /** What is left at its end: the lines of the cards a broken-off render left open, those of a part without a card. */
  readonly rest: () => string;
};

export function cardSourcesRewriter(): CardSourcesRewriter {
  // a whole page says its language, the credits of a part theirs
  let lang: Lang = "de";
  let raw = "";
  const scopes: Scope[] = [{ tag: "main", card: false, depth: 0, html: "", sources: new CardSources() }];
  const boxes: Box[] = [];
  let out = "";
  const top = (): Scope => scopes.at(-1)!;
  const write = (s: string): void => {
    out += s;
    top().html += s;
  };
  const unbox = (): void => {
    for (const b of boxes.splice(0)) write(b.html);
  };
  const text = (s: string): void => {
    if (s === "") return;
    const box = boxes.at(-1);
    if (box !== undefined && s.trim() === "") {
      box.html += s;
      return;
    }
    unbox();
    write(s);
  };
  const opened = (tag: string, attrs: string, whole: string): void => {
    if (tag === "html") {
      const said = / lang="([a-z]{2})[-"]/u.exec(attrs)?.[1] ?? "";
      if (isLang(said)) lang = said;
    }
    const scope = top();
    if (tag === scope.tag) scope.depth++;
    const card = tag === "article" || CARDS.test(attrs);
    if (!scope.card && (card || BLOCKS.has(tag))) {
      unbox();
      write(whole);
      scopes.push({ tag, card, depth: 1, html: "", sources: new CardSources() });
    } else if (BOXES.has(tag)) boxes.push({ tag, html: whole, credited: false });
    else text(whole);
  };
  const closed = (tag: string, whole: string): void => {
    const scope = top();
    const ends = tag === scope.tag && --scope.depth === 0;
    const box = boxes.at(-1);
    if (!ends && box?.credited === true && box.tag === tag) {
      boxes.pop();
      return;
    }
    unbox();
    if (ends) {
      write(scope.sources.html(lang, scope.html));
      // the page's own, past its end, has nothing left to say
      if (scopes.length > 1) scopes.pop();
      else scopes[0] = { ...scope, depth: 0, html: "", sources: new CardSources() };
      // an element of the outer one's tag that was this one's
      if (top().tag === tag && scopes.length >= 1 && top() !== scope) top().depth--;
    }
    write(whole);
  };
  const piece = (html: string): string => {
    out = "";
    let from = 0;
    while (from < html.length) {
      if (raw !== "") {
        const end = html.indexOf(raw, from);
        const to = end < 0 ? html.length : end + (raw === "-->" ? raw.length : 0);
        text(html.slice(from, to));
        from = to;
        if (end < 0) break;
        raw = "";
      }
      TAG.lastIndex = from;
      const m = TAG.exec(html);
      if (m === null) break;
      text(html.slice(from, m.index));
      from = m.index;
      const [whole, comment, close, name = "", attrs = ""] = m;
      if (comment !== undefined) {
        raw = "-->";
        continue;
      }
      const tag = name.toLowerCase();
      const credit = close === "" && (tag === "p" || tag === "li") ? CREDITS.find((x) => html.startsWith(x.open, from) && /["\s]/u.test(html.charAt(from + x.open.length))) : undefined;
      if (credit !== undefined) {
        const at = html.indexOf(credit.close, from);
        const end = at < 0 ? html.length : at + credit.close.length;
        top().sources.add(html.slice(from, end));
        for (const b of boxes) b.credited = true;
        from = end;
      } else if (html.startsWith(SOURCES_LINE.open, from)) {
        const at = html.indexOf(SOURCES_LINE.close, from);
        const end = at < 0 ? html.length : at + SOURCES_LINE.close.length;
        text(html.slice(from, end));
        from = end;
      } else {
        from += whole.length;
        if (close === "/") closed(tag, whole);
        else if (attrs.endsWith("/")) text(whole);
        else opened(tag, attrs, whole);
        if (close === "") raw = RAW.get(tag) ?? "";
      }
    }
    text(html.slice(from));
    return out;
  };
  const rest = (): string => {
    out = "";
    unbox();
    for (const s of [...scopes].reverse()) out += s.sources.html(lang, s.html);
    scopes.splice(1);
    scopes[0] = { ...scopes[0]!, sources: new CardSources() };
    return out;
  };
  return { piece, rest };
}
