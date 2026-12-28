/**
 * "If the server is busy, it is busy" (owner 2026-12-28): whether there is room for one more page now, told by the
 * measured state of this process and of viafrei-api alone. Nobody is counted: no address, no share, no class of client.
 *
 * How long a read asked now would wait is the sum of three measured waits:
 *  - the event loop's delay: how late this process runs what is due (`createLoopDelay`);
 *  - the site's own queue for an API permit (`ApiLimiter.load`);
 *  - the API's own queue, as it says itself (`GET /v1/pressure`, `pressure.ts`).
 *
 * A page waits that time more than once: its reads come after each other (the object, where it lies, its cards;
 * `WEB_BUSY_READS_IN_TURN`), and those of its later steps stand in no queue yet. While all of it fits a page's time
 * (`WEB_PAGE_BUDGET_MS`), every page is made. Once it does not, no page that reads the database is started: it would end
 * in errors and take the room of those that are being made. It tightens when that has lasted `WEB_BUSY_AFTER_MS`: a queue of
 * a moment is not a busy server (the first night of 0.34.0: 28 closings in 14 minutes, nearly all for a fraction of a second, refused 1 % of
 * the pages, while those started in the same seconds took 0.9 s in the median). For `WEB_BUSY_ALERT_MS` after the server was
 * busy it tightens at once: under a lasting overload the wait swings around the limit, and waiting each time anew would start pages
 * that nobody gets. It loosens only when the wait has stayed
 * under half of that time for `WEB_BUSY_CALM_MS`: long enough not to open and close with every read that ends, short
 * enough that the permits never stand idle under a lasting overload (`test/busy-throughput.test.ts` counts the pages). Slow is not busy: while nothing waits, a page is made however long
 * its reads take, and the copies held answer for those that fail.
 *
 * NOT refused, though they read the API: the fragments of a page that is open already (its around cards,
 * `/fragment/place-cards`, and the parts asked in view) and the lists under a search box. Their page was started and is
 * counted on; its script asks again three times in six seconds and then says for good that the part cannot be shown, so a
 * refusal here would leave broken a page the server had room for. Their queued reads count as the wait they are.
 */
import { isLang } from "../i18n/index.js";
import { CARD_RETRY_ROUTE } from "../lib/motorway-retry-href.js";
import { codeOf, untoldAnswer } from "../lib/page-answer.js";
import { SETTINGS } from "../lib/settings.js";
import { DEFAULT_LANG } from "../site/pages.js";

/** The pages that cost the database a read: a place, a station, a motorway, a road, a Land, a charging site, a fuel page. */
const DB_PAGE = /^\/[a-z]{2}\/(?:place|station|autobahn|road|state|charging|fuel)\/[^/]/;
/** The same pages by the router's resolved pattern: an address it normalises to one of them (a doubled slash, a %-encoded letter) is that page. */
const DB_ROUTE = /^\/\[lang\]\/(?:place|station|autobahn|road|state|charging|fuel)\/\[/;
/** The fragments that read a page's reads again (a motorway card asked again, `lib/motorway-retry.ts`); a fragment's route is its address. */
const DB_FRAGMENTS: ReadonlySet<string> = new Set([CARD_RETRY_ROUTE]);
/** The language of an address, however many slashes lead it. */
const LANG_SEGMENT = /^\/+([a-z]{2})(?:\/|$)/;

/** Whether a request makes a page of database reads. Everything else is served: static, held, a list, a part of a page that is open (the header), or judged where it reads (the search, `features/search/page.ts`). */
export function readsDatabase(method: string, path: string, route: string): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  return DB_PAGE.test(path) || DB_ROUTE.test(route) || DB_FRAGMENTS.has(path) || DB_FRAGMENTS.has(route);
}

/** A busy server's answer in the place of a page: the one a page nobody can tell now has, with the measured time; a fragment's has no body, as a script reads it. */
export function busyAnswer(request: Request, route: string, retryAfterS: number): Response {
  const { pathname } = new URL(request.url);
  if (DB_FRAGMENTS.has(pathname) || DB_FRAGMENTS.has(route)) return new Response(null, codeOf({ state: "untold", retryAfterS }));
  const lang = LANG_SEGMENT.exec(pathname)?.[1] ?? "";
  return untoldAnswer(isLang(lang) ? lang : DEFAULT_LANG, request, retryAfterS);
}

/** The waits measured now, and how long one read takes, ms. */
export type Load = { readonly loopMs: number; readonly queueMs: number; readonly apiMs: number; readonly readMs: number };
/** Why no page is started now: the wait a read would have, and when to come back. */
export type Busy = { readonly expectedWaitMs: number; readonly retryAfterS: number };

type Limits = { readonly pageMs: number; readonly readsInTurn: number; readonly afterMs: number; readonly alertMs: number; readonly calmMs: number; readonly retryAfterMinS: number; readonly retryAfterMaxS: number };
const BUSY_LIMITS: Limits = { pageMs: SETTINGS.pageBudgetMs, readsInTurn: SETTINGS.busyReadsInTurn, afterMs: SETTINGS.busyAfterMs, alertMs: SETTINGS.busyAlertMs, calmMs: SETTINGS.busyCalmMs, retryAfterMinS: SETTINGS.busyRetryAfterMinS, retryAfterMaxS: SETTINGS.busyRetryAfterMaxS };

/** Judges one measurement after the other: null while there is room for a page. */
export function createBusy(o: { readonly limits?: Limits; readonly now?: () => number } = {}): (load: Load) => Busy | null {
  const { pageMs, readsInTurn, afterMs, alertMs, calmMs, retryAfterMinS, retryAfterMaxS } = o.limits ?? BUSY_LIMITS;
  const now = o.now ?? (() => Date.now());
  let busy = false;
  // since when every measurement said that a page's time is not enough; null while the last one said it is, or is long ago
  let overSince: number | null = null;
  let measuredAt = 0;
  // until when a wait that is too long closes at once: the server was busy a short time ago
  let alertUntil = 0;
  // when the wait was last measured at half a page's time or more
  let tightAt = 0;
  return ({ loopMs, queueMs, apiMs, readMs }) => {
    const at = now();
    const expectedWaitMs = loopMs + queueMs + apiMs;
    if (at - measuredAt > alertMs) {
      busy = false;
      overSince = null;
    }
    measuredAt = at;
    // the reads count for half a page's time at the most, so there is no closing without a wait that keeps it closed; and
    // its time was measured with the API's wait in it: the longer of the two, never both
    if (readsInTurn * (loopMs + queueMs) + Math.max(readsInTurn * apiMs, Math.min(readsInTurn * readMs, pageMs / 2)) > pageMs) {
      overSince ??= at;
      if (at - overSince >= afterMs || at < alertUntil) busy = true;
    } else overSince = null;
    if (readsInTurn * expectedWaitMs >= pageMs / 2) tightAt = at;
    const calmInMs = tightAt + calmMs - at;
    if (calmInMs <= 0) busy = false;
    if (!busy) return null;
    alertUntil = at + alertMs;
    // the queue has to empty first, and then stay so: before that the answer would be the same
    const s = Math.ceil((expectedWaitMs + calmInMs) / 1000);
    return { expectedWaitMs: Math.round(expectedWaitMs), retryAfterS: Math.min(Math.max(s, retryAfterMinS), retryAfterMaxS) };
  };
}

/**
 * The event loop's delay: a timer due every `everyMs` tells how late it ran, and the answer is the mean of the last
 * `samples` of them, those before the process's first look counted as on time. One long render, a cold start's too,
 * makes one late sample and moves the mean little; a process that is always behind is late every time. The timer holds
 * no process open.
 */
export function createLoopDelay(o: { readonly everyMs?: number; readonly samples?: number; readonly now?: () => number } = {}): { readonly delayMs: () => number; readonly stop: () => void } {
  const everyMs = o.everyMs ?? SETTINGS.loopSampleMs;
  const samples = o.samples ?? SETTINGS.loopSamples;
  const now = o.now ?? (() => performance.now());
  const late: number[] = [];
  let last = now();
  const timer = setInterval(() => {
    const at = now();
    late.push(Math.max(0, at - last - everyMs));
    if (late.length > samples) late.shift();
    last = at;
  }, everyMs);
  timer.unref();
  return { delayMs: () => late.reduce((a, b) => a + b, 0) / samples, stop: () => clearInterval(timer) };
}
