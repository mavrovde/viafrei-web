/**
 * The shell's "works only with ViaFrei connected" note (#1001), in the page's
 * language: `@viafrei/design`'s `connectNote` with the deck's words, the
 * endpoint chip (#1003) and one line of assistant names, each linking to its
 * own steps on the connect page, read from that page's own list
 * (`site/connect-clients.ts`). Every renderer of an example answer —
 * `Answer.astro`, `LiveCard.astro`, `answerHtml` (the live answers of the
 * home, the examples page and the place cards) and the hero's sign — calls
 * this with the surface's `source`, and the shells that hold cards write it before
 * them (`cardsNoteHtml`), so no page can show an example without it; a page
 * keeps the first alone (`oneConnectNote`).
 */
import { C, connectNote, endpointChip, esc, type ConnectSource, type EndpointChipWords, type Html } from "@viafrei/design";
import { t } from "../i18n/index.js";
import { NOTE_CLIENTS, clientHref } from "../site/connect-clients.js";
import { MCP_ENDPOINT } from "../site/endpoints.js";
import { pathFor, type Lang } from "../site/pages.js";

/** Where the note's links lead: the connect page's client list. */
export const connectGuideHref = (lang: Lang): string => `${pathFor("connect", lang)}#clients`;

/** The endpoint chip's words in `lang` (#1003). */
const chipWords = (lang: Lang): EndpointChipWords => ({ endpoint: MCP_ENDPOINT, copy: esc(t(lang, "connectNote.copy")), copied: esc(t(lang, "connectNote.copied")) });

/** The endpoint chip on its own (the connect page, the "connected in 60 seconds" block), for one surface. */
export function endpointChipHtml(lang: Lang, source: ConnectSource): Html {
  return endpointChip({ ...chipWords(lang), source });
}

/** The surfaces that write a note under each answer (home, examples, connect, business, developers) show several. */
const SEVERAL = 2;
/** What the page's one note says: of its only example "this answer", of several the example questions on the page. */
const noteText = (lang: Lang, examples: number): Html => esc(t(lang, examples > 1 ? "connectNote.cards" : "connectNote.text"));

/** The note with its in-place how-to, for one surface. */
export function connectNoteHtml(lang: Lang, source: ConnectSource): Html {
  return connectNote({
    text: noteText(lang, SEVERAL),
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

/** The note's one line without its in-place how-to: the sentence, the endpoint chip and the link to the connect page's client list. */
const lineHtml = (lang: Lang, source: ConnectSource, examples: number): Html =>
  connectNote({ text: noteText(lang, examples), link: esc(t(lang, "connectNote.link")), href: connectGuideHref(lang), source, chip: chipWords(lang) });
/** That line under an example answer of a page that shows `examples` of them. */
export const connectNoteLineHtml = (lang: Lang, source: ConnectSource, examples: number): Html => lineHtml(lang, source, examples);
/**
 * That line before a block of cards, for all their example questions. A shell writes it outside the slot its cards are
 * put into: a card or a whole block asked again replaces what stands in the slot, and would take the page's note with it.
 */
export const cardsNoteHtml = (lang: Lang, source: ConnectSource = "place"): Html => lineHtml(lang, source, SEVERAL);

/** The id of the page's one full how-to: the first note's expansion. */
export const CONNECT_HOW_ID = "connect-how";

/** How a note begins and ends: the full one and the line. */
export const NOTE_FORMS = [
  { open: `<details class="${C.connectNote}">`, close: "</details>" },
  { open: `<p class="${C.connectNote}">`, close: "</p>" },
] as const;
const BODY = `<div class="${C.connectNoteBody}">`;

/** The first note in `html` from `from` on, whole; null for none. */
function noteFrom(html: string, from: number): { readonly at: number; readonly end: number } | null {
  let found: { readonly at: number; readonly end: number } | null = null;
  for (const { open, close } of NOTE_FORMS) {
    const at = html.indexOf(open, from);
    const end = at < 0 ? -1 : html.indexOf(close, at);
    if (end >= 0 && (found === null || at < found.at)) found = { at, end: end + close.length };
  }
  return found;
}

/** Whether a body is a whole page, not a part loaded into one: it begins with its doctype or its root. */
export const isDocument = (html: string): boolean => /^\s*<(?:!doctype html|html)[\s>]/iu.test(html);

/**
 * One note per page (owner 2026-12-30; before, one under every example, #1001): the page's FIRST note stays, at or before
 * the first example a reader meets, a full one's expansion marked `#connect-how`; every later one goes. A part loaded into
 * a page (a body that is no whole document) carries none: its page has said it. Every surface goes on writing its note,
 * so no page decides for itself whether it has one.
 */
export function oneConnectNote(html: string): string {
  return connectNoteRewriter(isDocument(html))(html);
}

/**
 * `oneConnectNote` over a document that arrives in pieces (`lib/html-stream.ts`): each piece holds every note it starts
 * whole. `document` false: a part loaded into a page.
 */
export function connectNoteRewriter(document: boolean): (piece: string) => string {
  let said = !document;
  return (html: string): string => {
    let out = "";
    let from = 0;
    for (let note = noteFrom(html, 0); note !== null; note = noteFrom(html, note.end)) {
      out += html.slice(from, note.at) + (said ? "" : html.slice(note.at, note.end).replace(BODY, `<div class="${C.connectNoteBody}" id="${CONNECT_HOW_ID}">`));
      said = true;
      from = note.end;
    }
    return out + html.slice(from);
  };
}
