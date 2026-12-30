/**
 * One line of sources for every card and every page, from this one place (owner 2026-12-30): every block writes its credits
 * where it reads them, and as the page leaves, those of a card move to the one line at its end (`sources-line.ts`). A card
 * is an `<article>` or an element of a class of `CARDS`, whatever stands in it; outside of one, the innermost section,
 * figure caption or aside is what the credits belong to, and at last the page. A part loaded into a page has its own. A card
 * that begins with its fold shows nothing of its data before that is opened: its line stands in the fold, at its end.
 *
 * The page's own line comes last and names in view only what no line above it does (`pageCreditsOf`). A publisher's own notice
 * (the BKG's) stands in view once on a page: at the first card with its data that is neither out of sight (in a closed fold,
 * a `<template>`, an element with `hidden`) nor replaced later (a card that refreshes, a box marked `data-swapped`), else on the page's own line, also when only cards loaded later may
 * hold its data. A part loaded into a page holds it inside alone, so that putting it in place takes no notice away.
 *
 * It reads a document that arrives in pieces, each holding every element it starts whole (`lib/html-stream.ts`), and holds
 * nothing back but the opening tags of a box that may turn out to hold credits alone, which leaves with them.
 */
import { textOf } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { isLang } from "../i18n/index.js";
import { notesLine, registerCreditHtml } from "../shared/credit-lines.js";
import { inViewOf } from "../shared/licence-class.js";
import { BUILT_CREDITS, licenceNameOf } from "../site/source-list.js";
import { CardSources, CREDIT_OPENS, MARKED_OPENS, noticeIn, pagePlaceOf, PageView, SOURCES_LINE } from "./sources-line.js";

const CREDITS = [...CREDIT_OPENS, ...MARKED_OPENS];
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

/** An element that hides the lines in it or is filled anew, with how deep in elements of its tag the reader is. */
type Veil = { readonly tag: string; readonly kind: "unseen" | "swapped"; depth: number };
/** `html`: what stands in it so far, so that a note the card says is not said twice. */
type Scope = {
  readonly tag: string;
  readonly card: boolean;
  /** Refreshed in its place. */
  readonly replaced: boolean;
  depth: number;
  html: string;
  readonly sources: CardSources;
  /** It holds the page's own list of its sources. */
  list?: boolean;
  /** The closed fold the card begins with, which holds all it shows. */
  fold?: Veil;
};
type Box = { html: string; credited: boolean };

type CardSourcesRewriter = {
  /** The next piece of the document, rewritten. */
  readonly piece: (html: string) => string;
  /** What is left at its end: the lines of the cards a broken-off render left open, those of a part without a card. */
  readonly rest: () => string;
};

/** An address of the site a page loads a card or a part with figures from; the others load suggestions and scripts. */
const LOADS = /\/fragment\/(?!suggest|station-suggest|search|island)[a-z]/u;
/** The register's line whose publisher's own notice (the places' and Länder's) a card loaded later may owe. */
const OWED = BUILT_CREDITS.find((c) => inViewOf(licenceNameOf(c), c.text).form === "notice")!;
const REPLACED = /\sdata-card="/u;
/** Where the text that ends in `close` ends in this piece, itself included; at the piece's end where it broke off. */
const endOf = (html: string, close: string, from: number): number => {
  const at = html.indexOf(close, from);
  return at === -1 ? html.length : at + close.length;
};
/** An element without an end. */
const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/u;
const VALUES = /"[^"]*"|'[^']*'/gu;
/** What an element does to the lines in it: `unseen` until somebody opens or a script shows it, `swapped` where a script fills it anew. */
function veilOf(tag: string, attrs: string): "unseen" | "swapped" | null {
  const names = attrs.replace(VALUES, "").split(/[\s=]+/u);
  if (tag === "template" || (tag === "details" && !names.includes("open")) || (names.includes("hidden") && !VOID.test(tag))) return "unseen";
  return names.includes("data-swapped") ? "swapped" : null;
}

/** `whole`: a page; false: a part loaded into one. */
export function cardSourcesRewriter(whole = true): CardSourcesRewriter {
  const view = whole ? new PageView() : null;
  /** All that was written, to be asked at the end whether it loads cards. */
  let written = "";
  let veils: Veil[] = [];
  /** The page's own line takes the notices the lines above held back, and the gazetteer's where a card loaded later may hold its data. */
  const settle = (sources: CardSources, page: PageView): void => {
    const owed = registerCreditHtml(OWED, lang);
    const words = noticeIn(textOf(owed))!;
    if (LOADS.test(written)) page.owed.add(words);
    for (const x of page.owed)
      if (!page.notices.has(x)) sources.add(x === words ? owed : notesLine(lang, [x], "de"));
  };
  const lineOf = (scope: Scope): string => {
    const own = scope === scopes[0];
    if (own && view !== null) settle(scope.sources, view);
    const counts = !veils.some((v) => v.kind === "unseen") && !scopes.some((x) => x.replaced);
    return scope.sources.html(lang, { said: scope.html, page: view, counts, lasts: own || (counts && veils.length === 0), last: own || scope.list === true });
  };
  // a whole page says its language, the credits of a part theirs
  let lang: Lang = "de";
  let raw = "";
  const scopes: Scope[] = [{ tag: "main", card: false, replaced: false, depth: 0, html: "", sources: new CardSources() }];
  const boxes: Box[] = [];
  let out = "";
  const top = (): Scope => scopes.at(-1)!;
  const write = (s: string): void => {
    written += s;
    out += s;
    top().html += s;
  };
  const unbox = (): void => {
    for (const b of boxes.splice(0)) write(b.html);
  };
  const text = (s: string): void => {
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
    for (const v of veils) if (v.tag === tag) v.depth++;
    const kind = veilOf(tag, attrs);
    const scope = top();
    if (kind !== null) {
      const veil: Veil = { tag, kind, depth: 1 };
      veils.push(veil);
      if (tag === "details" && scope.card && scope.html.trim() === "") scope.fold = veil;
    }
    if (tag === scope.tag) scope.depth++;
    const card = tag === "article" || CARDS.test(attrs);
    if (!scope.card && (card || BLOCKS.has(tag))) {
      unbox();
      write(whole);
      scopes.push({ tag, card, replaced: REPLACED.test(attrs), depth: 1, html: "", sources: new CardSources() });
    } else if (BOXES.has(tag)) boxes.push({ html: whole, credited: false });
    else text(whole);
  };
  const left = (tag: string): void => {
    for (const v of veils) if (v.tag === tag) v.depth--;
    veils = veils.filter((v) => v.depth > 0);
  };
  const closed = (tag: string, whole: string): void => {
    const scope = top();
    const ends = tag === scope.tag && --scope.depth === 0;
    if (boxes.at(-1)?.credited === true) {
      boxes.pop();
      left(tag);
      return;
    }
    unbox();
    if (tag === "details" && scope.fold?.depth === 1) {
      write(lineOf(scope));
      // closed, its depth is 0 from here on: no later fold is taken for it
      scopes[scopes.length - 1] = { ...scope, sources: new CardSources() };
    }
    if (ends) {
      write(lineOf(scope));
      // the page's own, past its end, has nothing left to say
      if (scopes.length === 1) scopes[0] = { ...scope, html: "", sources: new CardSources() };
      else {
        scopes.pop();
        // an element of the outer one's tag that was this one's
        if (top().tag === tag) top().depth--;
      }
    }
    write(whole);
    left(tag);
  };
  const piece = (html: string): string => {
    out = "";
    let from = 0;
    for (;;) {
      // past the text that is no markup, where the reader stands in one ("" is found at once)
      const end = html.indexOf(raw, from);
      if (end === -1) break;
      text(html.slice(from, end));
      from = end;
      raw = "";
      TAG.lastIndex = from;
      const m = TAG.exec(html);
      if (m === null) break;
      text(html.slice(from, m.index));
      from = m.index;
      const [whole, comment, close, tag = "", attrs = ""] = m;
      if (comment !== undefined) {
        raw = "-->";
        continue;
      }
      const credit = CREDITS.find((x) => html.startsWith(x.open, from) && /["\s]/u.test(html.charAt(from + x.open.length)));
      if (credit !== undefined) {
        const end = endOf(html, credit.close, from);
        const at = pagePlaceOf(html.slice(from, from + credit.open.length));
        // a part's own stand where they were written: it is put into a page that has its line
        const holder = at === "end" && view !== null ? scopes[0]! : top();
        if (at === "here") holder.list = true;
        holder.sources.add(html.slice(from, end));
        for (const b of boxes) b.credited = true;
        from = end;
      } else if (html.startsWith(SOURCES_LINE.open, from)) {
        const end = endOf(html, SOURCES_LINE.close, from);
        const line = html.slice(from, end);
        for (const credit of line.split("</p>")) {
          const words = noticeIn(textOf(credit));
          if (words !== null) view?.owed.add(words);
        }
        text(line);
        from = end;
      } else {
        from += whole.length;
        if (close === "/") closed(tag, whole);
        else {
          if (attrs.endsWith("/")) text(whole);
          else opened(tag, attrs, whole);
          raw = RAW.get(tag) ?? "";
        }
      }
    }
    text(html.slice(from));
    return out;
  };
  const rest = (): string => {
    out = "";
    unbox();
    // the innermost first, the page's own last
    for (const s of [...scopes].reverse()) out += lineOf(s);
    return out;
  };
  return { piece, rest };
}
