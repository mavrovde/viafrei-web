/**
 * The boot warm-up of the page modules: a fresh process loads every page's server module (the page, its layout, the
 * blocks, the copy of every language) before it says it is ready, so the first visitor after a roll does not pay for
 * loading and evaluating them. Without it the first page a process renders took about 300 ms more on CI than every
 * later one (the server chunks are several MB, read and evaluated on first use), and that cost grew with each release
 * until the latency gate's first-render bound broke (release run of 0.14.2: 901 ms against 900).
 *
 * The loaders are Vite's lazy imports of the same modules the router imports, so nothing is loaded twice and nothing
 * is rendered: a page module's top level only declares. It runs inside the sitemap warm-up (`sitemap-warm.ts`), and
 * `/healthz` answers 503 until it ended or that warm-up's bound passed.
 */
const PAGES: Readonly<Record<string, () => Promise<unknown>>> = import.meta.glob(["../pages/**/*.astro", "../pages/**/*.ts"]);

/** A page module that did not load at boot: its source path (`pageKey`) and why. */
export type PreloadFailure = { readonly key: string; readonly reason: unknown };
export type PreloadResult = { readonly loaded: number; readonly failed: number; readonly failures: readonly PreloadFailure[] };

/**
 * A module's glob path as a log key: `../pages/[lang]/place/[slug].astro` -> `pages/<lang>/place/<slug>.astro`, the
 * brackets of a route parameter written as the stored key shape allows (`lib/log-mask.ts` `KEY_SHAPE`).
 */
export function pageKey(globPath: string): string {
  return globPath.replace(/^(?:\.\.\/)+/u, "").replace(/\[([^\]]*)\]/gu, "<$1>");
}

/**
 * Loads every page module once and names each that failed: a page module that cannot load is a broken page, and the
 * warm-up says which at boot (`page_preload_failed`, level 50) instead of leaving it to the first visitor who asks.
 */
export async function preloadPages(loaders: Readonly<Record<string, () => Promise<unknown>>> = PAGES): Promise<PreloadResult> {
  const entries = Object.entries(loaders);
  const settled = await Promise.allSettled(entries.map(([, load]) => load()));
  const failures: PreloadFailure[] = [];
  settled.forEach((s, i) => {
    if (s.status === "rejected") failures.push({ key: pageKey(entries[i]![0]), reason: s.reason });
  });
  return { loaded: settled.length - failures.length, failed: failures.length, failures };
}
