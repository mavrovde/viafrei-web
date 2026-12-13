/**
 * viafrei-mcp as the site's example store meets it (`lib/site-examples.ts` over `lib/mcp-client.ts`), on loopback: a
 * Streamable HTTP endpoint that answers `initialize` (with a session id), the `notifications/initialized` notice, the
 * session's DELETE and `tools/call` — each call answered by the result `fixtures/site-examples-mcp.json` holds for that
 * tool and those arguments (SYNTHETIC but the charging key's, which is the recorded `fixtures/try-it.json`), its `asOf`
 * reset to the stub's age. A call the fixture does not hold is a JSON-RPC error, as the server answers an unknown
 * question. No network beyond 127.0.0.1, never the public server.
 *
 * `fillExamples` runs one pass of the store over it (the real client, the real handshake), the clock set back by the
 * stub's age, so the store holds what a pass `ageMinutes` ago held.
 */
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { connectMcp, type McpCallResult } from "../src/lib/mcp-client.js";
import { SITE_EXAMPLES, type ExamplesDeps } from "../src/lib/site-examples.js";

type Held = { readonly tool: string; readonly args: Readonly<Record<string, unknown>>; readonly result?: McpCallResult; readonly resultFrom?: string; readonly _meta?: Readonly<Record<string, unknown>> };
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

/** Every example key's whole result, as the server answered (or, SYNTHETIC, would answer) it. */
export function siteExampleResults(): Readonly<Record<string, { readonly tool: string; readonly args: Readonly<Record<string, unknown>>; readonly result: McpCallResult }>> {
  const doc = read("site-examples-mcp.json") as { examples: Readonly<Record<string, Held>> };
  return Object.fromEntries(
    Object.entries(doc.examples).map(([key, e]) => {
      const from = e.resultFrom === undefined ? undefined : ((read(e.resultFrom) as { call: { result: McpCallResult } }).call.result);
      const base = structuredClone(e.result ?? from);
      if (base === undefined) throw new Error(`mcp stub: ${key} holds no result`);
      return [key, { tool: e.tool, args: e.args, result: e._meta === undefined ? base : { ...base, _meta: structuredClone(e._meta) } }];
    }),
  );
}

/** Equal as JSON values, keys in any order. */
const same = (a: unknown, b: unknown): boolean => {
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

const body = (req: IncomingMessage): Promise<string> =>
  new Promise((ok, fail) => {
    let s = "";
    req.setEncoding("utf8");
    req.on("data", (c: string) => (s += c));
    req.on("end", () => ok(s));
    req.on("error", fail);
  });

export type McpStub = { readonly url: string; readonly ageMinutes: number; readonly calls: string[]; close(): Promise<void> };

/**
 * `ageMinutes`: how old every answer is; `sourcesOf`: the named keys' answers credit these ids instead (their
 * `_meta.sources` and `_meta.registerSources`), for the business page's refusal of a restricted source (#1190).
 */
export async function startMcpStub(ageMinutes = 4, sourcesOf: Readonly<Record<string, readonly string[]>> = {}): Promise<McpStub> {
  const held = siteExampleResults();
  const calls: string[] = [];
  const server = createServer((req, res) => {
    if (req.method === "DELETE") {
      res.writeHead(200).end();
      return;
    }
    void body(req).then((text) => {
      const msg = JSON.parse(text) as { id?: number; method?: string; params?: { name?: string; arguments?: unknown } };
      if (msg.id === undefined) {
        res.writeHead(202).end();
        return;
      }
      const answer = (result: unknown, headers: Record<string, string> = {}): void => {
        res.writeHead(200, { "content-type": "application/json", ...headers }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
      };
      if (msg.method === "initialize") {
        answer({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "viafrei-mcp-stub", version: "0.0.0" } }, { "mcp-session-id": "stub-session" });
        return;
      }
      if (msg.method !== "tools/call") {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "method not found" } }));
        return;
      }
      calls.push(String(msg.params?.name));
      const hit = Object.entries(held).find(([, e]) => e.tool === msg.params?.name && same(e.args, msg.params?.arguments));
      if (hit === undefined) {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: `the stub holds no answer for ${String(msg.params?.name)}` } }));
        return;
      }
      const [key, e] = hit;
      const at = new Date(Date.now() - ageMinutes * 60_000).toISOString();
      const s = e.result.structuredContent as Record<string, unknown> | undefined;
      const meta = e.result._meta as Record<string, unknown> | undefined;
      const over = sourcesOf[key];
      answer({
        ...e.result,
        ...(s === undefined ? {} : { structuredContent: { ...s, asOf: at } }),
        ...(meta === undefined || over === undefined ? {} : { _meta: { ...meta, sources: [...over], registerSources: [...over] } }),
      });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return {
    url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/mcp`,
    ageMinutes,
    calls,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

/** The store's dependencies over a stub (or over an origin that answers nothing): the real client, the clock set back by `ageMinutes`. */
export function stubDeps(url: string, ageMinutes: number): ExamplesDeps {
  return { connect: () => connectMcp({ url, clientName: "viafrei-site-examples", clientVersion: "1.0.0", timeoutMs: 5_000 }), now: () => Date.now() - ageMinutes * 60_000 };
}

/**
 * A built shell's example store, started and filled from the stub, for a browser suite that reads its examples: the
 * shell holds no answer until its first pass, `WEB_EXAMPLES_FIRST_DELAY_MS` after the first page that shows one
 * (`lib/site-examples.ts`). Start the shell with {@link EXAMPLES_FIRST_PASS_ENV}; this asks a page that shows the
 * examples (so the store starts) and waits until the pass has asked the stub every question, and a moment more for the
 * last answer to be held. Throws when the pass did not come — a suite then reads nothing, never passes on nothing.
 */
export async function examplesHeld(base: string, stub: McpStub, timeoutMs = 15_000): Promise<void> {
  const before = stub.calls.length;
  await (await fetch(`${base}/de/business`)).text();
  const until = Date.now() + timeoutMs;
  while (stub.calls.length - before < SITE_EXAMPLES.length) {
    if (Date.now() > until) throw new Error(`the shell's example store asked ${String(stub.calls.length - before)} of ${String(SITE_EXAMPLES.length)} questions within ${String(timeoutMs)} ms`);
    await new Promise((r) => setTimeout(r, 100));
  }
  await new Promise((r) => setTimeout(r, 250));
}

/** The shell's first example pass at the soonest the settings allow (3 s), for {@link examplesHeld}. */
export const EXAMPLES_FIRST_PASS_ENV = { WEB_EXAMPLES_FIRST_DELAY_MS: "3000" } as const;
