/**
 * The real `onRequest` around a planted render that writes its shell and then waits on a slow block (`lib/html-stream.ts`):
 * the answer, its status and its headers leave with the shell, before the block answers; a 404 or a redirect the route
 * decided before its render is that status at once; a verified crawler's streamed render is still the one held for
 * its later misses, once it has ended. The digest is a stub (`fetch`), so nothing leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearHeldPages, heldPages } from "../src/lib/page-held.js";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";
import { setLogSink } from "../src/lib/log.js";
import { all, first, text as textOf, wellFormed } from "@viafrei/design/testing";
import { streamedBlock } from "../src/lib/streamed-block.js";
import { DEGRADED_HEADER } from "../src/lib/degraded.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

type Locals = Record<string, unknown>;
type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const PATH = "/de/news";
const SHELL = `<!doctype html><html><head><style>h1{}</style></head><body><h1>Neuigkeiten</h1><p class="lead">Was neu ist</p>`;
const REST = `<section id="traffic"><p>Sperrung</p></section><script>1</script></body></html>`;

beforeEach(() => {
  clearHeldPages();
  vi.stubGlobal("fetch", (url: string) => Promise.resolve(url.endsWith("/v1/pressure") ? new Response(JSON.stringify({ data: { state: "ok" } }), { status: 200, headers: { "content-type": "application/json" } }) : new Response("[]", { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearHeldPages();
});

/** A render that writes SHELL, then REST only once `gate` resolves (the slow block's API read). */
const slow = (gate: Promise<void>, status = 200) => (locals: Locals) => (): Promise<Response> => {
  locals["hasScript"] = true;
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      c.enqueue(enc.encode(SHELL));
      await gate;
      c.enqueue(enc.encode(REST));
      c.close();
    },
  });
  return Promise.resolve(new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
};

async function run(who: "crawler" | "person", next: (l: Locals) => () => Promise<Response>, path = PATH): Promise<Response> {
  const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
  const url = new URL(`http://127.0.0.1${path}`);
  const headers: Record<string, string> = who === "crawler" ? { "user-agent": GOOGLEBOT, [VERIFIED_BOT_HEADER]: "1" } : { "user-agent": BROWSER };
  const locals: Locals = {};
  return onRequest({ request: new Request(url, { headers }), url, locals, routePattern: "/[lang]/news" }, next(locals));
}

// the gate stays shut until the test opens it, so a long wait proves the same thing and stays green on a loaded machine
const within = <T>(p: Promise<T>, ms = 5000): Promise<T | "late"> => Promise.race([p, new Promise<"late">((r) => setTimeout(() => r("late"), ms))]);

async function rest(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
  const dec = new TextDecoder();
  let s = "";
  for (let r = await reader.read(); !r.done; r = await reader.read()) s += dec.decode(r.value, { stream: true });
  return s + dec.decode();
}

describe("the middleware streams a page: the shell leaves before its slow block", () => {
  it("the answer, its headers and the H1 with its intro arrive while the block still waits; the rest follows", async () => {
    let open: () => void = () => undefined;
    const gate = new Promise<void>((r) => (open = r));
    const res = await within(run("person", slow(gate)));
    expect(res).not.toBe("late");
    const r = res as Response;
    expect(r.status).toBe(200);
    expect(r.headers.get("x-accel-buffering")).toBe("no");
    expect(r.headers.get("content-security-policy")).toMatch(/script-src [^;]*'nonce-/);
    expect(r.headers.get("content-length")).toBeNull();
    const reader = r.body!.getReader();
    const first = await within(reader.read());
    expect(first).not.toBe("late");
    const shell = new TextDecoder().decode((first as ReadableStreamReadResult<Uint8Array>).value);
    expect(shell).toContain("<h1>Neuigkeiten</h1>");
    expect(shell).toContain('<p class="lead">Was neu ist</p>');
    expect(shell).not.toContain("Sperrung");
    expect(shell).toMatch(/<style nonce="[^"]+">/);
    open();
    const tail = await rest(reader);
    expect(tail).toContain("<p>Sperrung</p>");
    expect(tail).toMatch(/<script nonce="[^"]+">1<\/script>/);
  });

  it("a 404 the route decided before its render is a 404 with its shell, at once", async () => {
    const gate = new Promise<void>(() => undefined);
    const res = await within(run("person", slow(gate, 404), "/de/station/nirgendwo"));
    expect(res).not.toBe("late");
    expect((res as Response).status).toBe(404);
    await (res as Response).body?.cancel();
  });

  it("a redirect the route decided before its render is that redirect, with its target and no body", async () => {
    const res = await run("person", () => () => Promise.resolve(new Response(null, { status: 301, headers: { location: "/de/station/koeln-hbf" } })), "/de/station/Koeln-Hbf");
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/de/station/koeln-hbf");
    expect(await res.text()).toBe("");
  });

  it("a verified crawler's streamed render is held once it has ended, never before", async () => {
    let open: () => void = () => undefined;
    const gate = new Promise<void>((r) => (open = r));
    const res = await run("crawler", slow(gate), "/de/place/koeln");
    expect(res.status).toBe(200);
    const reader = res.body!.getReader();
    await reader.read();
    expect(heldPages().pages).toBe(0);
    open();
    const tail = await rest(reader);
    expect(tail).toContain("Sperrung");
    expect(heldPages().pages).toBe(1);
  });

  it("a render that throws after its first byte: the answer completes as a whole document, its failure logged, never held", async () => {
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const broken = (locals: Locals) => (): Promise<Response> => {
        locals["hasScript"] = true;
        const enc = new TextEncoder();
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(enc.encode(`${SHELL}<main><section id="traffic"><p`));
            setTimeout(() => c.error(new Error("block render failed")), 10);
          },
        });
        return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));
      };
      const res = await run("crawler", broken, "/de/place/koeln");
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain("<h1>Neuigkeiten</h1>");
      expect(html.endsWith("<p></p></section></main></body></html>")).toBe(true);
      expect(wellFormed(html)).toEqual([]);
      const failed = lines.map((l) => JSON.parse(l) as { level: number; kind: string; err?: unknown }).filter((l) => l.kind === "page_stream_failed");
      expect(failed).toHaveLength(1);
      expect(failed[0]!.level).toBe(50);
      expect(JSON.stringify(failed[0]!.err)).toContain("block render failed");
      // a cut page is never the one a crawler's later misses get
      expect(heldPages().pages).toBe(0);
    } finally {
      restore();
    }
  });

  /**
   * A render whose late block's read fails (`streamedBlock`): `before` the shell is written (the read rejected before
   * the first byte left) or after it.
   */
  const failingBlock = (when: "before" | "after") => (locals: Locals) => (): Promise<Response> => {
    locals["hasScript"] = true;
    const enc = new TextEncoder();
    // the read fails a moment later, as an API read does: after the first byte left, for the "after" render
    const block = () => streamedBlock("test_cards", () => new Promise<never>((_, reject) => setTimeout(() => reject(new Error("cards read failed")), 10)));
    const body = new ReadableStream<Uint8Array>({
      async start(c) {
        if (when === "before") await block();
        c.enqueue(enc.encode(SHELL));
        if (when === "after") await block();
        c.enqueue(enc.encode(`<section id="traffic"><p class="error">-</p></section></body></html>`));
        c.close();
      },
    });
    return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
  };

  it("a crawler's render whose block failed after the first byte is answered whole, but never held for its later misses", async () => {
    const res = await run("crawler", failingBlock("after"), "/de/place/koeln");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(all(html, "h1").map(textOf)).toEqual(["Neuigkeiten"]);
    expect(first(html, "#traffic p.error")).not.toBeNull();
    expect(heldPages().pages).toBe(0);
    // so a later miss is the crawler's 503 (main's answer), never a replay of the failed card
    const miss = await run("crawler", () => () => Promise.resolve(new Response(null, { status: 503 })), "/de/place/koeln");
    expect(miss.status).toBe(503);
  });

  it("a block that failed before the first byte: a crawler gets main's 503 (or the copy held before), a person the page", async () => {
    const res = await run("crawler", failingBlock("before"), "/de/place/koeln");
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(await res.text()).toBe("");
    expect(heldPages().pages).toBe(0);
    // with a whole copy held, the verified crawler's 503 is replayed over, as main did; the failed render is not it
    let open: () => void = () => undefined;
    const good = await run("crawler", slow(new Promise<void>((r) => (open = r))), "/de/place/koeln");
    open();
    expect(await good.text()).toContain("Sperrung");
    expect(heldPages().pages).toBe(1);
    const replayed = await run("crawler", failingBlock("before"), "/de/place/koeln");
    expect(replayed.status).toBe(200);
    expect(replayed.headers.get(DEGRADED_HEADER)).toBe("1");
    const copy = await replayed.text();
    expect(copy).toContain("Sperrung");
    expect(first(copy, "p.error")).toBeNull();
    const person = await run("person", failingBlock("before"), "/de/place/koeln");
    expect(person.status).toBe(200);
    expect(first(await person.text(), "#traffic p.error")).not.toBeNull();
  });
});
