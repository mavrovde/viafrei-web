/**
 * The browser files of the other releases, from the folder all instances of the site share.
 *
 * During a switch two releases serve at once, and a page of one asks its `/_a/` files of an instance of the other. So
 * every release puts its files into one shared folder before it serves (`publish-assets.ts`), and an instance that is
 * asked for a file it has not got reads it there. Its own files always come from its own image: a folder that is
 * missing, full or slow costs a reader of this release nothing.
 *
 * A folder that hangs may not take the process with it. Node reads files on four threads, which the site's own files need
 * too, and a read that hangs holds one until it ends. So at most `readsAtOnce` reads are under way, half of the threads,
 * and a reader waits `readMs` at most. While a read is out that did not end in that time, the folder is not asked at all:
 * the answer comes at once. It is asked again as soon as those reads have ended.
 */
import { constants } from "node:fs";
import { open, readdir, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import { createApiLimiter } from "../api/cache.js";
import { withDeadline } from "../lib/read-deadline.js";
import { logLine } from "../lib/log.js";
import type { Env } from "../lib/process-env.js";
import { readSettings, readSharedAssetsDir } from "../lib/settings.js";

/** Where the files lie in the shared folder: apart from what the publishing keeps for itself, which is never served. */
export const FILES_DIR = "_a";
const PREFIX = "/_a/";
/** A name the build gives a file: one path segment that does not start with a dot, no longer than a file system takes. */
const NAME = /^\w[\w.-]{0,254}$/;
export const isAssetName = (name: string): boolean => NAME.test(name);

const TYPES: Readonly<Record<string, string>> = {
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  webp: "image/webp",
  png: "image/png",
  svg: "image/svg+xml",
  woff2: "font/woff2",
};
const typeOf = (name: string): string => TYPES[name.slice(name.lastIndexOf(".") + 1)] ?? "application/octet-stream";

/** What is asked of a file, null where there is none: in a folder many write to, one that was listed may be gone by now. */
export async function unlessGone<T>(asked: Promise<T>): Promise<T | null> {
  try {
    return await asked;
  } catch (e) {
    if ((e as { readonly code?: unknown }).code === "ENOENT") return null;
    throw e;
  }
}

/** A file opened for reading, null where there is none; a link is not followed. */
const opened = (path: string): Promise<FileHandle | null> => unlessGone(open(path, constants.O_RDONLY | constants.O_NOFOLLOW));

/** The bytes of a file of at most `maxBytes`, null where there is none. */
export async function readAsset(path: string, maxBytes: number): Promise<Buffer | null> {
  const file = await opened(path);
  if (file === null) return null;
  try {
    const { size } = await file.stat();
    if (size > maxBytes) throw new Error(`the file has ${String(size)} bytes, more than ${String(maxBytes)}`);
    return await file.readFile();
  } finally {
    await file.close();
  }
}

type SharedOptions = { readonly dir: string; readonly readMs: number; readonly readsAtOnce: number; readonly fileMaxBytes: number };
type Reader = (name: string) => Promise<Buffer | null>;

/** Reads by name: the bytes, null where the folder has no such file; fails when the folder does not answer in time. */
export function sharedReader(o: SharedOptions, read: typeof readAsset = readAsset): Reader {
  const turns = createApiLimiter(o.readsAtOnce);
  const late = `the shared folder did not answer within ${String(o.readMs)} ms`;
  let overdue = 0;
  return async (name) => {
    if (overdue > 0) throw new Error(`the shared folder is not asked: ${String(overdue)} of its reads did not end`);
    const endsAt = performance.now() + o.readMs;
    const release = await turns.acquire("first", o.readMs);
    if (release === null) throw new Error(late);
    const reading = read(join(o.dir, FILES_DIR, name), o.fileMaxBytes).finally(() => { release(); });
    const body = await withDeadline(reading, endsAt - performance.now(), undefined);
    if (body === undefined) {
      overdue += 1;
      const ended = (): void => { overdue -= 1; };
      void reading.then(ended, ended);
      throw new Error(late);
    }
    return body;
  };
}

/** What is needed of node's server, its requests and its answers: no module that could open a connection is named here (`assets.ts`). */
type Asked = { readonly method?: string | undefined; readonly url?: string | undefined; readonly headers: { readonly "if-none-match"?: string | undefined } };
type Answer = { setHeader: (name: string, value: string) => unknown; writeHead: (status: number, headers?: Record<string, string | number>) => unknown; end: (body?: Buffer) => unknown };
type Listener = (req: Asked, res: Answer) => void;
type SharedServer = { listeners: (event: "request") => unknown[]; removeAllListeners: (event: "request") => unknown; on: (event: "request", l: Listener) => unknown };

/** The file's name in a request for one that this release does not have itself, else null. */
function otherName(req: Asked, own: ReadonlySet<string>): string | null {
  if (req.method !== "GET" && req.method !== "HEAD") return null;
  const [path = ""] = (req.url ?? "").split("?");
  const name = path.startsWith(PREFIX) ? path.slice(PREFIX.length) : "";
  return isAssetName(name) && !own.has(name) ? name : null;
}

/** Sends a file. Its name says its content, so the name is its tag (a proxy that packs the answer marks the tag weak). */
function send(req: Asked, res: Answer, name: string, body: Buffer): void {
  const tag = `"${name}"`;
  res.setHeader("ETag", tag);
  const known = (req.headers["if-none-match"] ?? "").split(",").map((t) => t.trim().replace(/^W\//, ""));
  if (known.includes(tag)) {
    res.writeHead(304);
    res.end();
    return;
  }
  res.writeHead(200, { "Content-Type": typeOf(name), "Content-Length": body.length });
  // node sends no body to a HEAD
  res.end(body);
}

/** What an instance answers with: its own files' names, the shared folder's reader, and when to ask again after a failure. */
export type Shared = { readonly own: ReadonlySet<string>; readonly read: Reader; readonly retryAfterS: number };

/** The shared folder as the environment names it, with the names in `ownDir`; null without one: the instance serves its own files alone. */
export async function sharedAssets(env: Env, ownDir: string): Promise<Shared | null> {
  const dir = readSharedAssetsDir(env);
  if (dir === null) return null;
  const s = readSettings(env);
  const read = sharedReader({ dir, readMs: s.sharedAssetsReadMs, readsAtOnce: s.sharedAssetsReadsAtOnce, fileMaxBytes: s.sharedAssetsFileMaxBytes });
  return { own: new Set(await readdir(ownDir)), read, retryAfterS: s.unavailableRetryAfterS };
}

/**
 * Puts the shared folder before the server's own listeners, for the names this release does not have. A name the folder
 * does not have either goes on to them (a 404); a folder that fails is a 503, as nobody knows whether the file exists.
 */
export function withSharedAssets(server: SharedServer, { own, read, retryAfterS }: Shared): void {
  const before = server.listeners("request") as Listener[];
  const goOn: Listener = (req, res) => before.forEach((l) => l.call(server, req, res));
  const answer = async (req: Asked, res: Answer, name: string): Promise<void> => {
    let body: Buffer | null;
    try {
      body = await read(name);
    } catch (err) {
      logLine(40, { kind: "shared_assets_read", key: name, err }, "a browser file could not be read from the shared folder");
      res.writeHead(503, { "Retry-After": retryAfterS });
      res.end();
      return;
    }
    if (body === null) goOn(req, res);
    else send(req, res, name, body);
  };
  server.removeAllListeners("request");
  server.on("request", (req, res) => {
    const name = otherName(req, own);
    if (name === null) goOn(req, res);
    else void answer(req, res, name);
  });
}
