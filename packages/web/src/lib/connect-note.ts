/**
 * The shell's "works only with ViaFrei connected" note (#1001), in the page's
 * language: `@viafrei/design`'s `connectNote` with the deck's words, the
 * endpoint chip (#1003) and one line of assistant names, each linking to its
 * own steps on the connect page, read from that page's own list
 * (`site/connect-clients.ts`). Every renderer of an example answer —
 * `Answer.astro`, `LiveCard.astro`, `answerHtml` (the live answers of the
 * home, the examples page and the place cards) and the hero's sign — calls
 * this with the surface's `source`, so no surface can show an answer without
 * it (`test/connect-note.test.ts` holds every one to it).
 */
import { C, connectNote, endpointChip, esc, type ConnectSource, type EndpointChipWords, type Html } from "@viafrei/design";
import { t } from "../i18n/index.js";
import { NOTE_CLIENTS, clientHref } from "../site/connect-clients.js";
import { MCP_ENDPOINT } from "../site/endpoints.js";
import { pathFor, type Lang } from "../site/pages.js";

/** Where the note's links lead: the connect page's client list. */
export const connectGuideHref = (lang: Lang): string => `${pathFor("connect", lang)}#clients`;

/** The endpoint chip's words in `lang` (#1003). */
export const chipWords = (lang: Lang): EndpointChipWords => ({ endpoint: MCP_ENDPOINT, copy: esc(t(lang, "connectNote.copy")), copied: esc(t(lang, "connectNote.copied")) });

/** The endpoint chip on its own (the connect page, the "connected in 60 seconds" block), for one surface. */
export function endpointChipHtml(lang: Lang, source: ConnectSource): Html {
  return endpointChip({ ...chipWords(lang), source });
}

/** The note with its in-place how-to, for one surface. */
export function connectNoteHtml(lang: Lang, source: ConnectSource): Html {
  return connectNote({
    text: esc(t(lang, "connectNote.text")),
    link: esc(t(lang, "connectNote.link")),
    href: connectGuideHref(lang),
    source,
    chip: chipWords(lang),
    how: {
      endpointLabel: esc(t(lang, "connect.endpointLabel")),
      clientsLabel: esc(t(lang, "connectNote.clients")),
      clients: NOTE_CLIENTS.map((c) => ({ name: esc(c.name), href: clientHref(lang, c.id) })),
      guide: esc(t(lang, "connectNote.guide")),
    },
  });
}

/**
 * The note's one line without its in-place how-to: the sentence, the endpoint chip and the link to the connect page's
 * client list. What stands under a place card's question lines (viafrei-web#110), as the digest's `askNoteHtml` writes it.
 */
export function connectNoteLineHtml(lang: Lang, source: ConnectSource): Html {
  return connectNote({ text: esc(t(lang, "connectNote.text")), link: esc(t(lang, "connectNote.link")), href: connectGuideHref(lang), source, chip: chipWords(lang) });
}

/** The id of the one full how-to on a page: every later note's link leads to it. */
export const CONNECT_HOW_ID = "connect-how";

export const NOTE_OPEN = `<details class="${C.connectNote}">`;
export const NOTE_CLOSE = "</details>";
const SUMMARY = new RegExp(`^${NOTE_OPEN}<summary class="${C.connectNoteSummary}">([\\s\\S]*?)</summary>`, "u");
const LINK = new RegExp(`<span class="${C.connectNoteLink}">([\\s\\S]*)</span>$`, "u");
const BODY = `<div class="${C.connectNoteBody}">`;

/**
 * One how-to per page. A page that shows many example answers (the home: 29) carried the same expansion — the
 * endpoint chip, the line of assistant names and the guide link — under every one of them. The page's FIRST note
 * keeps it, its expansion marked `#connect-how`; every later note keeps its plug, its sentence and its link words,
 * the same line in the same look (`.connect-note--ref`), and its link leads to that one expansion — a browser opens
 * the `<details>` a link's target stands in, with no script. A whole document only: a fragment loaded into a page
 * keeps its own notes whole. A note this does not recognise is left exactly as it was.
 */
export function oneConnectNote(html: string): string {
  return connectNoteRewriter(/^<!doctype html>/iu.test(html))(html);
}

/**
 * `oneConnectNote` over a document that arrives in pieces (`lib/html-stream.ts`): each piece holds every note it
 * starts whole, and the first note of the document, in whichever piece it comes, keeps the how-to. `document` false
 * (a fragment): every piece passes as it is.
 */
export function connectNoteRewriter(document: boolean): (piece: string) => string {
  let first = true;
  return (html: string): string => {
    if (!document) return html;
    let at = html.indexOf(NOTE_OPEN);
    if (at < 0) return html;
    let out = "";
    let from = 0;
    while (at >= 0) {
      const end = html.indexOf(NOTE_CLOSE, at);
      if (end < 0) break;
      const note = html.slice(at, end + NOTE_CLOSE.length);
      const summary = SUMMARY.exec(note)?.[1];
      const link = summary === undefined ? undefined : LINK.exec(summary);
      let next = note;
      if (first && note.includes(BODY)) {
        next = note.replace(BODY, `<div class="${C.connectNoteBody}" id="${CONNECT_HOW_ID}">`);
        first = false;
      } else if (!first && summary !== undefined && link !== null && link !== undefined) {
        const head = summary.slice(0, link.index);
        next = `<p class="${C.connectNote} connect-note--ref">${head}<a class="${C.connectNoteLink}" href="#${CONNECT_HOW_ID}">${String(link[1])}</a></p>`;
      }
      out += html.slice(from, at) + next;
      from = end + NOTE_CLOSE.length;
      at = html.indexOf(NOTE_OPEN, from);
    }
    return out + html.slice(from);
  };
}
