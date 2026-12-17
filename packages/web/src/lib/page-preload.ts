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

/** Loads every page module once; resolves to how many were loaded. A module that fails to load is the router's error to report, not this one's. */
export async function preloadPages(loaders: Readonly<Record<string, () => Promise<unknown>>> = PAGES): Promise<{ readonly loaded: number; readonly failed: number }> {
  const settled = await Promise.allSettled(Object.values(loaders).map((load) => load()));
  const failed = settled.filter((s) => s.status === "rejected").length;
  return { loaded: settled.length - failed, failed };
}
