/**
 * The boot warm-up of the sitemaps: a fresh process builds every de and en file that reads the API's lists
 * (`sitemap-files.ts`, and the parted kinds' indexes and every part, `sitemap-parts.ts`) before it says it is ready, so the first crawler that asks one after a roll finds its body
 * held (`sitemap-held.ts`) and its lists in the sitemaps' cache, instead of queueing behind a full limiter and
 * getting the 503 that a process holding nothing answers.
 *
 * The readiness probe's `/healthz` (and the middleware, from any first request) starts it; `/healthz` answers 503
 * until every file was tried (built, or refused by the API, which answers at once) or `SITEMAP_WARM_READY_MS` has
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

export type SitemapBuild = (kind: SitemapFileKind, lang: Lang, apiUrl: string) => Promise<Response>;
/** Builds a parted kind's index and every part in one language (`warmParted`): how many files it tried and built. */
export type PartedBuild = (kind: SitemapPartKind, lang: Lang, apiUrl: string) => Promise<{ readonly files: number; readonly held: number }>;
export type WarmDeps = { readonly build?: SitemapBuild; readonly buildParted?: PartedBuild; readonly now?: () => number; readonly readyMs?: number; readonly preload?: () => Promise<PreloadResult> };

type Warm = { readonly apiUrl: string; readonly startedAt: number; readonly readyMs: number; readonly now: () => number; done: boolean; timedOut: boolean };
let warm: Warm | null = null;

/**
 * Builds every language file once per process and API origin, one after the other (the first language's read fills
 * the cache the second one's answers from). Idempotent: a later call for the same origin does nothing.
 */
export function warmSitemaps(apiUrl: string, deps: WarmDeps = {}): void {
  if (warm?.apiUrl === apiUrl) return;
  const now = deps.now ?? Date.now;
  const build = deps.build ?? sitemapFile;
  const buildParted = deps.buildParted ?? warmParted;
  const w: Warm = { apiUrl, startedAt: now(), readyMs: deps.readyMs ?? SITEMAP_WARM_READY_MS, now, done: false, timedOut: false };
  warm = w;
  void outsideAgentClass(async () => {
    // the page modules first, in parallel with nothing: the sitemaps' builds below load their own modules anyway
    const pages = await (deps.preload ?? preloadPages)();
    for (const f of pages.failures) {
      logLine(50, { kind: "page_preload_failed", key: f.key }, f.reason instanceof Error ? f.reason.message : "a page module failed to load at boot");
    }
    logLine(pages.failed === 0 ? 30 : 40, { kind: "page_preload", key: "pages", ms: now() - w.startedAt, count: pages.loaded }, pages.failed === 0 ? "the page modules were loaded before ready" : `${String(pages.failed)} page module(s) failed to load at boot`);
    let held = 0;
    let files = 0;
    for (const kind of SITEMAP_FILE_KINDS) {
      for (const lang of SITEMAP_LANGS) {
        files += 1;
        try {
          if ((await build(kind, lang, apiUrl)).status === 200) held += 1;
        } catch (err) {
          logLine(50, { kind: "sitemap_warm_failed", key: `sitemap-${kind}-${lang}` }, err instanceof Error ? err.message : "a sitemap file failed to build at boot");
        }
      }
    }
    // the parted kinds (charging, fuel, stops): each index, then every part its total gives
    for (const kind of SITEMAP_PART_KINDS) {
      for (const lang of SITEMAP_LANGS) {
        try {
          const r = await buildParted(kind, lang, apiUrl);
          files += r.files;
          held += r.held;
        } catch (err) {
          files += 1;
          logLine(50, { kind: "sitemap_warm_failed", key: `sitemap-${kind}-${lang}` }, err instanceof Error ? err.message : "a sitemap file failed to build at boot");
        }
      }
    }
    w.done = true;
    logLine(held === files ? 30 : 40, { kind: "sitemap_warm", key: "sitemaps", ms: now() - w.startedAt, count: held }, held === files ? "the sitemaps were built before ready" : "the sitemaps were built before ready, some from no list: those answer 503 until a list is read");
  });
}

/** Whether the process is ready: the warm-up has tried every file, or its time is up (logged once). False before it started. */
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
