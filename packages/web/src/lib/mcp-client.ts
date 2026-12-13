/**
 * A minimal MCP client over the Streamable HTTP transport, on the global fetch: what the site's live example answers
 * need of viafrei-mcp (`lib/site-examples.ts`) and nothing more — `initialize`, the `notifications/initialized`
 * notice, `tools/call`, and the session's DELETE on close. An answer may come as one JSON body or as a server-sent
 * event stream; both are read, and the message with the request's id is the answer. No SDK: the site carries no MCP
 * dependency for four requests a quarter of an hour.
 */

/** The protocol revision the client asks for; the server's answer names the one the session speaks. */
export const MCP_PROTOCOL_VERSION = "2025-06-18";

export type McpFetch = (url: string, init: RequestInit) => Promise<Response>;

/** A `tools/call` result as the server sent it. */
export type McpCallResult = { readonly isError?: unknown; readonly content?: unknown; readonly structuredContent?: unknown; readonly _meta?: unknown };

export type McpClient = {
  readonly callTool: (name: string, args: Readonly<Record<string, unknown>>, timeoutMs: number) => Promise<McpCallResult>;
  readonly close: () => Promise<void>;
};

export type McpClientOptions = {
  readonly url: string;
  readonly clientName: string;
  readonly clientVersion: string;
  /** The deadline of each request of the handshake and of the DELETE. */
  readonly timeoutMs: number;
  readonly fetchImpl?: McpFetch;
};

const NULL_BODY: ReadonlySet<number> = new Set([204, 205, 304]);

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** The JSON-RPC messages of a server-sent event stream: each event's `data:` lines joined, parsed as JSON. */
export function sseMessages(body: string): unknown[] {
  const out: unknown[] = [];
  for (const event of body.replace(/\r\n?/gu, "\n").split("\n\n")) {
    const data = event
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).replace(/^ /u, ""))
      .join("\n");
    if (data.trim() === "") continue;
    try {
      out.push(JSON.parse(data));
    } catch {
      // an event that is no JSON is no message; the answer is looked for among the others
    }
  }
  return out;
}

/** The answer to request `id` in a response: its result, or an Error naming what came instead. */
async function answerOf(res: Response, id: number): Promise<Record<string, unknown>> {
  if (res.status !== 200) throw new Error(`MCP request ${String(id)}: HTTP ${String(res.status)}`);
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  const messages = type.startsWith("text/event-stream") ? sseMessages(text) : [JSON.parse(text) as unknown];
  for (const m of messages.flatMap((x): unknown[] => (Array.isArray(x) ? (x as unknown[]) : [x]))) {
    const msg = obj(m);
    if (msg === null || msg["id"] !== id) continue;
    const err = obj(msg["error"]);
    if (err !== null) throw new Error(`MCP request ${String(id)}: error ${String(err["code"])} ${String(err["message"])}`);
    const result = obj(msg["result"]);
    if (result === null) throw new Error(`MCP request ${String(id)}: no result`);
    return result;
  }
  throw new Error(`MCP request ${String(id)}: no answer with its id`);
}

/** Opens a session (initialize, then the initialized notice) and hands back the client; throws when it could not. */
export async function connectMcp(o: McpClientOptions): Promise<McpClient> {
  const f: McpFetch = o.fetchImpl ?? ((url, init) => fetch(url, init));
  let session: string | null = null;
  let version = MCP_PROTOCOL_VERSION;
  let nextId = 1;
  const headers = (): Record<string, string> => ({
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": version,
    ...(session === null ? {} : { "mcp-session-id": session }),
  });
  const send = async (body: unknown, timeoutMs: number, method = "POST"): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await f(o.url, { method, headers: headers(), signal: controller.signal, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      // the body is read inside the deadline too: a stream that stalls is a request that did not answer
      const text = await res.text();
      // a 204 (or 205, 304) carries no body, and a Response built with one throws
      return new Response(NULL_BODY.has(res.status) ? null : text, { status: res.status, headers: res.headers });
    } finally {
      clearTimeout(timer);
    }
  };
  const request = async (method: string, params: Record<string, unknown>, timeoutMs: number): Promise<Record<string, unknown>> => {
    const id = nextId++;
    const res = await send({ jsonrpc: "2.0", id, method, params }, timeoutMs);
    if (method === "initialize") session = res.headers.get("mcp-session-id");
    return answerOf(res, id);
  };

  const init = await request("initialize", { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: o.clientName, version: o.clientVersion } }, o.timeoutMs);
  if (typeof init["protocolVersion"] === "string" && init["protocolVersion"] !== "") version = init["protocolVersion"];
  const notice = await send({ jsonrpc: "2.0", method: "notifications/initialized" }, o.timeoutMs);
  if (notice.status !== 202 && notice.status !== 200 && notice.status !== 204) throw new Error(`MCP initialized notice: HTTP ${String(notice.status)}`);

  return {
    callTool: async (name, args, timeoutMs) => await request("tools/call", { name, arguments: { ...args } }, timeoutMs),
    close: async () => {
      if (session === null) return;
      // the server may not allow a client to end its session (405): the session then ends at the server's own time
      await send(undefined, o.timeoutMs, "DELETE");
      session = null;
    },
  };
}
