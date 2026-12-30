/**
 * The boot warm-up of the sitemaps: a fresh process writes every file that reads the API's lists, once for all languages
 * (`sitemap-files.ts`) before it says it is ready, so the first crawler that asks one after a roll finds its body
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
import { DEFAULT_LANG } from "../site/pages.js";
import { outsideAgentClass } from "./agent-class.js";
import { logLine } from "./log.js";
import { SETTINGS } from "./settings.js";
import { SITEMAP_FILE_KINDS, sitemapFile, sitemapFileKey, type SitemapFileKind } from "./sitemap-files.js";

/** The longest `/healthz` waits for the warm-up before the process is ready anyway. */
export const SITEMAP_WARM_READY_MS = SETTINGS.sitemapWarmReadyMs;
/** The pause before the files without a list are tried again (`WEB_SITEMAP_WARM_RETRY_MS`). */
const SITEMAP_WARM_RETRY_MS = SETTINGS.sitemapWarmRetryMs;

export type SitemapBuild = (kind: SitemapFileKind, apiUrl: string) => Promise<Response>;
type WarmDeps = { readonly build?: SitemapBuild; readonly now?: () => number; readonly readyMs?: number; readonly retryMs?: number; readonly sleep?: (ms: number) => Promise<void>; readonly preload?: () => Promise<PreloadResult> };

type Warm = { readonly apiUrl: string; readonly startedAt: number; readonly readyMs: number; readonly now: () => number; done: boolean; timedOut: boolean };
let warm: Warm | null = null;

/** Whether the kind's file is built; null when its build threw, which no second try mends. */
async function built(kind: SitemapFileKind, apiUrl: string, build: SitemapBuild): Promise<boolean | null> {
  try {
    return (await build(kind, apiUrl)).status === 200;
  } catch (err) {
    logLine(50, { kind: "sitemap_warm_failed", key: sitemapFileKey(kind) }, err instanceof Error ? err.message : "a sitemap file failed to build at boot");
    return null;
  }
}

/**
 * Builds every list's file once per process and API origin, one after the other, and tries those again that had no list. Idempotent: a later call for the same origin does nothing.
 */
export function warmSitemaps(apiUrl: string, deps: WarmDeps = {}): void {
  if (warm?.apiUrl === apiUrl) return;
  const now = deps.now ?? Date.now;
  const build = deps.build ?? ((kind, url) => sitemapFile(kind, DEFAULT_LANG, url));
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
    let held = 0;
    for (let left: readonly SitemapFileKind[] = SITEMAP_FILE_KINDS; left.length > 0; ) {
      const missing: SitemapFileKind[] = [];
      for (const kind of left) {
        const ok = await built(kind, apiUrl, build);
        if (ok === true) held += 1;
        else if (ok === false) missing.push(kind);
      }
      if (now() - w.startedAt + retryMs >= w.readyMs) break;
      if (missing.length > 0) await sleep(retryMs);
      left = missing;
    }
    w.done = true;
    logLine(held === SITEMAP_FILE_KINDS.length ? 30 : 40, { kind: "sitemap_warm", key: "sitemaps", ms: now() - w.startedAt, count: held }, held === SITEMAP_FILE_KINDS.length ? "the sitemaps were built before ready" : "the sitemaps were built before ready, some from no list: those answer 503 until a list is read");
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
