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
 * A file is removed once no release of the last `keepDays` days names it. A release's days are counted from the first
 * start of another release after its own last start, never from its own: one that served for a month is not old on the
 * day it is replaced. A record that cannot be read removes nothing.
 *
 * Nothing here keeps the site from starting: whatever fails is said in the log, the site serves its own files, and the
 * step ends well, within `publishMaxMs`. Only a setting it cannot take ends it with an error, as it does the site.
 */
import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { withDeadline } from "../lib/fill.js";
import { logLine } from "../lib/log.js";
import type { Env } from "../lib/process-env.js";
import { readSettings, readSharedAssetsDir } from "../lib/settings.js";
import { FILES_DIR, isAssetName, readAsset } from "./shared-assets.js";

const RELEASES_DIR = "releases";
const TMP_DIR = "tmp";
const DAY_MS = 86_400_000;

/** One release in the folder: the files it names, its first and its last start (ms). */
export type Release = { readonly files: readonly string[]; readonly first: number; readonly last: number };

const isRelease = (x: unknown): x is Release => {
  const r = x as Partial<Release> | null;
  return Number.isFinite(r?.first) && Number.isFinite(r?.last) && Array.isArray(r?.files);
};

/** The releases of the last `keepDays` days; one after whose last start no other started is the current one. */
export function releasesToKeep(releases: readonly Release[], now: number, keepDays: number): Release[] {
  const starts = releases.flatMap((r) => [r.first, r.last]);
  return releases.filter((r) => {
    const replacedAt = Math.min(...starts.filter((t) => t > r.last));
    return now - replacedAt <= keepDays * DAY_MS;
  });
}

type PublishOptions = {
  readonly ownDir: string;
  readonly dir: string;
  readonly now: number;
  readonly keepDays: number;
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

/** The releases the folder knows, by the name of their record. */
async function readReleases(o: PublishOptions): Promise<Map<string, Release>> {
  const dir = join(o.dir, RELEASES_DIR);
  const known = new Map<string, Release>();
  for (const name of await readdir(dir)) {
    const text = await readAsset(join(dir, name), o.fileMaxBytes);
    // null: another instance removed it meanwhile
    const release: unknown = JSON.parse(text?.toString("utf8") ?? '{"files":[],"first":0,"last":0}');
    if (!isRelease(release)) throw new Error(`${name} is not the record of a release`);
    known.set(name, release);
  }
  return known;
}

/** Removes what a writer that was stopped left behind: older than any writer may run. */
async function removeLeftovers(o: PublishOptions): Promise<void> {
  const dir = join(o.dir, TMP_DIR);
  for (const name of await readdir(dir)) {
    const path = join(dir, name);
    const { mtimeMs } = await stat(path);
    if (o.now - mtimeMs > o.publishMaxMs) await rm(path, { force: true });
  }
}

/** Removes the records of the releases that are not kept, and the files of `there` no kept one names. */
async function removeOld(o: PublishOptions, there: readonly string[], releases: ReadonlyMap<string, Release>): Promise<string[]> {
  const kept = releasesToKeep([...releases.values()], o.now, o.keepDays);
  const named = new Set(kept.flatMap((r) => r.files));
  const old = there.filter((name) => !named.has(name));
  for (const name of old) await rm(join(o.dir, FILES_DIR, name), { force: true });
  for (const [name, r] of releases) {
    if (!kept.includes(r)) await rm(join(o.dir, RELEASES_DIR, name), { force: true });
  }
  return old;
}

/**
 * Names this release and its files in the folder, and removes what is old: that first, so that a full folder has room
 * again. The files are listed before the records are read, and a release's record is written before its files: so a file
 * another instance puts there meanwhile is named by a record that was read, or was not listed.
 */
async function register(o: PublishOptions, files: readonly string[]): Promise<string[]> {
  const id = `${createHash("sha256").update(files.join("\n")).digest("hex")}.json`;
  const there = await readdir(join(o.dir, FILES_DIR));
  const releases = await readReleases(o);
  const own: Release = { files, first: releases.get(id)?.first ?? o.now, last: o.now };
  releases.set(id, own);
  const removed = await removeOld(o, there, releases);
  await written(o.dir, JSON.stringify(own), (tmp) => rename(tmp, join(o.dir, RELEASES_DIR, id)));
  return removed;
}

/** Publishes this release's files, each on its own: what fails is in `failed`, the rest is done. */
export async function publishAssets(o: PublishOptions): Promise<Published> {
  const done: Published = { placed: [], present: [], removed: [], failed: [] };
  const attempt = async (name: string, work: () => Promise<unknown>): Promise<void> => {
    try {
      await work();
    } catch (err) {
      done.failed.push({ name, err });
    }
  };
  const files = (await readdir(o.ownDir)).sort();
  for (const part of [FILES_DIR, RELEASES_DIR, TMP_DIR]) await attempt(part, () => mkdir(join(o.dir, part), { recursive: true }));
  await attempt(TMP_DIR, () => removeLeftovers(o));
  await attempt(RELEASES_DIR, async () => done.removed.push(...(await register(o, files))));
  for (const name of files) await attempt(name, async () => ((await place(o, name)) ? done.placed : done.present).push(name));
  return done;
}

function say(done: Published): void {
  for (const { name, err } of done.failed) logLine(50, { kind: "shared_assets_publish", key: name, err }, "a part of this release was not put into the shared folder");
  for (const part of ["placed", "present", "removed"] as const) logLine(30, { kind: `shared_assets_${part}`, count: done[part].length }, "browser files in the shared folder");
}

/** The step as the image runs it. It fails only for a setting it cannot take; anything else is said, and the site starts. */
export async function publishCommand(env: Env, ownDir: string, publish: typeof publishAssets = publishAssets): Promise<void> {
  const dir = readSharedAssetsDir(env);
  const { sharedAssetsKeepDays: keepDays, sharedAssetsFileMaxBytes: fileMaxBytes, sharedAssetsPublishMaxMs: publishMaxMs } = readSettings(env);
  if (dir === null) {
    logLine(30, { kind: "shared_assets_off" }, "no shared folder is set: nothing to publish");
    return;
  }
  try {
    const work = publish({ ownDir, dir, now: Date.now(), keepDays, fileMaxBytes, publishMaxMs });
    const done = await withDeadline(work, publishMaxMs, null);
    if (done === null) throw new Error(`not done within ${String(publishMaxMs)} ms`);
    say(done);
  } catch (err) {
    logLine(50, { kind: "shared_assets_publish", err }, "this release was not put into the shared folder: its own instances alone serve its files");
  }
}
