/** The browser files as the instances answer them: a file another instance has is found, asked for once, and only a file that was sent may be kept. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { askPeers, builtAssets, PEER_HEADER, peersHostOf, withAssets, type Peers } from "../src/server/assets.js";

const NEW = "site.C3wqYy2N.css";
const OLD = "client.svelte.BQ-9fj_1.js";
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r))));
});
const listen = async (l: RequestListener): Promise<number> => {
  const s = createServer(l);
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  return (s.address() as AddressInfo).port;
};
/** The adapter's part: it sends the files of the build, a 412 for a precondition, and a page for every other address. */
const site = (files: Readonly<Record<string, string>>): RequestListener => (req, res) => {
  const body = files[(req.url ?? "").slice(4)];
  if (body === undefined) return void res.setHeader("Cache-Control", "no-cache").end("a page");
  if (req.headers["if-match"] !== undefined) return void res.writeHead(412).end();
  if (req.headers["if-none-match"] !== undefined) res.statusCode = 304;
  res.setHeader("Content-Type", "text/css").end(body);
};
const instance = (files: Readonly<Record<string, string>>, ask: (name: string) => Promise<{ type: string; body: Buffer } | null>): Promise<number> => listen(withAssets(site(files), new Set(Object.keys(files)), ask));
const alone = askPeers({ host: null, port: 1, timeoutMs: 100, asksMax: 4 });
const peers = (port: number, o: Partial<Peers> = {}): ReturnType<typeof askPeers> => askPeers({ host: "127.0.0.1", port, timeoutMs: 1_000, asksMax: 4, ...o }, () => new Set());
const get = async (port: number, path: string, headers: Readonly<Record<string, string>> = {}, method = "GET"): Promise<readonly [number, string | null, string]> => {
  const r = await fetch(`http://127.0.0.1:${String(port)}${path}`, { headers, method });
  return [r.status, r.headers.get("cache-control"), await r.text()];
};
const KEPT = "public, max-age=31536000, immutable";

describe("a browser file this instance lacks", () => {
  it("is taken from the instance that has it, with its type, to be kept as any", async () => {
    const other = await instance({ [NEW]: "new css" }, alone);
    const old = await instance({ [OLD]: "old js" }, peers(other));
    expect(await get(old, `/_a/${NEW}`)).toEqual([200, KEPT, "new css"]);
    expect((await fetch(`http://127.0.0.1:${String(old)}/_a/${NEW}`)).headers.get("content-type")).toBe("text/css");
    expect(await get(old, `/_a/${NEW}?v=1`, {}, "HEAD")).toEqual([200, KEPT, ""]);
  });
  it("that no instance has is a 404 nobody keeps", async () => {
    const other = await instance({}, alone);
    expect(await get(await instance({}, peers(other)), `/_a/${NEW}`)).toEqual([404, "no-store", "not found\n"]);
    expect(await get(await instance({}, alone), `/_a/${NEW}`)).toEqual([404, "no-store", "not found\n"]);
  });
  it("is asked for once: a request of another instance is never passed on", async () => {
    const seen: (string | undefined)[] = [];
    const third = await listen((req, res) => (seen.push(req.headers[PEER_HEADER] as string | undefined), res.writeHead(404).end()));
    const second = await instance({}, peers(third));
    expect((await get(second, `/_a/${NEW}`))[0]).toBe(404);
    expect(seen).toEqual(["1"]);
    expect((await get(second, `/_a/${NEW}`, { [PEER_HEADER]: "1" }))[0]).toBe(404);
    expect(seen).toHaveLength(1);
  });
  it.each(["site.css", "sub/site.C3wqYy2N.css", "..%2fsite.C3wqYy2N.css", "site.C3wqYy2N.css/", ""])("a name not made from a file's content is not asked for: %j", async (name) => {
    const asked: string[] = [];
    const port = await instance({}, (n) => (asked.push(n), Promise.resolve(null)));
    expect((await get(port, `/_a/${name}`)).slice(0, 2)).toEqual([404, "no-store"]);
    expect((await get(port, `/_a/${NEW}`, {}, "POST"))[0]).toBe(404);
    expect(asked).toEqual([]);
  });
  it("is given up after the time set, and a flood asks for no more names at once than set", async () => {
    let open = 0;
    const slow = await listen((_, res) => (open++, void setTimeout(() => res.end("late"), 2_000).unref()));
    const ask = peers(slow, { timeoutMs: 150, asksMax: 2 });
    const t0 = Date.now();
    expect(await Promise.all([ask(NEW), ask(NEW), ask(OLD), ask("third.AAAAAAAA.js")])).toEqual([null, null, null, null]);
    expect(Date.now() - t0).toBeLessThan(1_500);
    expect(open).toBe(2);
    // the room is free again
    expect(await peers(await instance({ [NEW]: "x" }, alone), { asksMax: 1 })(NEW)).not.toBeNull();
  });
  it("does not ask itself, and an unknown host is a miss", async () => {
    const own = await instance({ [NEW]: "x" }, alone);
    expect(await askPeers({ host: "127.0.0.1", port: own, timeoutMs: 500, asksMax: 1 }, () => new Set(["127.0.0.1"]))(NEW)).toBeNull();
    expect(await askPeers({ host: "nobody.invalid", port: own, timeoutMs: 500, asksMax: 1 })(NEW)).toBeNull();
  });
});

describe("what may be kept", () => {
  it("a file that was sent and its unchanged answer, nothing else; a page is left as it is", async () => {
    const port = await instance({ [NEW]: "css" }, alone);
    expect(await get(port, `/_a/${NEW}`)).toEqual([200, KEPT, "css"]);
    expect((await get(port, `/_a/${NEW}`, { "if-none-match": "x" })).slice(0, 2)).toEqual([304, KEPT]);
    expect((await get(port, `/_a/${NEW}`, { "if-match": "x" })).slice(0, 2)).toEqual([412, "no-store"]);
    expect(await get(port, "/de")).toEqual([200, "no-cache", "a page"]);
  });
});

describe("the build and the setting", () => {
  it("reads the files of the build its server file belongs to", () => {
    const dir = mkdtempSync(join(tmpdir(), "assets-358-"));
    mkdirSync(join(dir, "client", "_a", "sub"), { recursive: true });
    mkdirSync(join(dir, "server", "chunks"), { recursive: true });
    writeFileSync(join(dir, "client", "_a", NEW), "");
    writeFileSync(join(dir, "client", "_a", "sub", "x.js"), "");
    try {
      for (const f of [["server", "entry.mjs"], ["server", "chunks", "a.mjs"]]) expect([...builtAssets(join(dir, ...f))!].sort()).toEqual([NEW, "sub", "sub/x.js"].sort());
      expect(builtAssets("/nowhere/server/entry.mjs")).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("WEB_PEERS_HOST is a host name or nothing", () => {
    expect([peersHostOf({}), peersHostOf({ WEB_PEERS_HOST: " " }), peersHostOf({ WEB_PEERS_HOST: "site-instances.example" })]).toEqual([null, null, "site-instances.example"]);
    for (const bad of ["http://x", "x:8792", "a b", "-x"]) expect(() => peersHostOf({ WEB_PEERS_HOST: bad }), bad).toThrow(/WEB_PEERS_HOST/u);
  });
});
