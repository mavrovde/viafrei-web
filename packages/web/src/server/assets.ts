/**
 * The browser files of the site, `/_a/<name>.<hash>.<ext>`, as every instance answers them (viafrei-web#358).
 *
 * While a release replaces the instances one after the other, a page of the new version may ask an instance of the old
 * one for its files, and a page of the old version one that lacks a file. So an instance without the file asks the others
 * once (`WEB_PEERS_HOST`, a name that resolves to every instance), and says 404 only when none has it. An ask carries
 * `PEER_HEADER`, and an instance never passes on a request that carries it. Only a name of the hashed form is asked for,
 * for `WEB_PEERS_TIMEOUT_MS` in all and at most `WEB_PEERS_ASKS_MAX` names at a time: a flood of made-up names costs
 * the instances no more than that.
 *
 * Only a file that was sent may be kept by a browser or a cache in front. Every other answer is `no-store`, one nobody
 * thought of included: a 404 kept for the minute of a release took the design from every reader.
 */
import { lookup } from "node:dns/promises";
import { existsSync, readdirSync } from "node:fs";
import type { RequestListener, ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import type { Env } from "../lib/process-env.js";

const PREFIX = "/_a/";
/** A file named by its content, in no folder. */
const HASHED = /^[\w.-]+\.[\w-]{8,}\.[a-z0-9]{2,5}$/u;
/** On a request of one instance to another. */
export const PEER_HEADER = "x-vf-asset-peer";
const KEPT = "public, max-age=31536000, immutable";

export type Peers = {
  /** The name that resolves to every instance; null: this one is alone. */
  readonly host: string | null;
  readonly port: number;
  readonly timeoutMs: number;
  readonly asksMax: number;
};
type File = { readonly type: string; readonly body: Buffer };

/** `WEB_PEERS_HOST`, a host name; unset or empty: no other instance is asked. */
export function peersHostOf(env: Env): string | null {
  const host = (env["WEB_PEERS_HOST"] ?? "").trim();
  if (host === "") return null;
  if (!/^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/iu.test(host)) throw new Error(`WEB_PEERS_HOST must be a host name, got '${host}'`);
  return host;
}

/** The names under `client/_a/` of the build that `from` (a file of its server) belongs to; null where there is no build. */
export function builtAssets(from: string): ReadonlySet<string> | null {
  for (let dir = dirname(from), i = 0; i < 6; i++, dir = dirname(dir)) {
    const assets = join(dir, "client", "_a");
    if (existsSync(assets)) return new Set(readdirSync(assets, { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/")));
  }
  return null;
}

const ownAddresses = (): ReadonlySet<string> => new Set(Object.values(networkInterfaces()).flatMap((list) => (list ?? []).map((a) => a.address)));

/** Asks every other instance for a file at once: the first that has it, or null. */
export function askPeers(p: Peers, own: () => ReadonlySet<string> = ownAddresses): (name: string) => Promise<File | null> {
  const { host } = p;
  const asking = new Map<string, Promise<File | null>>();
  const ask = async (name: string): Promise<File | null> => {
    if (host === null) return null;
    const over = new AbortController();
    const timer = setTimeout(() => over.abort(new Error("timeout")), p.timeoutMs);
    const late = new Promise<never>((_, no) => over.signal.addEventListener("abort", () => no(over.signal.reason as Error)));
    try {
      const all = await Promise.race([lookup(host, { all: true }), late]);
      const mine = own();
      return await Promise.any(
        all.filter((a) => !mine.has(a.address)).map(async (a): Promise<File> => {
          const at = a.family === 6 ? `[${a.address}]` : a.address;
          const r = await fetch(`http://${at}:${String(p.port)}${PREFIX}${name}`, { headers: { [PEER_HEADER]: "1" }, redirect: "error", signal: over.signal });
          if (r.status !== 200) throw new Error(String(r.status));
          return { type: r.headers.get("content-type") ?? "application/octet-stream", body: Buffer.from(await r.arrayBuffer()) };
        }),
      );
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      over.abort();
    }
  };
  return (name) => {
    const held = asking.get(name);
    if (held !== undefined) return held;
    if (asking.size >= p.asksMax) return Promise.resolve(null);
    const asked = ask(name).finally(() => asking.delete(name));
    asking.set(name, asked);
    return asked;
  };
}

/** Every answer of `res` says by its own status whether it may be kept. */
function keptByStatus(res: ServerResponse): void {
  const writeHead = res.writeHead.bind(res) as (...args: unknown[]) => ServerResponse;
  // node writes a head nobody wrote through this method too
  res.writeHead = ((status: number, ...rest: unknown[]): ServerResponse => {
    res.setHeader("Cache-Control", status === 200 || status === 206 || status === 304 ? KEPT : "no-store");
    return writeHead(status, ...rest);
  });
}

/** `next`, the site's own answer, with `/_a/` answered as above. `built`: the files this instance has; null: `next` alone knows. */
export function withAssets(next: RequestListener, built: ReadonlySet<string> | null, ask: (name: string) => Promise<File | null>): RequestListener {
  return (req, res) => {
    const path = (req.url ?? "").split(/[?#]/u, 1)[0] ?? "";
    if (!path.startsWith(PREFIX)) {
      next(req, res);
      return;
    }
    keptByStatus(res);
    const name = path.slice(PREFIX.length);
    if (built === null || built.has(name)) {
      next(req, res);
      return;
    }
    const mayAsk = (req.method === "GET" || req.method === "HEAD") && HASHED.test(name) && req.headers[PEER_HEADER] === undefined;
    void (mayAsk ? ask(name) : Promise.resolve(null)).then((file) => {
      if (res.destroyed) return;
      if (file === null) res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("not found\n");
      else res.writeHead(200, { "Content-Type": file.type, "Content-Length": String(file.body.length) }).end(file.body);
    });
  };
}
