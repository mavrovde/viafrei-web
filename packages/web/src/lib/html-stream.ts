/**
 * A page's HTML on its way out, piece by piece, as the render writes it: the shell (the head, the header, the H1 and
 * its intro) leaves before the slow blocks' API reads resolve, instead of the whole page waiting on its slowest read.
 *
 * The middleware's rewrites of the HTML (the nonce on every `<script>`/`<style>`, the map-app slots, one connect
 * how-to per page) each look at one element. They are applied to the longest prefix of what has arrived that ends
 * outside every element they read (`safeCut`): never inside a tag, a comment or a connect note. The rest waits for the
 * next piece, so the bytes that leave are exactly the whole-page rewrite's, however the render cut its pieces
 * (`test/html-stream.test.ts` cuts a page at every byte).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { connectNoteRewriter, NOTE_CLOSE, NOTE_OPEN } from "./connect-note.js";

/**
 * Where a prefix of `s` may end so that every rewrite sees each element it reads whole: before an open tag or
 * comment whose `>` has not arrived (a slot is a comment, the nonce reads a tag up to its `>`), and before a connect
 * note whose `</details>` has not arrived. `s.length` when nothing is open.
 */
export function safeCut(s: string): number {
  let cut = s.length;
  const lt = s.lastIndexOf("<");
  if (lt >= 0 && s.indexOf(">", lt) < 0) cut = lt;
  const note = s.lastIndexOf(NOTE_OPEN);
  if (note >= 0 && s.indexOf(NOTE_CLOSE, note) < 0) cut = Math.min(cut, note);
  // a note's opening tag itself arriving in two pieces: a `<details` tag cut inside its class attribute is an open tag (above), so it waits
  return cut;
}

/**
 * The per-element rewrites of one page, pure functions of an element-complete piece: `before` the connect notes are
 * made one (the map-app slots), `after` it (the nonce) — the whole-page order, `withNonce(oneConnectNote(resolveMapApps(html)))`.
 */
export type PieceRewrite = { readonly before: (piece: string) => string; readonly after: (piece: string) => string };

/**
 * One page's rewriter: each element-complete piece through `before`, the connect notes (the first whole document's
 * first note keeps its how-to, every later one is a link to it; a body that is no document passes as it is), `after`.
 */
export function pageRewriter(rewrite: PieceRewrite): { push(text: string): string; end(): string } {
  let pending = "";
  let notes: ((piece: string) => string) | null = null;
  const out = (piece: string): string => {
    if (piece === "") return "";
    notes ??= connectNoteRewriter(/^<!doctype html>/iu.test(piece));
    return rewrite.after(notes(rewrite.before(piece)));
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
    end(): string {
      const piece = pending;
      pending = "";
      return out(piece);
    },
  };
}

export type StreamHooks = {
  /** Called once with the whole raw body (before any rewrite) when the render ends without error. */
  readonly onEnd: (raw: string) => void;
  /** Called once when the render fails before its end, with the raw body written until then; the stream then ends. */
  readonly onFail: (err: unknown, raw: string) => void;
  /** Called once when the reader cancels before the end (the client went away). */
  readonly onAbort: (reason: unknown) => void;
};

/** The elements HTML never closes. */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/**
 * The end tags that close what `html` left open, innermost first: a render cut after its first byte still ends as a
 * whole document. A piece cut inside a tag or inside a script's, a style's or a comment's text is closed first (`>`,
 * the element's end tag, `-->`), so what follows is markup again. Void elements and self-closed tags open nothing.
 */
export function closingTags(html: string): string {
  const open: string[] = [];
  let lead = "";
  const re = /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)\b(?:"[^"]*"|'[^']*'|[^'">])*?(\/?)(>|$)|<!doctype[^>]*>/gi;
  for (const m of html.matchAll(re)) {
    const [whole, raw, close, tag, self, end] = m;
    if (whole.startsWith("<!--")) {
      if (!whole.endsWith("-->")) lead = "-->";
    } else if (raw !== undefined) {
      if (!new RegExp(`</${raw}\\s*>$`, "i").test(whole)) lead = (/^<[^>]*>/.test(whole) ? "" : ">") + `</${raw.toLowerCase()}>`;
    } else if (close !== undefined) {
      const at = open.lastIndexOf(close.toLowerCase());
      if (at >= 0) open.length = at;
    } else if (tag !== undefined) {
      if (end === "") lead = ">";
      if (self !== "/" && !VOID.has(tag.toLowerCase())) open.push(tag.toLowerCase());
    }
  }
  return lead + open.reverse().map((t) => `</${t}>`).join("");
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
          const tail = page.end() + closingTags(written);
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
