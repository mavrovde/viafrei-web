/**
 * The boot warm-up of the sitemaps: a fresh process builds every de and en file that reads the API's lists
 * (`sitemap-files.ts`, and the parted kinds' indexes and every part, `sitemap-parts.ts`) before it says it is ready, so the first crawler that asks one after a roll finds its body
 * held (`sitemap-held.ts`) and its lists in the sitemaps' cache, instead of queueing behind a full limiter and
 * getting the 503 that a process holding nothing answers.
 *
 * The readiness probe's `/healthz` (and the middleware, from any first request) starts it; `/healthz` answers 503
 * until every file is built, a file without a list being tried again after a pause, or `SITEMAP_WARM_READY_MS` has
 * passed: then the process is ready anyway and the line `sitemap_warm_timeout` says so. Nothing visitor-facing waits
 * on it: a process not ready gets no traffic, and the old replica serves until it is. The readiness probe only
 * takes a pod out of service; nothing restarts a warming one.
 *
 * Its reads run outside any request's scope (`outsideAgentClass`): they are the process's, not a visitor's.
 */
import { preloadPages, type PreloadResult } from "./page-preload.js";
import type { Lang } from "../site/pages.js";
import { outsideAgentClass } from "./agent-class.js";
import { logLine } from "./log.js";
import { SETTINGS } from "./settings.js";
import { SITEMAP_FILE_KINDS, sitemapFile, type SitemapFileKind } from "./sitemap-files.js";
import { SITEMAP_LANGS, SITEMAP_PART_KINDS, type SitemapPartKind } from "../site/sitemaps.js";
import { warmParted } from "./sitemap-parts.js";

/** The longest `/healthz` waits for the warm-up before the process is ready anyway. */
export const SITEMAP_WARM_READY_MS = SETTINGS.sitemapWarmReadyMs;
/** The pause before the files without a list are tried again (`WEB_SITEMAP_WARM_RETRY_MS`). */
const SITEMAP_WARM_RETRY_MS = SETTINGS.sitemapWarmRetryMs;

export type SitemapBuild = (kind: SitemapFileKind, lang: Lang, apiUrl: string) => Promise<Response>;
/** Builds a parted kind's index and every part in one language (`warmParted`): how many files it tried and built. */
type PartedBuild = (kind: SitemapPartKind, lang: Lang, apiUrl: string) => Promise<{ readonly files: number; readonly held: number }>;
type WarmDeps = { readonly build?: SitemapBuild; readonly buildParted?: PartedBuild; readonly now?: () => number; readonly readyMs?: number; readonly retryMs?: number; readonly sleep?: (ms: number) => Promise<void>; readonly preload?: () => Promise<PreloadResult> };

type Warm = { readonly apiUrl: string; readonly startedAt: number; readonly readyMs: number; readonly now: () => number; done: boolean; timedOut: boolean };
let warm: Warm | null = null;

/** What a try gave: the files it made and those of them it holds; `failed`: it threw, which no second try mends. */
type Tried = { readonly files: number; readonly held: number; readonly failed?: true };
type Task = { readonly key: string; readonly run: () => Promise<Tried> };

/** The files in the order they are built: each kind's in every language, then the parted kinds' (charging, fuel, stops): each index with every part its total gives. */
function tasksOf(apiUrl: string, deps: WarmDeps): readonly Task[] {
  const build = deps.build ?? sitemapFile;
  const buildParted = deps.buildParted ?? warmParted;
  const inEach = <K extends string>(kinds: readonly K[], run: (kind: K, lang: Lang) => Promise<Tried>): readonly Task[] =>
    kinds.flatMap((kind) => SITEMAP_LANGS.map((lang) => ({ key: `sitemap-${kind}-${lang}`, run: () => run(kind, lang) })));
  return [
    ...inEach(SITEMAP_FILE_KINDS, async (kind, lang) => ({ files: 1, held: (await build(kind, lang, apiUrl)).status === 200 ? 1 : 0 })),
    ...inEach(SITEMAP_PART_KINDS, (kind, lang) => buildParted(kind, lang, apiUrl)),
  ];
}

async function tried({ key, run }: Task): Promise<Tried> {
  try {
    return await run();
  } catch (err) {
    logLine(50, { kind: "sitemap_warm_failed", key }, err instanceof Error ? err.message : "a sitemap file failed to build at boot");
    return { files: 1, held: 0, failed: true };
  }
}

/**
 * Builds every language file once per process and API origin, one after the other (the first language's read fills
 * the cache the second one's answers from), and tries those again that had no list. Idempotent: a later call for the same origin does nothing.
 */
export function warmSitemaps(apiUrl: string, deps: WarmDeps = {}): void {
  if (warm?.apiUrl === apiUrl) return;
  const now = deps.now ?? Date.now;
  const retryMs = deps.retryMs ?? SITEMAP_WARM_RETRY_MS;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const w: Warm = { apiUrl, startedAt: now(), readyMs: deps.readyMs ?? SITEMAP_WARM_READY_MS, now, done: false, timedOut: false };
  warm = w;
  void outsideAgentClass(async () => {
    // the page modules first, in parallel with nothing: the sitemaps' builds below load their own modules anyway
    const pages = await (deps.preload ?? preloadPages)();
    for (const f of pages.failures) {
      logLine(50, { kind: "page_preload_failed", key: f.key }, f.reason instanceof Error ? f.reason.message : "a page module failed to load at boot");
    }
    logLine(pages.failed === 0 ? 30 : 40, { kind: "page_preload", key: "pages", ms: now() - w.startedAt, count: pages.loaded }, pages.failed === 0 ? "the page modules were loaded before ready" : `${String(pages.failed)} page module(s) failed to load at boot`);
    // a file with no list to be built from (an API that has just started says not-ready) is tried again after a pause,
    // while the process still has time before it is ready anyway
    const got = new Map<string, Tried>();
    for (let left = tasksOf(apiUrl, deps); left.length > 0; ) {
      const missing: Task[] = [];
      for (const task of left) {
        const r = await tried(task);
        got.set(task.key, r);
        if (r.held < r.files && r.failed !== true) missing.push(task);
      }
      if (now() - w.startedAt + retryMs >= w.readyMs) break;
      if (missing.length > 0) await sleep(retryMs);
      left = missing;
    }
    const sum = (k: "files" | "held"): number => [...got.values()].reduce((n, r) => n + r[k], 0);
    const [files, held] = [sum("files"), sum("held")];
    w.done = true;
    logLine(held === files ? 30 : 40, { kind: "sitemap_warm", key: "sitemaps", ms: now() - w.startedAt, count: held }, held === files ? "the sitemaps were built before ready" : "the sitemaps were built before ready, some from no list: those answer 503 until a list is read");
  });
}

/** Whether the process is ready: the warm-up is over, or its time is up (logged once). False before it started. */
export function warmReady(): boolean {
  const w = warm;
  if (w === null) return false;
  if (w.done) return true;
  const ms = w.now() - w.startedAt;
  if (ms < w.readyMs) return false;
  if (!w.timedOut) {
    w.timedOut = true;
    logLine(40, { kind: "sitemap_warm_timeout", ms }, "the sitemaps were not built in time: ready anyway, the files not yet built answer from the API when asked");
  }
  return true;
}

/** Forget the warm-up (tests: each starts from a fresh process). */
export function clearSitemapWarm(): void {
  warm = null;
}
