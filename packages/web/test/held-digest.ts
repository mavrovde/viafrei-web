/**
 * The e2e fixture's real digest behind a front that keeps every answer it gave, for the tests that render real pages
 * with Astro's container under the page's own read deadlines (`WEB_PLACE_TIMEOUT_MS`, at most two seconds).
 *
 * The real digest runs in the test's own process and renders each fragment on every read (the A7 page ~50–100 ms of
 * CPU alone); on a loaded machine one such read can pass the page's deadline, and the page then renders its
 * "unavailable" answer, so what a test sees would depend on the machine's load. `warm` renders the test's pages through
 * the front until a whole round asks nothing new; from then on every read is answered from memory, byte for byte the
 * digest's own answer (status, headers, body) to that same request (method, path, headers), and the digest renders
 * nothing while a case runs. The fixture is deterministic (its clock is fixed), so a kept answer is the answer the digest
 * would give again. A read the front has not kept is still passed to the digest, so a case never meets a made-up answer.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { startRealDigest } from "../e2e/real-digest.js";

type Kept = { readonly status: number; readonly headers: Readonly<Record<string, string>>; readonly body: Buffer };

/** Headers that belong to one connection or one encoding, never to the answer itself. */
const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "content-length", "content-encoding", "host"]);

/** At most this many warm-up rounds: the pages ask a fixed set of reads, so a second round normally asks nothing new. */
const WARM_ROUNDS_MAX = 5;

const keyOf = (req: IncomingMessage, body: Buffer): string => {
  const headers = Object.entries(req.headers)
    .filter(([k]) => !HOP.has(k))
    .map(([k, v]) => `${k}:${Array.isArray(v) ? v.join(",") : (v ?? "")}`)
    .sort();
  return JSON.stringify([req.method ?? "GET", req.url ?? "/", headers, body.toString("base64")]);
};

const bodyOf = (req: IncomingMessage): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });

export type HeldDigest = {
  readonly url: string;
  /** Renders the pages (`round`) until a whole round asks the digest nothing the front has not kept. */
  warm: (round: () => Promise<unknown>) => Promise<void>;
  close: () => Promise<void>;
};

export async function startHeldDigest(opts: Parameters<typeof startRealDigest>[0] = {}): Promise<HeldDigest> {
  const digest = await startRealDigest(opts);
  const kept = new Map<string, Kept>();
  const pending = new Set<Promise<unknown>>();
  let misses = 0;

  const answer = (res: ServerResponse, k: Kept): void => {
    res.writeHead(k.status, { ...k.headers, "content-length": String(k.body.length) });
    res.end(k.body);
  };

  const pass = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const body = await bodyOf(req);
    const key = keyOf(req, body);
    const held = kept.get(key);
    if (held !== undefined) return answer(res, held);
    misses += 1;
    const headers = Object.fromEntries(Object.entries(req.headers).flatMap(([k, v]) => (HOP.has(k) || v === undefined ? [] : [[k, Array.isArray(v) ? v.join(",") : v]])));
    const method = req.method ?? "GET";
    // no deadline here: the digest is given all the time it needs, and its answer is kept even when the page that asked
    // has stopped waiting for it
    const read = fetch(`${digest.url}${req.url ?? "/"}`, { method, headers, ...(method === "GET" || method === "HEAD" ? {} : { body: new Uint8Array(body) }) }).then(async (r) => {
      const k: Kept = { status: r.status, headers: Object.fromEntries([...r.headers].filter(([h]) => !HOP.has(h))), body: Buffer.from(await r.arrayBuffer()) };
      kept.set(key, k);
      return k;
    });
    pending.add(read);
    try {
      answer(res, await read);
    } finally {
      pending.delete(read);
    }
  };

  const server: Server = createServer((req, res) => {
    pass(req, res).catch((e: unknown) => {
      // a read the digest could not answer is the test's failure, said as the digest's own 502 would be
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end(String(e));
    });
  });
  // the front never closes an idle connection itself (`close` ends them all): on a loaded machine the site's client,
  // its timers late, would reuse a socket the server's five idle seconds had just closed, and its read would fail
  server.keepAliveTimeout = 0;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));

  return {
    url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    warm: async (round) => {
      for (let n = 1; n <= WARM_ROUNDS_MAX; n += 1) {
        misses = 0;
        await round();
        // a read a page stopped waiting for is still being kept: the round is done when it is
        while (pending.size > 0) await Promise.allSettled([...pending]);
        if (misses === 0) return;
      }
      throw new Error(`the pages still asked the digest something new after ${String(WARM_ROUNDS_MAX)} warm-up rounds`);
    },
    close: async () => {
      await new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      });
      await digest.close();
    },
  };
}
