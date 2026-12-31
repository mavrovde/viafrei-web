/**
 * The Lighthouse gate (#381 item 7): mobile profile, the MEDIAN of five runs,
 * on /de, /en, /de/connect, /de/developers, /de/business, /de/fuel and /de/examples of the BUILT shell
 * fed by the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP). Floors:
 * performance ≥ 95, accessibility = 100, SEO ≥ 95, best practices ≥ 95.
 *
 * No audit is skipped. The home's 20-minute reload (owner 2026-10-03, D3 amended) is a script since the perf round
 * of 2026-12-02 (`lib/auto-reload.ts`), so the `meta-refresh` audit is judged on the home like on every page; the gate
 * still reads each home first and refuses one whose reload is gone (its `<noscript>` refresh is exactly
 * HOME_REFRESH_CONTENT and the reload script is there).
 *
 * The pages are fetched through `e2e/gzip-front.ts`, the edge's compression rule read from `the edge configuration`
 * (2.5.2): the shell compresses nothing, and Lighthouse's simulated slow-4G paint times over its raw ~270 KB pages
 * described a transfer no visitor makes — /de, /de/connect and /de/examples scored perf 92 on HTML that leaves the
 * edge at 24–37 KB.
 *
 * Chrome is Playwright's own Chromium (no download, no second browser), driven
 * through chrome-launcher — a FRESH browser for every run (`measureOnce`), as Lighthouse's own CLI does: one browser
 * kept for all 35 runs collected the garbage of the run before during the next page's first paint, an unattributed
 * 50–300 ms main-thread task (V8 sweeping, no script) that the simulated 4× CPU turned into up to 693 ms of blocking
 * time — the medians fell from 100 to 83–93 on whichever pages the noise hit, a different set in every release run
 * since v0.2.0. A browser per run measured 35 of 35 runs at perf 100, blocking time 0.
 *
 * Exit 1 names each page and category under its floor; exit 2 is "could not check" — a run that produced no score, or
 * fewer runs than asked (§5b: a gate over zero runs is not a pass) — and no other page is under its floor.
 *
 *   npm run build -w @viafrei/web && npx tsx packages/web/scripts/lighthouse.ts
 */
import { fileURLToPath } from "node:url";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";
import { chromium } from "playwright";
import { startGzipFront } from "../e2e/gzip-front.js";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { startShell } from "../e2e/server.js";
import { PageFault, ending, worst, type Verdict } from "./verdict.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";
import { HOME_REFRESH_CONTENT, homeReload } from "../src/lib/auto-reload.js";

// #747 (2.1.24): the examples page joins the gate, the longest page of answer cards beside the connect page
export const PAGES = ["/de", "/en", "/de/connect", "/de/developers", "/de/business", "/de/fuel", "/de/examples"] as const;
export const RUNS = 5;
export const FLOORS = { performance: 95, accessibility: 100, seo: 95, "best-practices": 95 } as const;
type Category = keyof typeof FLOORS;
export type Scores = Readonly<Record<Category, number>>;

/**
 * The `Accept-Language` each page is loaded with: its own language. Lighthouse's Chrome sends `en-US`, and a German
 * page entered with it is sent once to its English twin (`src/i18n/lang-redirect.ts`, a 302) — so without this header
 * every /de/… entry measured the English page behind a redirect, the German page was never judged, and the redirect
 * pushed first paint past the work it should have counted (v0.2.1: "/de" 100 over the same HTML that scored 91 as /en).
 */
export function acceptLanguageOf(page: string): string {
  const lang = page.split("/")[1] ?? "";
  if (!(LIVE_LANGS as readonly string[]).includes(lang)) throw new Error(`${page}: no live language in its path`);
  return lang;
}

/** The config one Lighthouse run of `page` takes: the default config and the page's own `Accept-Language`; no audit skipped. */
export function lighthouseConfig(page: string): { extends: "lighthouse:default"; settings: { extraHeaders: Record<string, string> } } {
  return { extends: "lighthouse:default", settings: { extraHeaders: { "Accept-Language": acceptLanguageOf(page) } } };
}

/** What `measureOnce` needs of chrome-launcher and lighthouse: injected, so the tests hold the browser's life. */
export type Launch = () => Promise<{ readonly port: number; kill(): void }>;
type RunLighthouse<R> = (url: string, port: number, page: string) => Promise<R>;

/**
 * One Lighthouse run of `page` in a browser of its own: launched for this run and killed after it, also when the run
 * throws — never shared with another run, whose garbage would be collected inside this page's load.
 */
export async function measureOnce<R>(url: string, page: string, launch: Launch, run: RunLighthouse<R>): Promise<R> {
  const browser = await launch();
  try {
    return await run(url, browser.port, page);
  } finally {
    browser.kill();
  }
}

/** The flags every run's browser starts with. */
export const CHROME_FLAGS = ["--headless=new", "--no-sandbox"] as const;

/** A `Launch` of Playwright's Chromium at `chromePath` through `launchFn` (chrome-launcher's `launch`). */
export function chromeLaunch(launchFn: (o: { chromePath: string; chromeFlags: string[] }) => ReturnType<Launch>, chromePath: string): Launch {
  return () => launchFn({ chromePath, chromeFlags: [...CHROME_FLAGS] });
}

/** A `RunLighthouse` through `lh` (lighthouse's default export): JSON, errors only, the page's own config. */
export function runWith<R>(
  lh: (url: string, flags: { port: number; output: "json"; logLevel: "error" }, config: ReturnType<typeof lighthouseConfig>) => Promise<R>,
): RunLighthouse<R> {
  return (url, port, page) => lh(url, { port, output: "json", logLevel: "error" }, lighthouseConfig(page));
}

/** A run that ended anywhere but where it was asked judged another page, which is a fault of the site (a redirect): it throws, naming where it ended. */
export function assertJudgedPage(page: string, finalDisplayedUrl: string): void {
  if (new URL(finalDisplayedUrl).pathname !== page) throw new PageFault(`${page}: Lighthouse ended on ${finalDisplayedUrl}`);
}

/** A home that no longer reloads as the owner's D3 says is wrong, whatever its scores: it throws, naming what is gone. */
export function assertReloads(page: string, html: string): void {
  const reload = homeReload(html);
  if (reload.noscript !== HOME_REFRESH_CONTENT || !reload.script) throw new PageFault(`${page}: the reload is gone (noscript refresh ${reload.noscript ?? "absent"}, script ${String(reload.script)}); the home reloads by ${HOME_REFRESH_CONTENT}`);
}

/** Why a run is not complete (a category without a score), naming Lighthouse's runtime error with it; null when every category scored. */
export function incompleteReason(scores: Readonly<Record<Category, number>>, runtimeError?: { code?: string; message?: string }): string | null {
  const missing = (Object.keys(scores) as Category[]).filter((c) => Number.isNaN(scores[c]));
  if (missing.length === 0) return null;
  const err = runtimeError === undefined ? "" : `; runtime error ${runtimeError.code ?? "?"}: ${runtimeError.message ?? ""}`;
  return `no score for ${missing.join(", ")}${err}`;
}

/** What one attempt's result carries that the judge reads. */
type AttemptResult = { readonly lhr: { readonly categories?: Partial<Record<Category, { readonly score: number | null } | undefined>>; readonly runtimeError?: { code?: string; message?: string } } } | undefined;

/** One attempt's scores, or null when it is incomplete — then one line says which page, which attempt, and why. */
export function attemptScores(page: string, attempt: number, r: AttemptResult, log: (line: string) => void): Scores | null {
  if (r === undefined) {
    log(`  (${page}: attempt ${String(attempt)} incomplete — Lighthouse returned no result)`);
    return null;
  }
  const cats = r.lhr.categories;
  const s = Object.fromEntries((Object.keys(FLOORS) as Category[]).map((c) => [c, Math.round((cats?.[c]?.score ?? Number.NaN) * 100)])) as Record<Category, number>;
  const why = incompleteReason(s, r.lhr.runtimeError);
  if (why === null) return s;
  log(`  (${page}: attempt ${String(attempt)} incomplete — ${why})`);
  return null;
}

/** The scores of a complete run of the page it was asked for; where a run without a score ended is the tool's fault, and it is asked again. */
export function scoresOfPage(page: string, attempt: number, r: (NonNullable<AttemptResult> & { lhr: { finalDisplayedUrl: string } }) | undefined, log: (line: string) => void): Scores | null {
  const s = attemptScores(page, attempt, r, log);
  if (s !== null && r !== undefined) assertJudgedPage(page, r.lhr.finalDisplayedUrl);
  return s;
}

/** The audits a performance score is made of, and what is read beside them to find its cause. */
const TIMES = { FCP: "first-contentful-paint", LCP: "largest-contentful-paint", SI: "speed-index", TBT: "total-blocking-time" } as const;
/** One line per run that did not reach 100: its performance score and what it is made of, so that a red median can be explained from the job's log. */
export function metricsLine(page: string, attempt: number, performance: number, audits: Readonly<Record<string, { readonly numericValue?: number } | undefined>>): string | null {
  if (performance === 100) return null;
  const of = (id: string): number | undefined => audits[id]?.numericValue;
  const times = Object.entries(TIMES).map(([name, id]) => `${name} ${of(id)?.toFixed(0) ?? "?"} ms`);
  return `  (${page}: attempt ${String(attempt)} perf ${String(performance)} — ${times.join(", ")}, CLS ${of("cumulative-layout-shift")?.toFixed(3) ?? "?"}, main thread ${of("mainthread-work-breakdown")?.toFixed(0) ?? "?"} ms)`;
}

export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

/** Judge per-page runs: 1 when a median of the pages with all their runs is under its floor, else 2 when a page has fewer than RUNS. */
export function judge(runs: ReadonlyMap<string, readonly Scores[]>): { readonly code: 0 | 1 | 2; readonly lines: readonly string[] } {
  if (runs.size === 0) return { code: 2, lines: ["✗ lighthouse: could not check — no page was audited"] };
  const lines: string[] = [];
  let code: Verdict = 0;
  for (const [page, rs] of runs) {
    if (rs.length < RUNS) {
      code = worst(code, 2);
      lines.push(`✗ lighthouse: could not check — ${page} has ${rs.length} of ${RUNS} runs`);
      continue;
    }
    const med = Object.fromEntries((Object.keys(FLOORS) as Category[]).map((c) => [c, median(rs.map((r) => r[c]))])) as Record<Category, number>;
    const bad = (Object.keys(FLOORS) as Category[]).filter((c) => med[c] < FLOORS[c]);
    const verdict = bad.length ? "   ✗ " + bad.join(", ") : "";
    lines.push(`  ${page.padEnd(16)} perf ${med.performance}  a11y ${med.accessibility}  seo ${med.seo}  best ${med["best-practices"]}${verdict}`);
    if (bad.length) code = 1;
  }
  if (code === 1) lines.push("✗ lighthouse: a median is under its floor");
  if (code === 0) lines.push(`✓ lighthouse: ${runs.size} page(s) × ${RUNS} runs, every median at or above perf 95 · a11y 100 · seo 95 · best 95`);
  return { code, lines };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = 18_960;
  /** The shell's own port behind the gzip front (`port`), which is what Lighthouse loads. */
  const shellPort = 18_959;
  const api = await startApiStandIn();
  const shell = await startShell(shellPort, { VIAFREI_API_URL: api.url });
  const front = await startGzipFront(port, shellPort);
  const runs = new Map<string, Scores[]>();
  let met: unknown;
  try {
    for (const page of PAGES) {
      const rs: Scores[] = [];
      const home = LIVE_LANGS.some((l) => page === pathFor("start", l));
      if (home) assertReloads(page, await (await fetch(`http://127.0.0.1:${port}${page}`)).text());
      // A run Lighthouse returns without every category is retried, at most twice per page — and said. The usual cause is
      // the tool's own NO_NAVSTART (a trace without the navigation's start), a fault of Lighthouse and not of a page: read
      // 2026-12-22 over eight release runs it struck six, 1 to 5 attempts a run of at least 35, on changing pages.
      // Three on one page leave 4 of 5 runs and "could not check": run that one job again, never lower RUNS.
      let attempts = 0;
      while (rs.length < RUNS && attempts < RUNS + 2) {
        attempts++;
        const r = await measureOnce(`http://127.0.0.1:${port}${page}`, page, chromeLaunch(chromeLauncher.launch, chromium.executablePath()), runWith(lighthouse));
        const s = scoresOfPage(page, attempts, r, console.log);
        if (s !== null) rs.push(s);
        const why = s === null || r === undefined ? null : metricsLine(page, attempts, s.performance, r.lhr.audits);
        if (why !== null) console.log(why);
      }
      if (attempts > RUNS) console.log(`  (${page}: ${attempts} attempts for ${rs.length} complete runs)`);
      runs.set(page, rs);
    }
  } catch (e) {
    met = e;
  } finally {
    await new Promise<void>((done) => front.close(() => done()));
    shell.kill();
    await api.close();
  }
  // also what was audited before an error is judged
  process.exit(ending("lighthouse", met, judge(runs), console.log));
}
