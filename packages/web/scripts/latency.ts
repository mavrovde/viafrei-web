/**
 * The latency gate (#381 item 8), against the BUILT shell:
 *   1. 200 sequential requests to /de with a healthy API stand-in (e2e/api-stand-in.ts): p95 ≤ 300 ms;
 *   2. with every API answer delayed to 1.9 s (the #256 figure, just under the
 *      2 s read deadline): /de answers 200 within `FIRST_RENDER_MAX_MS` — each
 *      panel waits at most the 500 ms panel deadline (#564), a missed one is
 *      its kept copy or its error tile, never a wait for the source — and the
 *      place cards' background fill (POST `/fragment/place`, `how: "fill"`,
 *      the route a place page's loading placeholder asks) answers the cards
 *      (200, the place shape) within `FILL_MAX_MS`;
 *   3. with every API answer HANGING past the deadline: /de still answers 200
 *      within `FIRST_RENDER_MAX_MS`, and the same background fill is refused
 *      with a 503 (the filler asks again, `lib/fragment-retry.ts`) within
 *      `FILL_MAX_MS` — never a hang (#378 isolation);
 *   4. #1111 AC 7 (2.5.8): 200 POSTs to the header's /fragment/suggest against
 *      the API stand-in, p95 ≤ 300 ms; the same with the site search's answer
 *      hanging (one kind late), p95 still ≤ `SUGGEST_LATE_MAX_MS` and every
 *      answer a 200; and a cold /de/search?q= over an API whose answers
 *      hang says within the two-second ceiling that nobody can tell now what
 *      it finds: its own page, a 503 with Retry-After (`features/search/page.ts`).
 * Exit 1 names the case over its bound; exit 2 is "could not check" (no
 * answer at all, or fewer samples than asked); a case over its bound outranks it.
 *
 *   npm run build -w @viafrei/web && npx tsx packages/web/scripts/latency.ts
 */
import { fileURLToPath } from "node:url";
import { startShell } from "../e2e/server.js";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { worst, type Judged, type Verdict } from "./verdict.js";

export const N = 200;
const P95_MAX_MS = 300;
/**
 * The place cards' background fill over a slow or hanging API: the 2 s place-read deadline plus margin. Measured on
 * 2026-12-10 in the e2e image: 1 994 ms with every answer 1.9 s late (200, the cards), 2 048 ms hanging (503).
 */
const FILL_MAX_MS = 2500;
/** The place key the fill asks: a point on the cell grid in Köln, which the API stand-in answers. */
const FILL_AT = "pt:50.94,6.9575";
/** The first render with a slow or hanging API (#564): the 500 ms panel deadline plus margin for the render itself. */
const FIRST_RENDER_MAX_MS = 900;
/** #1111 AC 7: the header's suggestion with one half hanging — its 300 ms deadline plus margin for the answer itself. */
const SUGGEST_LATE_MAX_MS = 400;
/** #1111 AC 7: the two-second ceiling of a cold page (owner 2026-10-26), for the search page over a hanging API. */
const SEARCH_COLD_MAX_MS = 2000;

export function p95(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]!;
}

/** One round of requests: the milliseconds of each, and how many did not answer 200. */
export type Round = { readonly ms: readonly number[]; readonly bad: number };

/**
 * A round judged: fewer samples than `N` is "could not check", a p95 over its bound or an answer that is no 200 is
 * wrong, also over fewer samples; no sample at all has no p95.
 */
export function judgeRound(name: string, { ms, bad }: Round, boundMs: number): Judged {
  const short = ms.length !== N;
  const lines = short ? [`✗ latency: could not check — ${name}: ${String(ms.length)} of ${String(N)} samples`] : [];
  if (ms.length === 0) return { code: 2, lines };
  const q = p95(ms);
  const said = `p95 ${q.toFixed(0)} ms (bound ${String(boundMs)}), ${String(bad)} not a 200`;
  lines.push(`  ${name}: ${String(ms.length)} requests, ${said}`);
  const wrong = q > boundMs || bad > 0;
  if (wrong) lines.push(`✗ ${name}: ${said}`);
  return { code: worst(short ? 2 : 0, wrong ? 1 : 0), lines };
}

async function timed(url: string, init?: RequestInit): Promise<{ ms: number; status: number; retryAfter: number; body: string }> {
  const t0 = performance.now();
  const r = await fetch(url, init);
  const body = await r.text();
  return { ms: performance.now() - t0, status: r.status, retryAfter: Number(r.headers.get("retry-after")), body };
}

/** What a browser puts on a page's own same-origin fetch: the route reads an unsigned key for nobody else (`lib/fragment-ask.ts`, #299). */
const PAGE_SCRIPT = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" } as const;
/** The place cards' background fill (`lib/fill.ts` `placeFill`): POST `/fragment/place` as a page's script sends it. */
const fillPost = (): RequestInit => ({ method: "POST", headers: { ...PAGE_SCRIPT, "content-type": "application/json" }, body: JSON.stringify({ at: FILL_AT, lang: "de", how: "fill" }) });
/** The answers the filler takes as the cards (its `place` shape). */
const PLACE_SHAPE = /^<(?:section class="place" id="place-cards"|div class="place-fill[" ])/u;

/** The header's suggestion POST (#1153), `{ q, lang }` — what was typed travels in the body. */
const suggestPost = (q: string): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q, lang: "de" }) });
/** Twenty names, asked in turn: places, a motorway, a station, a junction, a typo. */
const SUGGEST_QS = ["Köln", "A7", "Köln Hbf", "Kassel", "Berlin", "Weinsberger Kreuz", "Kevlaer", "München", "A4", "Hamburg", "Dresden", "Leipzig-Süd", "Heiligenhaus", "Datenschutz", "B51", "Mainz", "Bonn", "Ulm", "Kiel", "Trier"];

async function suggestRound(port: number): Promise<Round> {
  const ms: number[] = [];
  let bad = 0;
  for (let i = 0; i < N; i++) {
    const r = await timed(`http://127.0.0.1:${port}/fragment/suggest`, suggestPost(SUGGEST_QS[i % SUGGEST_QS.length]!));
    if (r.status !== 200) bad++;
    ms.push(r.ms);
  }
  return { ms, bad };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const lines: string[] = [];
  let code: Verdict = 0;
  const fail = (m: string): void => { lines.push(`✗ ${m}`); code = 1; };
  const take = (j: Judged): void => { lines.push(...j.lines); code = worst(code, j.code); };
  try {
    // 1. healthy
    const healthy = await startApiStandIn();
    const s1 = await startShell(18981, { VIAFREI_API_URL: healthy.url });
    const ms: number[] = [];
    for (let i = 0; i < N; i++) {
      const r = await timed("http://127.0.0.1:18981/de");
      if (r.status !== 200) throw new Error(`request ${i + 1} answered ${r.status}`);
      ms.push(r.ms);
    }
    s1.kill(); await healthy.close();
    take(judgeRound("healthy", { ms, bad: 0 }, P95_MAX_MS));

    // 2. every API answer 1.9 s slow
    const slow = await startApiStandIn({ delayMs: 1900 });
    const s2 = await startShell(18982, { VIAFREI_API_URL: slow.url });
    const r2 = await timed("http://127.0.0.1:18982/de");
    const f2 = await timed("http://127.0.0.1:18982/fragment/place", fillPost());
    s2.kill(); await slow.close();
    lines.push(`  API at 1.9 s: first render HTTP ${r2.status} in ${r2.ms.toFixed(0)} ms (bound ${FIRST_RENDER_MAX_MS}); place fill HTTP ${f2.status} in ${f2.ms.toFixed(0)} ms (bound ${FILL_MAX_MS})`);
    if (r2.status !== 200 || r2.ms > FIRST_RENDER_MAX_MS) fail(`with a 1.9 s API the first render took ${r2.ms.toFixed(0)} ms / HTTP ${r2.status}`);
    if (f2.status !== 200 || f2.ms > FILL_MAX_MS || !PLACE_SHAPE.test(f2.body)) fail(`with a 1.9 s API the place fill took ${f2.ms.toFixed(0)} ms / HTTP ${f2.status}`);

    // 3. every API answer hanging past the deadline
    const hang = await startApiStandIn({ hang: true });
    const s3 = await startShell(18983, { VIAFREI_API_URL: hang.url });
    const r3 = await timed("http://127.0.0.1:18983/de");
    const f3 = await timed("http://127.0.0.1:18983/fragment/place", fillPost());
    s3.kill(); await hang.close();
    lines.push(`  API hanging: first render HTTP ${r3.status} in ${r3.ms.toFixed(0)} ms (bound ${FIRST_RENDER_MAX_MS}); place fill HTTP ${f3.status} in ${f3.ms.toFixed(0)} ms (bound ${FILL_MAX_MS})`);
    if (r3.status !== 200 || r3.ms > FIRST_RENDER_MAX_MS) fail(`with a hanging API the first render took ${r3.ms.toFixed(0)} ms / HTTP ${r3.status}`);
    // The fill is refused, never a hang: the filler asks again, and its placeholder says its error at the two-second mark.
    if (f3.status !== 503 || f3.ms > FILL_MAX_MS) fail(`with a hanging API the place fill answered HTTP ${f3.status} in ${f3.ms.toFixed(0)} ms`);

    // 4. #1111 AC 7: the header's suggestions, healthy and with the site search hanging; the search page, cold
    const h4 = await startApiStandIn();
    const s4 = await startShell(18984, { VIAFREI_API_URL: h4.url });
    const fast = await suggestRound(18984);
    s4.kill(); await h4.close();
    take(judgeRound("suggest", fast, P95_MAX_MS));
    const late = await startApiStandIn({ hang: true });
    const s5 = await startShell(18985, { VIAFREI_API_URL: late.url });
    const slowSuggest = await suggestRound(18985);
    const cold = await timed("http://127.0.0.1:18985/de/search?q=Kevlaer");
    s5.kill(); await late.close();
    take(judgeRound("suggest, site search hanging", slowSuggest, SUGGEST_LATE_MAX_MS));
    lines.push(`  search page, API hanging: HTTP ${cold.status} (Retry-After ${cold.retryAfter}) in ${cold.ms.toFixed(0)} ms (bound ${SEARCH_COLD_MAX_MS})`);
    if (cold.status !== 503 || !(cold.retryAfter > 0) || !cold.body.includes("ss-none") || cold.ms > SEARCH_COLD_MAX_MS) fail(`the cold search page over a hanging API took ${cold.ms.toFixed(0)} ms / HTTP ${cold.status}`);
  } catch (e) {
    code = worst(code, 2);
    lines.push(`✗ latency: could not check — ${(e as Error).message}`);
  }
  for (const l of lines) console.log(l);
  if (code === 0) console.log("✓ latency: p95 and the slow-source bounds hold");
  process.exit(code);
}
