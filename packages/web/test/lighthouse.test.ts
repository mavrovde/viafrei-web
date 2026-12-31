/**
 * The Lighthouse gate's pure pieces (scripts/lighthouse.ts): each page is measured in its own language, a run that
 * ended on another page is refused, and the medians of RUNS runs are judged against the floors.
 */
import { PageFault, verdictOf, worst } from "../scripts/verdict.js";
import { describe, expect, it } from "vitest";
import { HOME_REFRESH_URL, LIVE_LANGS } from "../src/site/pages.js";
import { autoReloadScript, HOME_REFRESH_CONTENT, HOME_REFRESH_S, homeReload } from "../src/lib/auto-reload.js";
import { FLOORS, PAGES, RUNS, acceptLanguageOf, assertJudgedPage, assertReloads, attemptScores, metricsLine, scoresOfPage, incompleteReason, judge, CHROME_FLAGS, chromeLaunch, lighthouseConfig, measureOnce, median, runWith, type Launch, type Scores } from "../scripts/lighthouse.js";

const ok: Scores = { performance: 98, accessibility: 100, seo: 100, "best-practices": 100 };
const runsOf = (s: Scores): Scores[] => Array.from({ length: RUNS }, () => s);

describe("the Lighthouse gate's language", () => {
  it("is the page's own, for every page the gate measures", () => {
    for (const p of PAGES) expect(acceptLanguageOf(p), p).toBe(p.split("/")[1]);
    expect(acceptLanguageOf("/en")).toBe("en");
    expect(acceptLanguageOf("/de/connect")).toBe("de");
  });
  it("is every live language", () => {
    for (const l of LIVE_LANGS) expect(acceptLanguageOf(`/${l}/fuel`)).toBe(l);
  });
  it("throws on a path with no live language", () => {
    for (const p of ["/", "", "/xx", "/fuel/de", "/DE"]) expect(() => acceptLanguageOf(p), p).toThrow(/no live language in its path/u);
  });
});

describe("the home's reload, read before its runs", () => {
  const noscript = `<noscript><meta http-equiv="refresh" content="${HOME_REFRESH_CONTENT}"></noscript>`;
  const script = `<script>${autoReloadScript(HOME_REFRESH_S, HOME_REFRESH_URL)}</script>`;
  it("passes with both, and is a fault of the page with either gone or changed", () => {
    expect(() => assertReloads("/de", noscript + script)).not.toThrow();
    for (const [html, said] of [
      [noscript, `/de: the reload is gone (noscript refresh ${HOME_REFRESH_CONTENT}, script false); the home reloads by ${HOME_REFRESH_CONTENT}`],
      [script, `/de: the reload is gone (noscript refresh absent, script true); the home reloads by ${HOME_REFRESH_CONTENT}`],
      [noscript.replace(HOME_REFRESH_CONTENT, "5") + script, `/de: the reload is gone (noscript refresh 5, script true); the home reloads by ${HOME_REFRESH_CONTENT}`],
    ] as const) expect(() => assertReloads("/de", html)).toThrow(new PageFault(said));
  });
});

describe("the config of one run", () => {
  it("sends the page's language and skips no audit, the home's meta-refresh included", () => {
    for (const p of ["/de", "/en"]) {
      const c = lighthouseConfig(p);
      expect(c).toEqual({ extends: "lighthouse:default", settings: { extraHeaders: { "Accept-Language": p.slice(1) } } });
      expect("skipAudits" in c.settings).toBe(false);
    }
    expect(lighthouseConfig("/en/connect")).toEqual({ extends: "lighthouse:default", settings: { extraHeaders: { "Accept-Language": "en" } } });
  });
  it("throws for a page with no live language", () => {
    expect(() => lighthouseConfig("/xx")).toThrow(/no live language/u);
  });
});

describe("the home's reload, read before the runs", () => {
  const script = `<script nonce="n">${autoReloadScript(HOME_REFRESH_S, HOME_REFRESH_URL)}</script>`;
  it("reads the noscript refresh and the reload script", () => {
    expect(homeReload(`<head><noscript><meta http-equiv="refresh" content="${HOME_REFRESH_CONTENT}"></noscript></head>${script}`)).toEqual({ noscript: HOME_REFRESH_CONTENT, script: true });
  });
  it("a meta refresh outside <noscript> is no fallback, and a page without the script says so", () => {
    expect(homeReload(`<meta http-equiv="refresh" content="${HOME_REFRESH_CONTENT}">`)).toEqual({ noscript: null, script: false });
  });
});

describe("the page judged", () => {
  it("passes when the run ended on the page asked, whatever the host, query or hash", () => {
    expect(() => { assertJudgedPage("/de", "http://127.0.0.1:18960/de"); }).not.toThrow();
    expect(() => { assertJudgedPage("/de/fuel", "http://127.0.0.1:18960/de/fuel?x=1#top"); }).not.toThrow();
  });
  it("throws when the run was redirected to another page, naming where it ended", () => {
    expect(() => { assertJudgedPage("/de", "http://127.0.0.1:18960/en"); }).toThrow("/de: Lighthouse ended on http://127.0.0.1:18960/en");
    expect(() => { assertJudgedPage("/de/connect", "http://127.0.0.1:18960/de/connect/"); }).toThrow(/ended on/u);
    // a finding (exit 1), not "could not check": a redirect is the site's
    expect(() => { assertJudgedPage("/de", "http://127.0.0.1:18960/en"); }).toThrow(PageFault);
  });
});

describe("the median and the judgement", () => {
  it("measures RUNS = 5 runs and takes the middle one", () => {
    expect(RUNS).toBe(5);
    expect(median([5, 1, 4, 2, 3])).toBe(3);
    expect(median([91, 99, 99, 60, 99])).toBe(99);
  });
  it("passes when every median is at or above its floor", () => {
    const edge: Scores = { ...FLOORS };
    const v = judge(new Map([["/de", runsOf(ok)], ["/en", runsOf(edge)]]));
    expect(v.code).toBe(0);
    expect(v.lines.at(-1)).toMatch(/^✓ lighthouse: 2 page\(s\) × 5 runs/u);
  });
  it("is red on a median one under, and absorbs two slow runs of five", () => {
    expect(judge(new Map([["/de", runsOf({ ...ok, performance: 94 })]])).code).toBe(1);
    const slow = { ...ok, performance: 80 };
    expect(judge(new Map([["/de", [slow, ok, slow, ok, ok]]])).code).toBe(0);
    expect(judge(new Map([["/de", [slow, ok, slow, slow, ok]]])).code).toBe(1);
  });
  it("could not check: nothing measured, or fewer runs than RUNS", () => {
    expect(judge(new Map()).code).toBe(2);
    expect(judge(new Map([["/de", runsOf(ok).slice(1)]])).code).toBe(2);
    expect(judge(new Map([["/de", runsOf(ok).slice(1)], ["/en", runsOf(ok)]])).code).toBe(2);
  });
  it("a page under its floor is red, whichever page beside it has too few runs", () => {
    const short = runsOf(ok).slice(1);
    const low = runsOf({ ...ok, seo: 60 });
    for (const pages of [[["/de", short], ["/en", low]], [["/de", low], ["/en", short]]] as const) {
      const v = judge(new Map(pages));
      expect(v.code).toBe(1);
      expect(v.lines.join("\n")).toMatch(/has 4 of 5 runs/u);
    }
  });
  it("the verdict of several: wrong, then could not check, then right; an error says wrong when it is the page's", () => {
    expect([worst(), worst(0, 2), worst(2, 1, 0), worst(1, 2)]).toEqual([0, 2, 1, 1]);
    expect([verdictOf(new PageFault("x")), verdictOf(new Error("x"))]).toEqual([1, 2]);
  });
});

describe("each run's browser", () => {
  const fakeBrowsers = (): { launch: Launch; log: string[] } => {
    const log: string[] = [];
    let n = 0;
    const launch: Launch = () => {
      n += 1;
      const port = 9000 + n;
      log.push(`launch ${String(port)}`);
      return Promise.resolve({ port, kill: () => log.push(`kill ${String(port)}`) });
    };
    return { launch, log };
  };

  it("is launched for that run alone and killed after it: no run shares a browser with another", async () => {
    const { launch, log } = fakeBrowsers();
    const seen: number[] = [];
    for (const page of ["/de", "/de", "/en"]) {
      const r = await measureOnce(`http://127.0.0.1:1${page}`, page, launch, (url, port, p) => {
        seen.push(port);
        log.push(`run ${p} on ${String(port)}`);
        return Promise.resolve(url);
      });
      expect(r).toBe(`http://127.0.0.1:1${page}`);
    }
    expect(new Set(seen).size).toBe(3);
    expect(log).toEqual(["launch 9001", "run /de on 9001", "kill 9001", "launch 9002", "run /de on 9002", "kill 9002", "launch 9003", "run /en on 9003", "kill 9003"]);
  });

  it("is killed when the run throws, and the error is the run's", async () => {
    const { launch, log } = fakeBrowsers();
    await expect(measureOnce("http://127.0.0.1:1/de", "/de", launch, () => Promise.reject(new Error("ended on /en")))).rejects.toThrow("ended on /en");
    expect(log).toEqual(["launch 9001", "kill 9001"]);
  });
});

describe("the adapters the gate runs with", () => {
  it("launches the Chromium at the path given, headless and unsandboxed, a new launch per call", async () => {
    const asked: { chromePath: string; chromeFlags: string[] }[] = [];
    const launch = chromeLaunch((o) => {
      asked.push(o);
      return Promise.resolve({ port: 9100 + asked.length, kill: () => undefined });
    }, "/ms-playwright/chromium/chrome");
    expect((await launch()).port).toBe(9101);
    expect((await launch()).port).toBe(9102);
    expect(asked).toEqual([
      { chromePath: "/ms-playwright/chromium/chrome", chromeFlags: ["--headless=new", "--no-sandbox"] },
      { chromePath: "/ms-playwright/chromium/chrome", chromeFlags: ["--headless=new", "--no-sandbox"] },
    ]);
    expect(asked[0]?.chromeFlags).not.toBe(CHROME_FLAGS);
  });

  it("runs Lighthouse on the browser's port, JSON, errors only, with the page's own language", async () => {
    const calls: unknown[][] = [];
    const run = runWith((...a) => {
      calls.push(a);
      return Promise.resolve("lhr");
    });
    expect(await run("http://127.0.0.1:1/en", 9101, "/en")).toBe("lhr");
    expect(calls).toEqual([["http://127.0.0.1:1/en", { port: 9101, output: "json", logLevel: "error" }, lighthouseConfig("/en")]]);
    expect(lighthouseConfig("/en").settings.extraHeaders["Accept-Language"]).toBe("en");
  });
});

describe("an incomplete Lighthouse run says why it is retried", () => {
  const full = { performance: 99, accessibility: 100, seo: 100, "best-practices": 100 } as const;
  it("a run with every category scored and no runtime error is complete", () => {
    expect(incompleteReason(full)).toBeNull();
  });
  it("names each category without a score", () => {
    expect(incompleteReason({ ...full, performance: Number.NaN, seo: Number.NaN })).toBe("no score for performance, seo");
  });
  it("names Lighthouse's runtime error beside the missing categories; a scored run stays complete", () => {
    expect(incompleteReason({ ...full, performance: Number.NaN }, { code: "NO_FCP", message: "no paint" })).toBe("no score for performance; runtime error NO_FCP: no paint");
    expect(incompleteReason(full, { code: "PROTOCOL_TIMEOUT" })).toBeNull();
  });
});

describe("one Lighthouse attempt, as the gate's loop reads it", () => {
  const scored = { performance: { score: 0.99 }, accessibility: { score: 1 }, seo: { score: 1 }, "best-practices": { score: 1 } };
  const run = (r: Parameters<typeof attemptScores>[2]): { s: Scores | null; lines: string[] } => {
    const lines: string[] = [];
    return { s: attemptScores("/de", 3, r, (l) => lines.push(l)), lines };
  };
  it("a category without a score: one line naming the page, the attempt and the category, and no scores", () => {
    const r = run({ lhr: { categories: { ...scored, seo: { score: null } }, runtimeError: { code: "NO_FCP", message: "x" } } });
    expect(r.s).toBeNull();
    expect(r.lines).toEqual(["  (/de: attempt 3 incomplete — no score for seo; runtime error NO_FCP: x)"]);
  });
  it("no result at all says so", () => {
    const r = run(undefined);
    expect(r.s).toBeNull();
    expect(r.lines).toEqual(["  (/de: attempt 3 incomplete — Lighthouse returned no result)"]);
  });
  it("a complete run that ended on another page is a fault of the site; one without a score is only asked again", () => {
    const at = (finalDisplayedUrl: string, categories: typeof scored | Record<string, never>) => scoresOfPage("/de", 1, { lhr: { categories, finalDisplayedUrl } }, () => undefined);
    expect(at("http://127.0.0.1:18960/de", scored)).not.toBeNull();
    expect(() => at("http://127.0.0.1:18960/en", scored)).toThrow(PageFault);
    expect(at("http://127.0.0.1:18960/en", {})).toBeNull();
    expect(scoresOfPage("/de", 1, undefined, () => undefined)).toBeNull();
  });
  it("a fully scored run logs nothing and returns its scores", () => {
    const r = run({ lhr: { categories: scored } });
    expect(r.lines).toEqual([]);
    expect(r.s).toEqual({ performance: 99, accessibility: 100, seo: 100, "best-practices": 100 });
  });
  it("says what a run under 100 is made of, and nothing of a full one", () => {
    const audits = { "first-contentful-paint": { numericValue: 1200.4 }, "largest-contentful-paint": { numericValue: 2400 }, "speed-index": { numericValue: 1300 }, "total-blocking-time": { numericValue: 210 }, "cumulative-layout-shift": { numericValue: 0.0123 } };
    expect(metricsLine("/de", 2, 94, audits)).toBe("  (/de: attempt 2 perf 94 — FCP 1200 ms, LCP 2400 ms, SI 1300 ms, TBT 210 ms, CLS 0.012, main thread ? ms)");
    expect(metricsLine("/de", 2, 100, audits)).toBeNull();
  });
});
