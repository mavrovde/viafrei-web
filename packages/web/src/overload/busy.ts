/**
 * "If the server is busy, it is busy" (owner 2026-12-28): whether there is room for one more page now, told by the
 * measured state of this process alone. Nobody is counted: no address, no share, no class of client.
 *
 * Two waits are measured: how late this process runs what is due (`createLoopDelay`), and how long a read asked now
 * would wait for an API permit (`ApiLimiter.load`): a page's own read, behind the other pages' own reads, and a card,
 * behind every card too. There is no room for a page when one of these does not fit its time (`WEB_PAGE_BUDGET_MS`):
 *  - `page`: its own reads, which come after each other (`WEB_BUSY_READS_IN_TURN`): the page could not be answered;
 *  - `cards`: one card: every page would be started and none of them would get its cards.
 * Pages whose cards wait are made: a queue of cards is not in the way of a page's own reads. On the morning of
 * 2026-12-29 it was taken to be, and 234 of 40,003 requests were refused while half to four fifths of the permits were in
 * use. What viafrei-api says of its own queue (`GET /v1/pressure`) was a third wait then and is not asked any more: it
 * named up to 2.6 s while the pages' own reads waited 0.06 s there (p90). An API that is slow or full holds the site's
 * permits longer, and so is measured here; while nothing waits here, each page finds out by its own reads, which end
 * with its time, and is the same 503 (`lib/page-answer.ts`, `untold`).
 *
 * Once there is no room, no page that reads the database is started: it would end in errors and take the room of those
 * that are being made. That holds only when it has lasted `WEB_BUSY_AFTER_MS`: a queue of a moment is not a busy server.
 * For `WEB_BUSY_ALERT_MS` after a page's own reads were too late, they close at once: under a lasting overload their wait
 * swings around the limit, and waiting each time anew would start pages that nobody gets. It opens as soon as the wait
 * is under half of a page's time, so nobody is refused at a short wait because it was a long one just before.
 * `test/busy-throughput.test.ts` counts the pages, in the peaks of that morning and under a lasting overload. Slow is not
 * busy: while nothing waits, a page is made however long its reads take, and the copies held answer for those that fail.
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

/** The waits measured now (the event loop's, a page's own read's and a card's for a permit), and how long one read takes, ms. */
export type Load = { readonly loopMs: number; readonly ownMs: number; readonly cardsMs: number; readonly readMs: number };
/** Why no page is started now: what did not fit a page's time (last), the wait behind all that is asked now, and when to come back. */
export type Busy = { readonly busyBy: "page" | "cards"; readonly expectedWaitMs: number; readonly retryAfterS: number };

type Limits = { readonly pageMs: number; readonly readsInTurn: number; readonly afterMs: number; readonly alertMs: number; readonly retryAfterMinS: number; readonly retryAfterMaxS: number };
const BUSY_LIMITS: Limits = { pageMs: SETTINGS.pageBudgetMs, readsInTurn: SETTINGS.busyReadsInTurn, afterMs: SETTINGS.busyAfterMs, alertMs: SETTINGS.busyAlertMs, retryAfterMinS: SETTINGS.busyRetryAfterMinS, retryAfterMaxS: SETTINGS.busyRetryAfterMaxS };

/** Judges one measurement after the other: null while there is room for a page. */
export function createBusy(o: { readonly limits?: Limits; readonly now?: () => number } = {}): (load: Load) => Busy | null {
  const { pageMs, readsInTurn, afterMs, alertMs, retryAfterMinS, retryAfterMaxS } = o.limits ?? BUSY_LIMITS;
  const now = o.now ?? (() => performance.now());
  const page = createLatch({ pageMs, afterMs, alertMs, forgetMs: alertMs });
  const cards = createLatch({ pageMs, afterMs, alertMs: 0, forgetMs: alertMs });
  return ({ loopMs, ownMs, cardsMs, readMs }) => {
    const at = now();
    const expectedWaitMs = loopMs + cardsMs;
    // both are told every measurement
    const pageIsLate = page(at, readsInTurn * (loopMs + ownMs), readsInTurn * readMs);
    const cardsAreLate = cards(at, expectedWaitMs, readMs);
    if (!pageIsLate && !cardsAreLate) return null;
    // the queue has to empty first: before that the answer would be the same
    const s = Math.ceil(expectedWaitMs / 1000);
    return { busyBy: pageIsLate ? "page" : "cards", expectedWaitMs: Math.round(expectedWaitMs), retryAfterS: Math.min(Math.max(s, retryAfterMinS), retryAfterMaxS) };
  };
}

/**
 * Whether one wait, with the reads after it, is too long for a page's time: closed when every measurement of `afterMs`
 * said so, or at once within `alertMs` after it was closed; open again when the wait is under half of that time.
 * After `forgetMs` without a measurement it knows nothing.
 */
function createLatch(o: { readonly pageMs: number; readonly afterMs: number; readonly alertMs: number; readonly forgetMs: number }): (at: number, waitMs: number, readsMs: number) => boolean {
  let closed = false;
  // since when every measurement was too long; null while the last one was not, or is long ago
  let overSince: number | null = null;
  let measuredAt = 0;
  let alertUntil = 0;
  return (at, waitMs, readsMs) => {
    if (at - measuredAt > o.forgetMs) {
      closed = false;
      overSince = null;
    }
    measuredAt = at;
    // the reads count for half a page's time at the most: there is no closing without a wait that keeps it closed
    if (waitMs + Math.min(readsMs, o.pageMs / 2) > o.pageMs) {
      overSince ??= at;
      if (at - overSince >= o.afterMs || at < alertUntil) closed = true;
    } else overSince = null;
    if (waitMs < o.pageMs / 2) closed = false;
    if (closed) alertUntil = at + o.alertMs;
    return closed;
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
