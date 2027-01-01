/**
 * Puts this release's browser files into the folder all instances share, before an instance serves
 * (`node packages/web/dist/server/entry.mjs publish-assets`: a step of its own before the site's start, and the only
 * one that may write there; `shared-assets.ts` reads).
 *
 *   <folder>/_a/<name>             the files, the only part that is served
 *   <folder>/releases/<id>.json    which files a release names, and when it was started first and last
 *   <folder>/tmp/                  files being written
 *
 * A file gets its name in one step, whole, and only where the name is free (by a link: a rename would take the place of
 * what is there). So of two instances that start at once one finds the file of the other, and a name that has another
 * content keeps it: that is said, and the other files go on.
 *
 * A file is removed once no kept release names it: none of the last `keepDays` days and none of the `keepReleases` that
 * were started last. A release's days are counted from the first start of another release after its own last start,
 * never from its own: one that served for a month is not old on the day it is replaced. The number is for a rollout
 * that is taken back: the release that serves on is not started again, so by the days alone it would count as replaced.
 * While a record cannot be read, nothing is removed.
 *
 * Nothing here keeps the site from starting: whatever fails is said in the log, the site serves its own files, and the
 * step ends well, within `publishMaxMs`. Only a setting it cannot take ends it with an error, as it does the site.
 */
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { withDeadline } from "../lib/read-deadline.js";
import { logLine } from "../lib/log.js";
import type { Env } from "../lib/process-env.js";
import { readSettings, readSharedAssetsDir } from "../lib/settings.js";
import { FILES_DIR, isAssetName, readAsset, unlessGone } from "./shared-assets.js";

const RELEASES_DIR = "releases";
const TMP_DIR = "tmp";
const DAY_MS = 86_400_000;

/** One release in the folder: the files it names, its first and its last start (ms). */
export type Release = { readonly files: readonly string[]; readonly first: number; readonly last: number };

const isRelease = (x: unknown): x is Release => {
  const r = x as Partial<Release> | null;
  return Number.isFinite(r?.first) && Number.isFinite(r?.last) && Array.isArray(r?.files);
};

/** The `keepReleases` releases started last, and those of the last `keepDays` days; one after whose last start no other started is the current one. */
export function releasesToKeep(releases: readonly Release[], { now, keepDays, keepReleases }: Pick<PublishOptions, "now" | "keepDays" | "keepReleases">): Release[] {
  const starts = releases.flatMap((r) => [r.first, r.last]);
  const latest = new Set([...releases].sort((a, b) => b.last - a.last).slice(0, keepReleases));
  return releases.filter((r) => {
    const replacedAt = Math.min(...starts.filter((t) => t > r.last));
    return latest.has(r) || now - replacedAt <= keepDays * DAY_MS;
  });
}

type PublishOptions = {
  readonly ownDir: string;
  readonly dir: string;
  readonly now: number;
  readonly keepDays: number;
  readonly keepReleases: number;
  readonly fileMaxBytes: number;
  readonly publishMaxMs: number;
};
/** What was done; `failed` holds every part that was not, by the file or the folder it concerns. */
type Published = { readonly placed: string[]; readonly present: string[]; readonly removed: string[]; readonly failed: { readonly name: string; readonly err: unknown }[] };

/** Writes a file whole under a name nobody reads, then has `settle` put it in its place. */
async function written(dir: string, body: Buffer | string, settle: (tmp: string) => Promise<void>): Promise<void> {
  const tmp = join(dir, TMP_DIR, randomUUID());
  try {
    const file = await open(tmp, "wx", 0o644);
    try {
      await file.writeFile(body);
      await file.sync();
    } finally {
      await file.close();
    }
    await settle(tmp);
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Whether the name is taken by these very bytes; false when it is free, an error when it holds others. */
async function isThere(target: string, body: Buffer, maxBytes: number): Promise<boolean> {
  const held = await readAsset(target, maxBytes);
  if (held !== null && !held.equals(body)) throw new Error("the shared folder has another content under this name: it stays, and this release's own instances serve theirs");
  return held !== null;
}

/** Puts one file into the folder; true when it was written, false when it was there. */
async function place(o: PublishOptions, name: string): Promise<boolean> {
  if (!isAssetName(name)) throw new Error("not a name a browser file may have");
  const body = await readAsset(join(o.ownDir, name), o.fileMaxBytes);
  if (body === null) throw new Error("the file is gone from this release");
  const target = join(o.dir, FILES_DIR, name);
  if (await isThere(target, body, o.fileMaxBytes)) return false;
  let isPlaced = true;
  await written(o.dir, body, async (tmp) => {
    try {
      await link(tmp, target);
    } catch (e) {
      // another instance was faster: with the same file, or the name is taken
      if (!(await isThere(target, body, o.fileMaxBytes))) throw e;
      isPlaced = false;
    }
  });
  return isPlaced;
}

/** A release's record, null where there is none; an error when it cannot be read. */
async function readRelease(o: PublishOptions, record: string): Promise<Release | null> {
  const text = await readAsset(join(o.dir, RELEASES_DIR, record), o.fileMaxBytes);
  if (text === null) return null;
  const release: unknown = JSON.parse(text.toString("utf8"));
  if (!isRelease(release)) throw new Error(`${record} is not the record of a release`);
  return release;
}

/** The releases the folder knows, by the name of their record. */
async function readReleases(o: PublishOptions): Promise<Map<string, Release>> {
  const known = new Map<string, Release>();
  for (const record of await readdir(join(o.dir, RELEASES_DIR))) {
    const release = await readRelease(o, record);
    // null: another instance removed it meanwhile
    if (release !== null) known.set(record, release);
  }
  return known;
}

/** Removes what a writer that was stopped left behind: older than any writer may run. */
async function removeLeftovers(o: PublishOptions): Promise<void> {
  const dir = join(o.dir, TMP_DIR);
  for (const name of await readdir(dir)) {
    const path = join(dir, name);
    // null: its writer, another instance that starts now, has put it in its place meanwhile
    const left = await unlessGone(stat(path));
    if (left !== null && o.now - left.mtimeMs > o.publishMaxMs) await rm(path, { force: true });
  }
}

const recordOf = (files: readonly string[]): string => `${createHash("sha256").update(files.join("\n")).digest("hex")}.json`;
/** This release as started now, `before` being what its record said until now. */
const startedNow = (o: PublishOptions, files: readonly string[], before: Release | null | undefined): Release => ({ files, first: before?.first ?? o.now, last: o.now });

/**
 * Removes the records of the releases that are not kept, and the files no kept one names, this release (`files`) being
 * the newest. One record that cannot be read, and nothing is removed.
 */
async function removeOld(o: PublishOptions, files: readonly string[]): Promise<string[]> {
  const there = await readdir(join(o.dir, FILES_DIR));
  const releases = await readReleases(o);
  const own = recordOf(files);
  releases.set(own, startedNow(o, files, releases.get(own)));
  const kept = releasesToKeep([...releases.values()], o);
  const named = new Set(kept.flatMap((r) => r.files));
  const old = there.filter((name) => !named.has(name));
  for (const name of old) await rm(join(o.dir, FILES_DIR, name), { force: true });
  for (const [record, r] of releases) {
    if (!kept.includes(r)) await rm(join(o.dir, RELEASES_DIR, record), { force: true });
  }
  return old;
}

/** Writes this release's record; one that cannot be read is replaced. */
async function writeRecord(o: PublishOptions, files: readonly string[]): Promise<void> {
  const record = recordOf(files);
  const before = await readRelease(o, record).catch(() => null);
  await written(o.dir, JSON.stringify(startedNow(o, files, before)), (tmp) => rename(tmp, join(o.dir, RELEASES_DIR, record)));
}

/**
 * Publishes this release's files, each on its own: what fails is in `failed`, the rest is done.
 *
 * What is old goes first, so that a full folder has room again. The record is written before the files: an instance that
 * starts later keeps them. One that read the records just before may still remove a file of an old release which this
 * one found there and names too; so the files are looked for once more at the end, and one that is gone is placed again
 * (it is then in `present` and in `placed`). A removal later than that look is not noticed: the name is missing for the
 * other releases until the next start, while this release's instances serve their own.
 */
export async function publishAssets(o: PublishOptions): Promise<Published> {
  const done: Published = { placed: [], present: [], removed: [], failed: [] };
  const attempt = async (name: string, work: () => Promise<unknown>): Promise<void> => {
    try {
      await work();
    } catch (err) {
      done.failed.push({ name, err });
    }
  };
  const put = (name: string): Promise<void> => attempt(name, async () => ((await place(o, name)) ? done.placed : done.present).push(name));
  const files = (await readdir(o.ownDir)).sort();
  for (const part of [FILES_DIR, RELEASES_DIR, TMP_DIR]) await attempt(part, () => mkdir(join(o.dir, part), { recursive: true }));
  await attempt(TMP_DIR, () => removeLeftovers(o));
  await attempt(RELEASES_DIR, async () => done.removed.push(...(await removeOld(o, files))));
  await attempt("record", () => writeRecord(o, files));
  for (const name of files) await put(name);
  await attempt(FILES_DIR, async () => {
    const there = new Set(await readdir(join(o.dir, FILES_DIR)));
    for (const name of [...done.placed, ...done.present]) if (!there.has(name)) await put(name);
  });
  return done;
}

function say(done: Published): void {
  for (const { name, err } of done.failed) logLine(50, { kind: "shared_assets_publish", key: name, err }, "a part of this release was not put into the shared folder");
  for (const part of ["placed", "present", "removed"] as const) logLine(30, { kind: `shared_assets_${part}`, count: done[part].length }, "browser files in the shared folder");
}

/** The options of the work as the environment gives them, null without a shared folder; an error for a setting it cannot take. */
function optionsFrom(env: Env, ownDir: string): PublishOptions | null {
  const dir = readSharedAssetsDir(env);
  const s = readSettings(env);
  if (dir === null) return null;
  return { ownDir, dir, now: Date.now(), keepDays: s.sharedAssetsKeepDays, keepReleases: s.sharedAssetsKeepReleases, fileMaxBytes: s.sharedAssetsFileMaxBytes, publishMaxMs: s.sharedAssetsPublishMaxMs };
}

function sayNot(err: unknown): void {
  logLine(50, { kind: "shared_assets_publish", err }, "this release was not put into the shared folder: its own instances alone serve its files");
}

/** Runs `args` with this node for at most `maxMs`; what went wrong, else null. One that is late is killed and not waited for. */
async function runLimited(args: readonly string[], env: Env, maxMs: number): Promise<string | null> {
  const child = spawn(process.execPath, args, { env: { ...env }, stdio: "inherit" });
  const ended = new Promise<string | null>((r) => {
    child.once("error", (e) => { r(e.message); });
    child.once("exit", (code, signal) => { r(code === 0 ? null : `the work ended with ${String(signal ?? code)}`); });
  });
  const fault = await withDeadline(ended, maxMs, `not done within ${String(maxMs)} ms`);
  child.kill("SIGKILL");
  return fault;
}

/** The argument, after the step's own, of the process that does the work. */
const WORK = "work";

/**
 * The step as the image runs it (`argv`: this process's). It fails only for a setting it cannot take; anything else is
 * said, and the site starts.
 *
 * The work is done by a second process, the same command with one more argument, and this one only waits for it and
 * reads nothing in the folder: a read that hangs in the kernel holds a thread of the process that asked, and node does
 * not end before its threads do.
 */
export async function publishStep(env: Env, ownDir: string, argv: readonly string[] = process.argv): Promise<void> {
  const o = optionsFrom(env, ownDir);
  if (o === null) {
    logLine(30, { kind: "shared_assets_off" }, "no shared folder is set: nothing to publish");
    return;
  }
  if (argv.at(-1) === WORK) {
    await publishAssets(o).then(say, sayNot);
    return;
  }
  const fault = await runLimited([...process.execArgv, ...argv.slice(1), WORK], env, o.publishMaxMs);
  if (fault !== null) sayNot(new Error(fault));
}
