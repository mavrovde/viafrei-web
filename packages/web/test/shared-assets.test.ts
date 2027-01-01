/** The folder all instances share their browser files in: what a start puts there and removes, and what an instance answers from it. */
import { execFileSync, spawn } from "node:child_process";
import { closeSync, constants, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import type * as FsPromises from "node:fs/promises";
import { readFile } from "node:fs/promises";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLogSink } from "../src/lib/log.js";
import { withAssetRule } from "../src/server/assets.js";
import { publishAssets, publishStep, releasesToKeep } from "../src/server/publish-assets.js";
import { sharedAssets, sharedReader, withSharedAssets } from "../src/server/shared-assets.js";

/** What happens in the folder each time a file has got its name there, and before each look at a file's age. */
const onPlaced = vi.hoisted(() => ({ then: (_: string): void => undefined }));
const onAge = vi.hoisted(() => ({ first: (_: string): void => undefined }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof FsPromises>();
  const link = async (from: string, to: string): Promise<void> => {
    await real.link(from, to);
    onPlaced.then(to);
  };
  const stat = (path: string): Promise<unknown> => {
    onAge.first(path);
    return real.stat(path);
  };
  return { ...real, link, stat };
});

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1);
const LIMITS = { keepDays: 14, keepReleases: 1, fileMaxBytes: 1000, publishMaxMs: 2000 };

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
  onPlaced.then = () => undefined;
  onAge.first = () => undefined;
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
/** The records of the releases, by their files. */
const records = (): { files: string[] }[] => readdirSync(join(shared, "releases")).flatMap((n) => { try { return [JSON.parse(readFileSync(join(shared, "releases", n), "utf8")) as { files: string[] }]; } catch { return []; } });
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

  it("places a file again that another start removed meanwhile", async () => {
    await start(release("a", ["old.js"]));
    onPlaced.then = (path) => { if (path.endsWith("z.js")) rmSync(join(shared, "_a", "old.js")); };
    expect(await start(release("c", ["old.js", "z.js"]))).toEqual({ placed: ["z.js", "old.js"], present: ["old.js"], removed: [], failed: [] });
    expect(held()).toEqual(["old.js", "z.js"]);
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

  it("a file another start puts in its place between the list and the look at its age is no fault, and the ones after it are cleared", async () => {
    const a = release("a", ["a.js"]);
    await start(a);
    const tmp = join(shared, "tmp");
    for (const name of ["1", "2"]) {
      writeFileSync(join(tmp, name), "");
      utimesSync(join(tmp, name), new Date(T0 - 3000), new Date(T0 - 3000));
    }
    onAge.first = (path) => { if (path === join(tmp, "1")) rmSync(path); };
    expect(await start(a)).toMatchObject({ present: ["a.js"], failed: [] });
    expect(readdirSync(tmp)).toEqual([]);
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
    const kept = (releases: Parameters<typeof releasesToKeep>[0], day: number): string[] => releasesToKeep(releases, { ...LIMITS, now: day * DAY }).flatMap((r) => r.files);
    const back = [{ files: ["a"], first: 0, last: 20 * DAY }, { files: ["b"], first: 10 * DAY, last: 10 * DAY }];
    expect(kept(back, 34)).toEqual(["a", "b"]);
    expect(kept(back, 35)).toEqual(["a"]);
    // two that take turns: the earlier one is replaced by the later one's last start
    const turns = [{ files: ["a"], first: 0, last: 2 * DAY }, { files: ["b"], first: DAY, last: 3 * DAY }];
    expect(kept(turns, 17)).toEqual(["a", "b"]);
    expect(kept(turns, 18)).toEqual(["b"]);
  });

  it("never a file of the releases started last: a rollout that was taken back does not cost the serving one its files", async () => {
    // a serves on, not started again; b was taken back on day 1; c comes long after
    const [a, b, c] = [release("a", ["a.js"]), release("b", ["b.js"]), release("c", ["c.js"])];
    const from = (dir: string, day: number, keepReleases: number): ReturnType<typeof publishAssets> => publishAssets({ ownDir: dir, dir: shared, now: T0 + day * DAY, ...LIMITS, keepReleases });
    await from(a, 0, 3);
    await from(b, 1, 3);
    expect((await from(c, 60, 3)).removed).toEqual([]);
    expect(held()).toEqual(["a.js", "b.js", "c.js"]);
    expect((await from(c, 60, 2)).removed).toEqual(["a.js"]);
  });

  it("nothing, while a record cannot be read; this release's record and files are written all the same", async () => {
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
      expect(records(), text).toContainEqual({ files: ["b.js"], first: T0 + 100 * DAY, last: T0 + 100 * DAY });
      for (const name of readdirSync(join(shared, "releases"))) if (readFileSync(join(shared, "releases", name), "utf8").includes("b.js")) rmSync(join(shared, "releases", name));
    }
    rmSync(join(shared, "releases", "broken.json"));
    expect((await start(b, 100)).removed).toEqual(["nobodys.js"]);
  });

  it("a release whose own record cannot be read writes it anew, and the next start removes again", async () => {
    const a = release("a", ["a.js"]);
    await start(a);
    writeFileSync(join(shared, "_a", "nobodys.js"), "");
    writeFileSync(join(shared, "releases", readdirSync(join(shared, "releases"))[0]!), "{");
    expect(failures(await start(a, 1))).toHaveLength(1);
    expect(records()).toEqual([{ files: ["a.js"], first: T0 + DAY, last: T0 + DAY }]);
    expect((await start(a, 2)).removed).toEqual(["nobodys.js"]);
  });
});

describe("the step before the site's start", () => {
  const env = (more: Record<string, string> = {}): Record<string, string> => ({ WEB_SHARED_ASSETS_DIR: shared, ...more });
  const kinds = (): string[] => lines.map((l) => `${l.kind} ${String(l.count ?? l.key ?? "")}`.trim());
  /** The work itself, as the step's second process does it. */
  const work = (ownDir: string): Promise<void> => publishStep(env(), ownDir, ["node", "step.mjs", "publish-assets", "work"]);

  it("says what it did", async () => {
    await work(release("a", ["a.js", "b.js"]));
    expect(kinds()).toEqual(["shared_assets_placed 2", "shared_assets_present 0", "shared_assets_removed 0"]);
  });
  it("does nothing without a folder, and says so", async () => {
    await publishStep({}, join(root, "nothing"));
    expect(kinds()).toEqual(["shared_assets_off"]);
  });
  it("ends well when the folder cannot be made or written, and says every part", async () => {
    writeFileSync(shared, "a file in its place");
    await work(release("a", ["a.js"]));
    expect(kinds().slice(0, -3)).toEqual(["_a", "releases", "tmp", "tmp", "releases", "record", "a.js", "_a"].map((k) => `shared_assets_publish ${k}`));
  });
  it("ends well when nothing can be written, and leaves what is there", async () => {
    const a = release("a", ["a.js"]);
    await start(a);
    const b = release("b", ["b.js"]);
    rmSync(join(shared, "tmp"), { recursive: true });
    writeFileSync(join(shared, "tmp"), "a file in its place");
    await work(b);
    expect(kinds()).toContain("shared_assets_publish b.js");
    expect(held()).toEqual(["a.js"]);
  });
  it("ends well when its own files cannot be listed, and when its second process fails or cannot start", async () => {
    await work(join(root, "nothing"));
    await publishStep(env(), root, ["node", "-e", "process.exit(3)"]);
    const node = process.execPath;
    try {
      process.execPath = join(root, "no-node");
      await publishStep(env(), root, ["node", "step.mjs"]);
    } finally {
      process.execPath = node;
    }
    expect(kinds()).toEqual(Array(3).fill("shared_assets_publish"));
    expect(lines.slice(1).map((l) => l.err?.message)).toEqual(["the work ended with 3", expect.stringContaining("ENOENT")]);
  });
  it("fails for a setting it cannot take", async () => {
    for (const bad of ["relative", "/", "/a/", "/a/../b", "/a//b", "/a b"]) await expect(publishStep({ WEB_SHARED_ASSETS_DIR: bad }, root), bad).rejects.toThrow(/^WEB_SHARED_ASSETS_DIR must be/);
    await expect(publishStep(env({ WEB_SHARED_ASSETS_KEEP_DAYS: "0" }), root)).rejects.toThrow(/^WEB_SHARED_ASSETS_KEEP_DAYS must be/);
    expect(existsSync(shared)).toBe(false);
  });

  /** The step as a process of its own: its exit code, what it logged, and how long it ran. */
  async function asProcess(ownDir: string): Promise<{ code: number | null; log: string; ms: number }> {
    const from = performance.now();
    const step = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("fixtures/publish-step.ts", import.meta.url)), "publish-assets"], { env: { PATH: process.env["PATH"], OWN_DIR: ownDir, ...env({ WEB_SHARED_ASSETS_PUBLISH_MAX_MS: "2000" }) }, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    for (const out of [step.stdout, step.stderr]) out.on("data", (d: Buffer) => { log += d.toString(); });
    const code = await new Promise<number | null>((r) => step.once("exit", r));
    return { code, log, ms: performance.now() - from };
  }
  it("as a process: the second one publishes, both end", async () => {
    const { code, log } = await asProcess(release("a", ["a.js"]));
    expect([code, held()]).toEqual([0, ["a.js"]]);
    expect(log).toContain("shared_assets_placed");
  });
  it("as a process before a folder in which a read hangs in the kernel: ends well, at its limit", async () => {
    mkdirSync(join(shared, "_a"), { recursive: true });
    // nobody ever writes to the pipe: opening it for reading does not return
    execFileSync("mkfifo", [join(shared, "_a", "a.js")]);
    const { code, log, ms } = await asProcess(release("a", ["a.js"]));
    expect(code).toBe(0);
    expect(log).toContain("not done within 2000 ms");
    expect(ms).toBeGreaterThan(2000);
    expect(ms).toBeLessThan(4500);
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
      const name = (req.url ?? "").split("?")[0]!.replace("/_a/", "");
      if (readdirSync(ownDir).includes(name)) res.end(`own ${readFileSync(join(ownDir, name), "utf8")}`);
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
    for (const path of ["/_a/a.js", "/de", "/_a/", "/_a/.tmp", "/_a/x/y.js", "/_a/..%2freleases", "/releases/x.json", `/_a/${"x".repeat(256)}`]) await get(path);
    await get("/_a/b.js", { method: "POST" });
    expect(asked).toEqual([]);
    expect(await seen(await get("/_a/b.js"))).toEqual([404, "the site's page", "no-store"]);
    expect(asked).toEqual(["b.js"]);
  });

  it("a name longer than a file may have is any unknown name: a 404, and nothing in the log", async () => {
    await start(release("b", ["b.js"]));
    const get = await instance(release("a", ["a.js"]));
    for (const length of [255, 256, 4000]) expect((await get(`/_a/${"x".repeat(length)}`)).status, String(length)).toBe(404);
    expect(lines).toEqual([]);
  });

  it("reads that hang in the kernel: two at most, then the folder is not asked, its own files are served, and it is asked again once they ended", async () => {
    await start(release("b", ["b.js", "real.js"]));
    const pipes = ["p1.js", "p2.js", "p3.js", "p4.js", "p5.js"];
    for (const name of pipes) execFileSync("mkfifo", [join(shared, "_a", name)]);
    const get = await instance(release("a", ["a.js"]));
    try {
      expect(await Promise.all(pipes.map(async (name) => (await get(`/_a/${name}`)).status))).toEqual(Array(5).fill(503));
      const refusals = lines.map((l) => l.err?.message);
      lines = [];
      expect((await get("/_a/real.js")).status).toBe(503);
      expect([lines[0]?.err?.message, refusals.length]).toEqual(["the shared folder is not asked: 2 of its reads did not end", 5]);
      // two of node's threads are left: this process still reads files
      expect(await Promise.all(Array.from({ length: 20 }, () => readFile(join(root, "a", "a.js"), "utf8")))).toEqual(Array(20).fill("a.js"));
      expect((await get("/_a/a.js")).status).toBe(200);
    } finally {
      // a writer comes and goes: the reads under way end
      for (const name of pipes) closeSync(openSync(join(shared, "_a", name), constants.O_RDWR | constants.O_NONBLOCK));
    }
    await expect.poll(async () => (await get("/_a/real.js")).status, { timeout: 3000 }).toBe(200);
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

  it("a folder that hangs keeps no reader longer than its time and gets no more reads than allowed; it is asked again once every late read ended, also in an error", async () => {
    const ends: { ok: () => void; fail: () => void }[] = [];
    const read = sharedReader({ dir: shared, readMs: 100, readsAtOnce: 2, fileMaxBytes: 1 }, () => new Promise((r, no) => ends.push({ ok: () => { r(Buffer.from("late")); }, fail: () => { no(new Error("gone")); } })));
    const said = async (names: string[]): Promise<unknown[]> => (await Promise.allSettled(names.map(read))).map((l) => l.status === "rejected" && (l.reason as Error).message);
    expect(await said(["a", "b", "c"])).toEqual(Array(3).fill("the shared folder did not answer within 100 ms"));
    expect(await said(["d"])).toEqual(["the shared folder is not asked: 2 of its reads did not end"]);
    ends[0]!.ok();
    await expect.poll(() => said(["d"])).toEqual(["the shared folder is not asked: 1 of its reads did not end"]);
    expect(ends).toHaveLength(2);
    ends[1]!.fail();
    await new Promise((r) => setImmediate(r));
    const again = read("d");
    await expect.poll(() => ends.length).toBe(3);
    ends[2]!.ok();
    expect((await again)?.toString()).toBe("late");
  });

  it("one that waits gets its turn as soon as a read ends", async () => {
    const ends: (() => void)[] = [];
    const read = sharedReader({ dir: shared, readMs: 1000, readsAtOnce: 1, fileMaxBytes: 1 }, () => new Promise((r) => ends.push(() => { r(null); })));
    const both = Promise.all([read("a"), read("b")]);
    await expect.poll(() => ends.length).toBe(1);
    ends[0]!();
    await expect.poll(() => ends.length).toBe(2);
    ends[1]!();
    expect(await both).toEqual([null, null]);
  });
});
