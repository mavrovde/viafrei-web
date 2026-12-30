/**
 * The streamed page (`lib/html-stream.ts`): the middleware's rewrites applied piece by piece are byte for byte the
 * whole-page rewrite, wherever the render cut its pieces — so a crawler's HTML is what it was when the page left in one
 * piece — and the first piece leaves while the render still waits on a slow block.
 */
import { describe, expect, it } from "vitest";
import { connectNoteHtml, oneConnectNote } from "../src/lib/connect-note.js";
import { mapAppSlot, resolveMapApps } from "../src/blocks/map-app.js";
import { withNonce } from "../src/security/csp.js";
import { closingTags, pageRewriter, rewrittenStream, safeCut, type PieceRewrite } from "../src/lib/html-stream.js";

const NONCE = "n0nce";
const rewrite = (platform: "ios" | "android" | "other"): PieceRewrite => ({ before: (p) => resolveMapApps(p, platform), after: (p) => withNonce(p, NONCE) });
const whole = (html: string, platform: "ios" | "android" | "other"): string => withNonce(oneConnectNote(resolveMapApps(html, platform)), NONCE);

// every element a rewrite reads: scripts and styles (with and without a nonce), map slots of both kinds, three
// connect notes (the first keeps its how-to, the later ones become links), a `<` and a `>` in a script's text
const PAGE =
  `<!doctype html><html lang="de"><head><style>h1{color:red}</style><script type="application/ld+json" nonce="${NONCE}">{"a":1}</script></head>` +
  `<body><h1>Köln Hbf</h1><p class="lead">Abfahrten</p>${mapAppSlot({ kind: "point", lat: "50.94301", lon: "6.95863" }, "de")}` +
  `<script>if(1<2&&3>2){document.title="x"}</script>${connectNoteHtml("de", "home")}<p>dazwischen</p>` +
  `${mapAppSlot({ kind: "search", query: "Trankgasse 11, 50667 Köln" }, "de")}${connectNoteHtml("de", "examples")}<style>p{margin:0}</style>` +
  `${connectNoteHtml("de", "business")}</body></html>`;

function streamed(pieces: readonly string[], platform: "ios" | "android" | "other"): string {
  const r = pageRewriter(rewrite(platform));
  return pieces.map((p) => r.push(p)).join("") + r.end();
}

describe("lib/html-stream: the streamed rewrite is the whole-page rewrite", () => {
  it("the sample carries every element the rewrites change (the parity below is not vacuous)", () => {
    const w = whole(PAGE, "ios");
    expect(w).not.toBe(PAGE);
    expect(w).toContain(`<script nonce="${NONCE}">`);
    expect(w).toContain(`<style nonce="${NONCE}">`);
    expect(PAGE.split('<details class="connect-note">')).toHaveLength(4);
    expect(w.split('<details class="connect-note">')).toHaveLength(2);
    expect(w).not.toContain("<!--vf-map:");
  });

  it("cut in two at every byte, for every platform, the bytes that leave are the whole-page rewrite's", () => {
    for (const platform of ["ios", "android", "other"] as const) {
      const want = whole(PAGE, platform);
      for (let i = 0; i <= PAGE.length; i++) expect(streamed([PAGE.slice(0, i), PAGE.slice(i)], platform), `${platform} @${i}`).toBe(want);
    }
  });

  it("cut in pieces of every small size, the same", () => {
    const want = whole(PAGE, "android");
    for (let n = 1; n <= 64; n++) {
      const pieces: string[] = [];
      for (let i = 0; i < PAGE.length; i += n) pieces.push(PAGE.slice(i, i + n));
      expect(streamed(pieces, "android"), `size ${n}`).toBe(want);
    }
  });

  it("a body that is no document keeps its notes whole, as the whole-page rewrite does", () => {
    const frag = `<div>${connectNoteHtml("de", "home")}${connectNoteHtml("de", "examples")}<script>1</script></div>`;
    for (let i = 0; i <= frag.length; i++) expect(streamed([frag.slice(0, i), frag.slice(i)], "other"), `@${i}`).toBe(whole(frag, "other"));
  });

  it("safeCut ends a piece before an open tag, comment or connect note, and at the end otherwise", () => {
    expect(safeCut("<p>a</p>")).toBe(8);
    expect(safeCut("<p>a</p><scr")).toBe(8);
    expect(safeCut("<p>a</p><!--vf-map:de:p:1")).toBe(8);
    expect(safeCut('<p>a</p><details class="connect-note"><summary>x</summary>')).toBe(8);
    expect(safeCut('<p>a</p><details class="connect-note">x</details>')).toBe(49);
  });
});

/** A render that writes its shell, then waits on `gate` (a slow API read) before it writes the rest. */
function slowRender(shell: string, rest: string, gate: Promise<void>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(c) {
      c.enqueue(enc.encode(shell));
      await gate;
      c.enqueue(enc.encode(rest));
      c.close();
    },
  });
}

describe("lib/html-stream: the shell leaves before the slow block", () => {
  it("the first piece is readable while the render still waits; the rest and the raw body follow when it answers", async () => {
    let open: () => void = () => undefined;
    const gate = new Promise<void>((r) => (open = r));
    const shell = `<!doctype html><html><head><style>x{}</style></head><body><h1>Shell</h1>`;
    const rest = `<p>late</p></body></html>`;
    const reader = slowRender(shell, rest, gate).getReader();
    const first = await reader.read();
    let raw: string | undefined;
    const out = rewrittenStream(reader, first.value, rewrite("other"), { onEnd: (r) => (raw = r), onFail: () => undefined, onAbort: () => undefined }).getReader();
    const dec = new TextDecoder();
    const head = await Promise.race([out.read(), new Promise<"late">((r) => setTimeout(() => r("late"), 500))]);
    expect(head).not.toBe("late");
    const text = dec.decode((head as ReadableStreamReadResult<Uint8Array>).value);
    expect(text).toContain("<h1>Shell</h1>");
    expect(text).toContain(`<style nonce="${NONCE}">`);
    expect(raw).toBeUndefined();
    open();
    let tail = "";
    for (let r = await out.read(); !r.done; r = await out.read()) tail += dec.decode(r.value);
    expect(text + tail).toBe(whole(shell + rest, "other"));
    expect(raw).toBe(shell + rest);
  });

  it("a render that fails half way ends the stream with what it wrote, reported once as failed, never as ended", async () => {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode("<!doctype html><h1>a</h1><p"));
        queueMicrotask(() => c.error(new Error("render failed")));
      },
    });
    const reader = body.getReader();
    const first = await reader.read();
    const seen: string[] = [];
    const out = rewrittenStream(reader, first.value, rewrite("other"), { onEnd: () => seen.push("end"), onFail: (e, raw) => seen.push(`fail:${(e as Error).message}:${raw}`), onAbort: () => seen.push("abort") }).getReader();
    let text = "";
    for (let r = await out.read(); !r.done; r = await out.read()) text += new TextDecoder().decode(r.value);
    // the cut tag and its element are closed: the document ends whole
    expect(text).toBe("<!doctype html><h1>a</h1><p></p>");
    expect(seen).toEqual(["fail:render failed:<!doctype html><h1>a</h1><p"]);
  });

  it("closes what a cut render left open, innermost first: a cut tag, a script's text, a comment; void elements open nothing", () => {
    expect(closingTags('<!doctype html><html><head><meta charset="utf-8"><style>a{}</style></head><body><main><h1>a</h1><p')).toBe("></p></main></body></html>");
    expect(closingTags('<html><body><div><script>var a="<p>"')).toBe("</script></div></body></html>");
    expect(closingTags("<html><body><!-- x")).toBe("--></body></html>");
    expect(closingTags("<html><body><ul><li>a</li><li>b<br/><img src=x>")).toBe("</li></ul></body></html>");
    expect(closingTags("<html><body></body></html>")).toBe("");
    // cut inside a quoted attribute (a `>` inside the quotes is no end), inside an end tag, inside a raw element's end tag
    expect(closingTags('<html><body><p class="a>b')).toBe('"></p></body></html>');
    expect(closingTags("<html><body><main><p>a</p")).toBe("></main></body></html>");
    expect(closingTags("<html><body><script>a</SCRIPT")).toBe("></body></html>");
    expect(closingTags("<html><body><script>a</scripts></script ><p>x")).toBe("</p></body></html>");
    // a `<` that opens nothing is text; a self-closed element and a declaration open nothing
    expect(closingTags("<!DOCTYPE html><html><body><p>1 < 2 <x-a/><span>")).toBe("</span></p></body></html>");
  });

  it("closingTags reads a long page in one pass (no pattern backtracks over it)", () => {
    const long = `<html><body>${"<p a='1' b=\"2\">x".repeat(20_000)}<script>${"<".repeat(200_000)}`;
    const t0 = performance.now();
    const tail = closingTags(long);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(tail.startsWith("</script>")).toBe(true);
    expect(tail.endsWith("</p></body></html>")).toBe(true);
  });
});
