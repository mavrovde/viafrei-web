/**
 * A page's HTML on its way out, piece by piece, as the render writes it: the shell (the head, the header, the H1 and
 * its intro) leaves before the slow blocks' API reads resolve, instead of the whole page waiting on its slowest read.
 *
 * The middleware's rewrites of the HTML (the nonce on every `<script>`/`<style>`, the map-app slots, one connect
 * note per page, one line of sources per card) each look at one element. They are applied to the longest prefix of what has arrived that ends
 * outside every element they read (`safeCut`): never inside a tag, a comment or a connect note. The rest waits for the
 * next piece, so the bytes that leave are exactly the whole-page rewrite's, however the render cut its pieces
 * (`test/html-stream.test.ts` cuts a page at every byte).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { connectNoteRewriter, isDocument, NOTE_FORMS } from "./connect-note.js";
import { CREDIT_FORMS, cardSourcesRewriter } from "./card-sources.js";

/**
 * Where a prefix of `s` may end so that every rewrite sees each element it reads whole: before an open tag or
 * comment whose `>` has not arrived (a slot is a comment, the nonce reads a tag up to its `>`), and before a connect
 * note whose end tag has not arrived. `s.length` when nothing is open.
 */
const READ_WHOLE = [...NOTE_FORMS, ...CREDIT_FORMS];
export function safeCut(s: string): number {
  let cut = s.length;
  const lt = s.lastIndexOf("<");
  if (lt >= 0 && !s.includes(">", lt)) cut = lt;
  for (const { open, close } of READ_WHOLE) {
    const note = s.lastIndexOf(open);
    if (note >= 0 && !s.includes(close, note)) cut = Math.min(cut, note);
  }
  // a note's opening tag itself arriving in two pieces: a tag cut inside its class attribute is an open tag (above), so it waits
  return cut;
}

/**
 * The per-element rewrites of one page, pure functions of an element-complete piece: `before` the connect notes are
 * made one (the map-app slots), `after` it (the nonce) — the whole-page order, `withNonce(oneConnectNote(resolveMapApps(html)))`.
 */
export type PieceRewrite = { readonly before: (piece: string) => string; readonly after: (piece: string) => string };

/**
 * One page's rewriter: each element-complete piece through `before`, the connect notes (a whole document keeps its first
 * alone; a body that is no document, a part of a page, has none), the lines of sources (`card-sources.ts`), `after`. `end`:
 * what is left, then `closing`, the end tags of a page whose render broke off, the sources it still held before its body's.
 */
const BODY_END = "</body>";
export function pageRewriter(rewrite: PieceRewrite): { push(text: string): string; end(closing?: string): string } {
  let pending = "";
  let notes: ((piece: string) => string) | null = null;
  let credits: ReturnType<typeof cardSourcesRewriter> | null = null;
  const out = (piece: string): string => {
    if (piece === "") return "";
    notes ??= connectNoteRewriter(isDocument(piece));
    credits ??= cardSourcesRewriter(isDocument(piece));
    return rewrite.after(credits.piece(notes(rewrite.before(piece))));
  };
  return {
    push(text: string): string {
      pending += text;
      // the first piece decides whether the body is a document: wait until its doctype could have been read
      if (notes === null && pending.length < "<!doctype html>".length) return "";
      const cut = safeCut(pending);
      const piece = pending.slice(0, cut);
      pending = pending.slice(cut);
      return out(piece);
    },
    end(closing = ""): string {
      const piece = pending;
      pending = "";
      const last = out(piece);
      // the credits still held stand at the foot of the body: the page showed their data
      const foot = closing.indexOf(BODY_END);
      const at = foot < 0 ? closing.length : foot;
      return last + closing.slice(0, at) + rewrite.after(credits?.rest() ?? "") + closing.slice(at);
    },
  };
}

type StreamHooks = {
  /** Called once with the whole raw body (before any rewrite) when the render ends without error. */
  readonly onEnd: (raw: string) => void;
  /** Called once when the render fails before its end, with the raw body written until then; the stream then ends. */
  readonly onFail: (err: unknown, raw: string) => void;
  /** Called once when the reader cancels before the end (the client went away). */
  readonly onAbort: (reason: unknown) => void;
};

/** The elements HTML never closes. */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
/** The elements whose text is no markup until their own end tag. */
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);
/** A tag's name, read from the character after `<` or `</` (anchored, no backtracking). */
const TAG_NAME = /^[a-zA-Z][\w-]*/;

const isSpace = (ch: string | undefined): boolean => ch === " " || ch === "\n" || ch === "\t" || ch === "\r" || ch === "\f";

/** Where the tag whose name ends at `from` ends (after its `>`, quotes respected), or the quote it was cut inside ("" outside one). */
function tagEnd(html: string, from: number): { readonly end: number; readonly quote: string } {
  let quote = "";
  for (let i = from; i < html.length; i++) {
    const ch = html[i];
    if (quote !== "") {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ">") return { end: i + 1, quote: "" };
  }
  return { end: -1, quote };
}

/** After a raw-text element's text from `from`: the index past its end tag, or what the page needs written to close it. */
function rawTextEnd(html: string, lower: string, from: number, tag: string): number | string {
  for (let at = lower.indexOf(`</${tag}`, from); at >= 0; at = lower.indexOf(`</${tag}`, at + 2)) {
    let i = at + 2 + tag.length;
    while (isSpace(html[i])) i++;
    if (i === html.length) return ">";
    if (html[i] === ">") return i + 1;
  }
  return `</${tag}>`;
}

/** A declaration (`<!doctype …>`) or a `<` that opens nothing (text): where reading goes on, or `>` when the page ends inside one. */
function declarationAt(html: string, lt: number): number | string {
  if (html[lt + 1] !== "!") return lt + 1;
  const end = html.indexOf(">", lt);
  return end < 0 ? ">" : end + 1;
}

/**
 * The markup at `lt` (a `<`) read on: the index where reading goes on, or, when the page ends inside it, what must be
 * written to end it (`>`, a quote and `>`, `-->`, a raw-text element's end tag). `open` gains an element it opens and
 * loses those an end tag closes.
 */
function markupAt(html: string, lower: string, lt: number, open: string[]): number | string {
  if (html.startsWith("<!--", lt)) {
    const end = html.indexOf("-->", lt + 4);
    return end < 0 ? "-->" : end + 3;
  }
  const closing = html[lt + 1] === "/";
  const from = lt + (closing ? 2 : 1);
  const name = TAG_NAME.exec(html.slice(from, from + 64))?.[0];
  if (name === undefined) return declarationAt(html, lt);
  const tag = name.toLowerCase();
  const { end, quote } = tagEnd(html, from + name.length);
  if (!closing) return openTagAt(html, lower, { tag, end, quote }, open);
  const at = open.lastIndexOf(tag);
  if (at >= 0) open.length = at;
  return end < 0 ? `${quote}>` : end;
}

/** An open tag read (`markupAt`): the element it opens kept in `open`, a raw-text element's text read past. */
function openTagAt(html: string, lower: string, t: { readonly tag: string; readonly end: number; readonly quote: string }, open: string[]): number | string {
  const { tag, end, quote } = t;
  const raw = RAW_TEXT.has(tag);
  const self = end >= 0 && html[end - 2] === "/";
  if (!self && !raw && !VOID.has(tag)) open.push(tag);
  if (end < 0) return quote + ">" + (raw ? "</" + tag + ">" : "");
  return raw && !self ? rawTextEnd(html, lower, end, tag) : end;
}

/**
 * The end tags that close what `html` left open, innermost first: a render cut after its first byte still ends as a
 * whole document. A piece cut inside a tag or inside a script's, a style's or a comment's text is closed first (`>`,
 * the element's end tag, `-->`), so what follows is markup again. Void elements and self-closed tags open nothing.
 * One scan of the page, no pattern that backtracks: it runs on the whole page written until a failure.
 */
export function closingTags(html: string): string {
  const open: string[] = [];
  const lower = html.toLowerCase();
  let lead = "";
  for (let i = html.indexOf("<"); i >= 0; ) {
    const next = markupAt(html, lower, i, open);
    if (typeof next === "string") {
      lead = next;
      break;
    }
    i = html.indexOf("<", next);
  }
  let tags = "";
  for (let k = open.length - 1; k >= 0; k--) tags += `</${open[k]!}>`;
  return lead + tags;
}

/** What left of a page of which `written` had been rendered: the rewrites take elements out, so its open ones are not the render's. */
function sentOf(written: string, rewrite: PieceRewrite): string {
  const page = pageRewriter({ ...rewrite, after: (piece) => piece });
  const sent = page.push(written);
  return sent + page.end();
}

/**
 * `body` rewritten piece by piece (`pageRewriter`), every read of it in the scope it was created in (the request's
 * agent class and its count of API refusals ride AsyncLocalStorage; the adapter pulls the stream outside them).
 * `first` is the first piece the render wrote, already read (the middleware reads it before it sends the headers).
 */
export function rewrittenStream(reader: ReadableStreamDefaultReader<Uint8Array>, first: Uint8Array | undefined, rewrite: PieceRewrite, hooks: StreamHooks): ReadableStream<Uint8Array> {
  const inScope = AsyncLocalStorage.snapshot();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const page = pageRewriter(rewrite);
  const raw: string[] = [];
  let settled = false;
  const take = (bytes: Uint8Array | undefined, last: boolean): string => {
    const text = bytes === undefined ? decoder.decode() : decoder.decode(bytes, { stream: !last });
    raw.push(text);
    return page.push(text) + (last ? page.end() : "");
  };
  let head = first === undefined ? "" : take(first, false);
  return new ReadableStream<Uint8Array>({
    async pull(controller): Promise<void> {
      if (head !== "") {
        controller.enqueue(encoder.encode(head));
        head = "";
        return;
      }
      // a pull that enqueues nothing is not called again: read until a piece leaves or the body ends
      for (;;) {
        let r: ReadableStreamReadResult<Uint8Array>;
        try {
          r = await inScope(() => reader.read());
        } catch (err) {
          // the render failed after the first byte: the status is sent, so the page ends where it stopped, its open
          // elements closed (`closingTags`), and the failure is the caller's to log (`onFail`) — the connection is not cut
          const written = raw.join("");
          const tail = page.end(closingTags(sentOf(written, rewrite)));
          if (tail !== "") controller.enqueue(encoder.encode(tail));
          settled = true;
          hooks.onFail(err, written);
          controller.close();
          return;
        }
        if (r.done) {
          const tail = take(undefined, true);
          if (tail !== "") controller.enqueue(encoder.encode(tail));
          settled = true;
          hooks.onEnd(raw.join(""));
          controller.close();
          return;
        }
        const text = take(r.value, false);
        if (text !== "") {
          controller.enqueue(encoder.encode(text));
          return;
        }
      }
    },
    async cancel(reason): Promise<void> {
      if (!settled) {
        settled = true;
        hooks.onAbort(reason);
      }
      await reader.cancel(reason);
    },
  });
}
