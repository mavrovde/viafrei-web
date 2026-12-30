/**
 * One line of sources for every card and every page, from this one place (owner 2026-12-30): every block writes its credits
 * where it reads them, and as the page leaves, those of a card move to the one line at its end (`sources-line.ts`). A card
 * is an `<article>` or an element of a class of `CARDS`, whatever stands in it; outside of one, the innermost section,
 * figure caption or aside is what the credits belong to, and at last the page. A part loaded into a page has its own.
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
  list: boolean;
};
type Box = { readonly tag: string; html: string; credited: boolean };

type CardSourcesRewriter = {
  /** The next piece of the document, rewritten. */
  readonly piece: (html: string) => string;
  /** What is left at its end: the lines of the cards a broken-off render left open, those of a part without a card. */
  readonly rest: () => string;
};

/** An address of the site a page loads a card or a part with figures from; the others load suggestions and scripts. */
const LOADS = /\/fragment\/(?!suggest|station-suggest|search|island)[a-z]/u;
/** The register's line whose publisher's own notice (the places' and Länder's) a card loaded later may owe. */
const OWED = BUILT_CREDITS.find((c) => inViewOf(licenceNameOf(c), c.text).form === "notice");
const REPLACED = /\sdata-card="/u;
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
  let loads = false;
  let tail = "";
  const listen = (s: string): void => {
    if (loads || !whole) return;
    loads = LOADS.test(tail + s);
    tail = (tail + s).slice(-40);
  };
  /** The elements around that hide their lines or are filled anew, each with how deep in elements of its tag the reader is. */
  let veils: { readonly tag: string; readonly kind: "unseen" | "swapped"; depth: number }[] = [];
  /** The page's own line takes the notices the lines above held back, and the gazetteer's where a card loaded later may hold its data. */
  const settle = (sources: CardSources, page: PageView): void => {
    const owed = OWED === undefined ? "" : registerCreditHtml(OWED, lang);
    const words = noticeIn(textOf(owed));
    if (loads && words !== null) page.owed.add(words);
    for (const x of page.owed)
      if (!page.notices.has(x)) sources.add(x === words ? owed : notesLine(lang, [x], "de"));
  };
  const lineOf = (scope: Scope): string => {
    const own = scope === scopes[0];
    if (own && view !== null) settle(scope.sources, view);
    const counts = own || (!veils.some((v) => v.kind === "unseen") && !scopes.some((x) => x.replaced));
    return scope.sources.html(lang, { said: scope.html, page: view, counts, lasts: own || (counts && veils.length === 0), last: own || scope.list });
  };
  // a whole page says its language, the credits of a part theirs
  let lang: Lang = "de";
  let raw = "";
  const scopes: Scope[] = [{ tag: "main", card: false, replaced: false, depth: 0, html: "", sources: new CardSources(), list: false }];
  const boxes: Box[] = [];
  let out = "";
  const top = (): Scope => scopes.at(-1)!;
  const write = (s: string): void => {
    listen(s);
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
    for (const v of veils) if (v.tag === tag) v.depth++;
    const kind = veilOf(tag, attrs);
    if (kind !== null) veils.push({ tag, kind, depth: 1 });
    const scope = top();
    if (tag === scope.tag) scope.depth++;
    const card = tag === "article" || CARDS.test(attrs);
    if (!scope.card && (card || BLOCKS.has(tag))) {
      unbox();
      write(whole);
      scopes.push({ tag, card, replaced: REPLACED.test(attrs), depth: 1, html: "", sources: new CardSources(), list: false });
    } else if (BOXES.has(tag)) boxes.push({ tag, html: whole, credited: false });
    else text(whole);
  };
  const left = (tag: string): void => {
    for (const v of veils) if (v.tag === tag) v.depth--;
    veils = veils.filter((v) => v.depth > 0);
  };
  const closed = (tag: string, whole: string): void => {
    const scope = top();
    const ends = tag === scope.tag && --scope.depth === 0;
    const box = boxes.at(-1);
    if (!ends && box?.credited === true && box.tag === tag) {
      boxes.pop();
      left(tag);
      return;
    }
    unbox();
    if (ends) {
      write(lineOf(scope));
      // the page's own, past its end, has nothing left to say
      if (scopes.length > 1) scopes.pop();
      else scopes[0] = { ...scope, depth: 0, html: "", sources: new CardSources() };
      // an element of the outer one's tag that was this one's
      if (top().tag === tag && scopes.length >= 1 && top() !== scope) top().depth--;
    }
    write(whole);
    left(tag);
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
        const stop = html.indexOf(credit.close, from);
        const end = stop < 0 ? html.length : stop + credit.close.length;
        const at = pagePlaceOf(html.slice(from, from + credit.open.length));
        // a part's own stand where they were written: it is put into a page that has its line
        const holder = at === "end" && view !== null ? scopes[0]! : top();
        if (at === "here") holder.list = true;
        holder.sources.add(html.slice(from, end));
        for (const b of boxes) b.credited = true;
        from = end;
      } else if (html.startsWith(SOURCES_LINE.open, from)) {
        const at = html.indexOf(SOURCES_LINE.close, from);
        const end = at < 0 ? html.length : at + SOURCES_LINE.close.length;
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
    for (const s of [...scopes].reverse()) out += lineOf(s);
    scopes.splice(1);
    scopes[0] = { ...scopes[0]!, sources: new CardSources() };
    return out;
  };
  return { piece, rest };
}
