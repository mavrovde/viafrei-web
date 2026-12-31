/** The folder all instances share their browser files in: what a start puts there and removes, and what an instance answers from it. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setLogSink } from "../src/lib/log.js";
import { withAssetRule } from "../src/server/assets.js";
import { publishAssets, publishCommand, releasesToKeep } from "../src/server/publish-assets.js";
import { sharedAssets, sharedReader, withSharedAssets } from "../src/server/shared-assets.js";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1);
const LIMITS = { keepDays: 14, fileMaxBytes: 1000, publishMaxMs: 2000 };

let root: string;
let shared: string;
let lines: { kind: string; key?: string; count?: number; err?: { message: string } }[];
let restore: () => void;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "shared-assets-"));
  shared = join(root, "shared");
  lines = [];
  restore = setLogSink((line) => lines.push(JSON.parse(line) as (typeof lines)[number]));
});
afterEach(() => {
  restore();
  rmSync(root, { recursive: true, force: true });
});

/** The browser files of one release, each with its name as content unless another is given. */
function release(id: string, files: readonly string[], bodies: Readonly<Record<string, string>> = {}): string {
  const dir = join(root, id);
  mkdirSync(dir);
  for (const name of files) writeFileSync(join(dir, name), bodies[name] ?? name);
  return dir;
}
const start = (ownDir: string, day = 0, dir = shared): ReturnType<typeof publishAssets> => publishAssets({ ownDir, dir, now: T0 + day * DAY, ...LIMITS });
const held = (): string[] => readdirSync(join(shared, "_a")).sort();
const contentOf = (name: string): string => readFileSync(join(shared, "_a", name), "utf8");
const failures = (p: Awaited<ReturnType<typeof publishAssets>>): string[] => p.failed.map((f) => `${f.name}: ${(f.err as Error).message}`);

describe("a release put into the shared folder", () => {
  it("places every file whole, finds them there at the next start, and leaves nothing half written", async () => {
    const a = release("a", ["_astro.js", "site.css"]);
    expect(await start(a)).toEqual({ placed: ["_astro.js", "site.css"], present: [], removed: [], failed: [] });
    expect(await start(a)).toEqual({ placed: [], present: ["_astro.js", "site.css"], removed: [], failed: [] });
    expect(contentOf("site.css")).toBe("site.css");
    expect(readdirSync(join(shared, "tmp"))).toEqual([]);
    expect(readdirSync(join(shared, "releases"))).toHaveLength(1);
  });

  it("never replaces another content under a name: that file fails, the others are placed", async () => {
    await start(release("a", ["same.js"]));
    const done = await start(release("b", ["new.js", "same.js"], { "same.js": "other" }));
    expect(done.placed).toEqual(["new.js"]);
    expect(failures(done)).toEqual([expect.stringMatching(/^same\.js: .*another content/)]);
    expect(contentOf("same.js")).toBe("same.js");
  });

  it("two releases of many instances that start at once lose no file and fail nothing", async () => {
    const names = (id: string): string[] => ["common.js", ...Array.from({ length: 20 }, (_, i) => `${id}${String(i)}.js`)];
    const [a, b] = [release("a", names("a")), release("b", names("b"))];
    const all = await Promise.all([a, b, a, b, a, b].map((dir) => start(dir)));
    expect(all.flatMap(failures)).toEqual([]);
    expect(held()).toEqual([...new Set([...names("a"), ...names("b")])].sort());
    expect(all.flatMap((p) => p.placed).sort()).toEqual(held());
    expect(readdirSync(join(shared, "tmp"))).toEqual([]);
  });

  it("does not take a name, a size or a link a browser file may not have", async () => {
    const a = release("a", [".hidden", "big.js", "ok.js"], { "big.js": "x".repeat(1001) });
    symlinkSync(join(a, "ok.js"), join(a, "link.js"));
    const done = await start(a);
    expect(done.placed).toEqual(["ok.js"]);
    expect(done.failed.map((f) => f.name)).toEqual([".hidden", "big.js", "link.js"]);
  });

  it("clears away what a stopped writer left, not what one is writing", async () => {
    const a = release("a", ["a.js"]);
    await start(a);
    for (const [name, age] of [["left", 3000], ["writing", 1000]] as const) {
      writeFileSync(join(shared, "tmp", name), "");
      utimesSync(join(shared, "tmp", name), new Date(T0 - age), new Date(T0 - age));
    }
    await start(a);
    expect(readdirSync(join(shared, "tmp"))).toEqual(["writing"]);
  });
});

describe("what is removed", () => {
  it("a replaced release's own files, once the days since its replacement have passed", async () => {
    const [a, b] = [release("a", ["a.js", "both.js"]), release("b", ["b.js", "both.js"])];
    await start(a);
    // a served for a month: its days are counted from now on
    expect((await start(b, 30)).removed).toEqual([]);
    expect((await start(b, 44)).removed).toEqual([]);
    expect((await start(b, 45)).removed).toEqual(["a.js"]);
    expect(held()).toEqual(["b.js", "both.js"]);
    expect(readdirSync(join(shared, "releases"))).toHaveLength(1);
  });

  it("a release that came back is the current one, the one it replaced is counted from then", () => {
    const kept = (releases: Parameters<typeof releasesToKeep>[0], day: number): string[] => releasesToKeep(releases, day * DAY, 14).flatMap((r) => r.files);
    const back = [{ files: ["a"], first: 0, last: 20 * DAY }, { files: ["b"], first: 10 * DAY, last: 10 * DAY }];
    expect(kept(back, 34)).toEqual(["a", "b"]);
    expect(kept(back, 35)).toEqual(["a"]);
    // two that take turns: the earlier one is replaced by the later one's last start
    const turns = [{ files: ["a"], first: 0, last: 2 * DAY }, { files: ["b"], first: DAY, last: 3 * DAY }];
    expect(kept(turns, 17)).toEqual(["a", "b"]);
    expect(kept(turns, 18)).toEqual(["b"]);
  });

  it("nothing, while a record cannot be read; this release's files are placed all the same", async () => {
    await start(release("a", ["a.js"]));
    writeFileSync(join(shared, "_a", "nobodys.js"), "");
    const b = release("b", ["b.js"]);
    for (const [i, text] of ["{", "null", '{"files":["a.js"]}', '{"files":"a.js","first":1,"last":1}'].entries()) {
      writeFileSync(join(shared, "releases", "broken.json"), text);
      const done = await start(b, 100);
      expect(done.removed, text).toEqual([]);
      expect(done.failed.map((f) => f.name), text).toEqual(["releases"]);
      expect([...done.placed, ...done.present], text).toEqual(["b.js"]);
      expect(held(), String(i)).toEqual(["a.js", "b.js", "nobodys.js"]);
    }
    rmSync(join(shared, "releases", "broken.json"));
    expect((await start(b, 100)).removed).toEqual(["nobodys.js"]);
  });
});

describe("the step before the site's start", () => {
  const env = (more: Record<string, string> = {}): Record<string, string> => ({ WEB_SHARED_ASSETS_DIR: shared, ...more });
  const kinds = (): string[] => lines.map((l) => `${l.kind} ${String(l.count ?? l.key ?? "")}`.trim());

  it("says what it did", async () => {
    await publishCommand(env(), release("a", ["a.js", "b.js"]));
    expect(kinds()).toEqual(["shared_assets_placed 2", "shared_assets_present 0", "shared_assets_removed 0"]);
  });
  it("does nothing without a folder, and says so", async () => {
    await publishCommand({}, join(root, "nothing"));
    expect(kinds()).toEqual(["shared_assets_off"]);
  });
  it("ends well when the folder cannot be made or written, and says every part", async () => {
    writeFileSync(shared, "a file in its place");
    await publishCommand(env(), release("a", ["a.js"]));
    expect(kinds().slice(0, -3)).toEqual(["_a", "releases", "tmp", "tmp", "releases", "a.js"].map((k) => `shared_assets_publish ${k}`));
  });
  it("ends well when nothing can be written, and leaves what is there", async () => {
    const a = release("a", ["a.js"]);
    await start(a);
    const b = release("b", ["b.js"]);
    rmSync(join(shared, "tmp"), { recursive: true });
    writeFileSync(join(shared, "tmp"), "a file in its place");
    await publishCommand(env(), b);
    expect(kinds()).toContain("shared_assets_publish b.js");
    expect(held()).toEqual(["a.js"]);
  });
  it("ends well when the folder hangs, after its time, and when its own files cannot be listed", async () => {
    await publishCommand(env({ WEB_SHARED_ASSETS_PUBLISH_MAX_MS: "2000" }), "", () => new Promise(() => undefined));
    expect(lines[0]?.err?.message).toBe("not done within 2000 ms");
    await publishCommand(env(), join(root, "nothing"));
    expect(kinds()).toEqual(["shared_assets_publish", "shared_assets_publish"]);
  });
  it("fails for a setting it cannot take", async () => {
    for (const bad of ["relative", "/", "/a/", "/a/../b", "/a//b", "/a b"]) await expect(publishCommand({ WEB_SHARED_ASSETS_DIR: bad }, root), bad).rejects.toThrow(/^WEB_SHARED_ASSETS_DIR must be/);
    await expect(publishCommand(env({ WEB_SHARED_ASSETS_KEEP_DAYS: "0" }), root)).rejects.toThrow(/^WEB_SHARED_ASSETS_KEEP_DAYS must be/);
    expect(existsSync(shared)).toBe(false);
  });
});

describe("what an instance answers", () => {
  const servers: Server[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r))));
  });
  /** An instance of the release in `ownDir` before the shared folder, or before `read` in its place. */
  async function instance(ownDir: string, read?: (name: string) => Promise<Buffer | null>): Promise<(path: string, init?: RequestInit) => Promise<Response>> {
    const own: RequestListener = (req, res) => {
      const path = join(ownDir, (req.url ?? "").split("?")[0]!.replace("/_a/", ""));
      if (statSync(path, { throwIfNoEntry: false })?.isFile() === true) res.end(`own ${readFileSync(path, "utf8")}`);
      else res.writeHead(404).end("the site's page");
    };
    const server = createServer(own);
    const found = await sharedAssets({ WEB_SHARED_ASSETS_DIR: shared }, ownDir);
    withSharedAssets(server, { ...found!, ...(read === undefined ? {} : { read }) });
    withAssetRule(server);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    servers.push(server);
    return (path, init) => fetch(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}${path}`, init);
  }
  const seen = async (r: Response): Promise<unknown[]> => [r.status, await r.text(), r.headers.get("cache-control")];
  const KEPT = "public, max-age=31536000, immutable";

  it("during a switch every file of both releases, from every instance; its own from its own image", async () => {
    const [a, b] = [release("a", ["a.js", "both.css"]), release("b", ["b.js", "both.css"])];
    await start(a);
    await start(b);
    for (const [dir, own] of [[a, ["a.js", "both.css"]], [b, ["b.js", "both.css"]]] as const) {
      const get = await instance(dir);
      for (const name of ["a.js", "b.js", "both.css"]) {
        const said = (own as readonly string[]).includes(name) ? `own ${name}` : name;
        expect(await seen(await get(`/_a/${name}?v=1`)), `${dir} ${name}`).toEqual([200, said, KEPT]);
      }
    }
  });

  it("type, length and tag of a file, its unchanged answer, and no body to a HEAD", async () => {
    await start(release("b", ["b.css", "b.bin"]));
    const get = await instance(release("a", ["a.js"]));
    const r = await get("/_a/b.css");
    expect([r.headers.get("content-type"), r.headers.get("content-length"), r.headers.get("etag")]).toEqual(["text/css; charset=utf-8", "5", '"b.css"']);
    expect((await get("/_a/b.bin")).headers.get("content-type")).toBe("application/octet-stream");
    for (const tag of ['"b.css"', 'W/"b.css"', '"x", "b.css"']) expect(await seen(await get("/_a/b.css", { headers: { "if-none-match": tag } })), tag).toEqual([304, "", KEPT]);
    expect((await get("/_a/b.css", { headers: { "if-none-match": '"x"' } })).status).toBe(200);
    expect(await seen(await get("/_a/b.css", { method: "HEAD" }))).toEqual([200, "", KEPT]);
  });

  it("asks the folder for nothing but a file of another release", async () => {
    const asked: string[] = [];
    const get = await instance(release("a", ["a.js"]), (name) => {
      asked.push(name);
      return Promise.resolve(null);
    });
    for (const path of ["/_a/a.js", "/de", "/_a/", "/_a/.tmp", "/_a/x/y.js", "/_a/..%2freleases", "/releases/x.json"]) await get(path);
    await get("/_a/b.js", { method: "POST" });
    expect(asked).toEqual([]);
    expect(await seen(await get("/_a/b.js"))).toEqual([404, "the site's page", "no-store"]);
    expect(asked).toEqual(["b.js"]);
  });

  it("a missing folder is a 404, one that fails a 503 to ask again; its own files are served either way", async () => {
    const a = release("a", ["a.js"]);
    const get = await instance(a);
    expect((await get("/_a/b.js")).status).toBe(404);
    expect((await get("/_a/a.js")).status).toBe(200);
    // a folder in the place of the file cannot be read
    mkdirSync(join(shared, "_a", "b.js"), { recursive: true });
    const r = await get("/_a/b.js");
    expect([r.status, r.headers.get("retry-after"), r.headers.get("cache-control")]).toEqual([503, "60", "no-store"]);
    expect(lines).toEqual([expect.objectContaining({ kind: "shared_assets_read", key: "b.js" })]);
    expect((await get("/_a/a.js")).status).toBe(200);
  });

  it("is off without a folder", async () => {
    expect(await sharedAssets({}, join(root, "nothing"))).toBeNull();
  });

  it("a folder that hangs keeps no reader longer than its time and gets no more reads than allowed; a waiting one gets its turn", async () => {
    const ends: (() => void)[] = [];
    const read = sharedReader({ dir: shared, readMs: 100, readsAtOnce: 2, fileMaxBytes: 1 }, () => new Promise((r) => ends.push(() => { r(Buffer.from("late")); })));
    const late = await Promise.allSettled([read("a"), read("b"), read("c")]);
    expect(late.map((l) => l.status === "rejected" && (l.reason as Error).message)).toEqual(Array(3).fill("the shared folder did not answer within 100 ms"));
    expect(ends).toHaveLength(2);
    const waiting = read("d");
    ends[0]!();
    await expect.poll(() => ends.length).toBe(3);
    ends[2]!();
    expect((await waiting)?.toString()).toBe("late");
  });
});
