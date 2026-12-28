import { randomBytes } from "node:crypto";
import { defineMiddleware } from "astro:middleware";
import { logLine } from "./lib/log.js";
import { apiProblemsOf, blockFailedIn, inApiProblems, newApiProblems } from "./lib/api-problems.js";
import { DEGRADED_HEADER, notAPerson } from "./lib/degraded.js";
import { codeOf, noPageAnswer, type NoPage } from "./lib/page-answer.js";
import { readEnv } from "./lib/env.js";
import { legacyAnswer } from "./lib/legacy-redirects.js";
import { sitemapApiCache } from "./lib/sitemap-api.js";
import { budgetFrom } from "./lib/page-budget.js";
import { routeTemplate } from "./lib/log-mask.js";
import { preloadLink } from "./lib/early-hints.js";
import { SECURITY_HEADERS, contentSecurityPolicy, newNonce, securedRedirect, withNonce } from "./security/csp.js";
import { clarityConfigOf } from "./analytics/clarity.js";
import { mapPlatformOfUserAgent } from "@viafrei/design";
import { resolveMapApps } from "./blocks/map-app.js";
import { varyWith } from "./lib/vary.js";
import { currentAgentClass, withAgentClass } from "./lib/agent-class.js";
import { countVerifiedRefused, keepRendered, verifiedReplay } from "./lib/page-held.js";
import { warmExitList } from "./lib/exit-list.js";
import { warmPlaceIndex } from "./lib/place-page.js";
import { warmStationIndex } from "./blocks/station-index.js";
import { siteApiCache } from "./home/from-api.js";
import { warmSitemaps } from "./lib/sitemap-warm.js";
import { watchSourceList } from "./site/source-list.js";
import { requestAgentClass } from "./overload/verified-class.js";
import { REDIRECT_VARY, decideLanguage, langOfPath, languageResponse, mayRedirect } from "./i18n/lang-redirect.js";
import { overloadGate, PASS_ROUTE, passRoute } from "./overload/challenge.js";
import { overloadDeps } from "./overload/index.js";
import { passKeyFrom } from "./overload/pass.js";
import { stagingOf, withStagingRobots } from "./lib/staging.js";
import { rewrittenStream } from "./lib/html-stream.js";
import { isBrowserReload, pageLateOf, pageTimingOf } from "./lib/page-timing.js";
import { SETTINGS } from "./lib/settings.js";
import { lateScriptsRewriter } from "./lib/late-scripts.js";
import { processEnv } from "./lib/process-env.js";

/**
 * One nonce per request, the CSP header for it, and the nonce written onto the script and style elements of the
 * HTML on its way out (#375 A6; on every page since #1103, whether it carries a script or not). Non-HTML responses (the stylesheet, the
 * favicon) pass through untouched: the adapter's static handler answers those
 * before the middleware sees them.
 */
/**
 * #717: Microsoft Clarity's configuration, read ONCE when this module loads.
 * The adapter loads the middleware with the first request (`/healthz` in a
 * deploy's health block), so a malformed `CLARITY_PROJECT_ID` or
 * `CLARITY_ENABLED` ends the PROCESS there with one structured line naming the
 * variable and never its value: the container restarts, the health block and
 * `check_worker_health.sh` go red, and no page is served that reports to
 * nothing or says Clarity runs when it cannot.
 */
/** 1: each page answered writes its `page_timing` line (WEB_PAGE_TIMING_LINE); 0: none. */
const PAGE_TIMING_LINE = SETTINGS.pageTimingLine;
/** The least total, ms, of a page whose `page_timing` line is written (WEB_PAGE_TIMING_MIN_MS; 0: every page). */
const PAGE_TIMING_MIN_MS = SETTINGS.pageTimingMinMs;

const CLARITY_ID = ((): string | undefined => {
  try {
    return clarityConfigOf(processEnv());
  } catch (err) {
    logLine(60, { kind: "config_refused", key: "clarity" }, err instanceof Error ? err.message : "the Clarity configuration is refused");
    process.exit(78);
  }
})();

/**
 * #1235: the staging switch (`lib/staging.ts`), read ONCE when this module loads, like Clarity's: a value that is
 * neither on nor off ends the process with one line naming the variable, so a staging host never boots indexable.
 * On, no analytics is configured for any render (no GA tag, no Clarity) and every answer this middleware passes
 * carries `X-Robots-Tag: noindex, nofollow`.
 */
const STAGING = ((): boolean => {
  try {
    return stagingOf(processEnv());
  } catch (err) {
    logLine(60, { kind: "config_refused", key: "staging" }, err instanceof Error ? err.message : "the staging switch is refused");
    process.exit(78);
  }
})();
const CLARITY = STAGING ? undefined : CLARITY_ID;

/**
 * #1205 review: the overload pass key (`WEB_PASS_KEY`), checked ONCE when this module loads, like Clarity's. The
 * adapter loads this module with the FIRST REQUEST, not at process start — on a host that is the readiness or health
 * probe's `/healthz` — so a malformed key ends the process on that request with one line naming the variable and never
 * its value: `/healthz` gets no answer, the container restarts, the pod never becomes ready and the deploy's health
 * block goes red, instead of every page answering a 500 from `overloadDeps()`. Until that first request the process
 * is up but has not checked the key.
 */
((): void => {
  try {
    passKeyFrom(processEnv());
  } catch (err) {
    logLine(60, { kind: "config_refused", key: "web_pass_key" }, err instanceof Error ? err.message : "the overload pass key is refused");
    process.exit(78);
  }
})();

/**
 * #1141: the whole request runs with nginx's user-agent class (`X-VF-Agent-Class`, the edge configuration
 * `$vf_ua_class`), so every read it makes knows the class (`lib/agent-class.ts` `currentAgentClass`, the request's
 * budget, `lib/page-budget.ts`). The scope covers the render AND the body read below, so a fragment
 * fetched late in a streamed render is still inside it. #1205: a claimed crawler's class is first checked against its
 * address (`overload/verified-class.ts`) — a verified one gets a crawler's longer budget, an unproven claim never does.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const env = readEnv();
  // viafrei-web#13: the exit list the exit pages' robots read, asked from the first request too (`warmExitList`)
  warmExitList(env.apiUrl);
  // the place index a late place page names its place from, held from the first request too (`warmPlaceIndex`)
  warmPlaceIndex(env.apiUrl);
  // the station catalogue the station and place pages read their links and notices from (`warmStationIndex`)
  warmStationIndex(siteApiCache(env.apiUrl), env.apiUrl);
  // the list of the credited sources, from the API now and every `WEB_SOURCES_REFRESH_MS` (`watchSourceList`)
  watchSourceList(env.apiUrl);
  // the sitemaps built before the process is ready (`warmSitemaps`; `/healthz` answers 503 until then)
  warmSitemaps(env.apiUrl);
  // #1205: a claimed crawler's class is checked against its address (`overload/verified-class.ts`): a verified one
  // gets a verified crawler's budget, an unverified claim of it does not. The request's signal rides the scope with the
  // class: a verified crawler's queued read leaves the queue when its client is gone (`api/cache.ts`)
  const cls = requestAgentClass(context.request.headers);
  return withAgentClass(cls, async (): Promise<Response> => {
    const response = await handle(context, next);
    return STAGING ? withStagingRobots(response) : response;
  }, context.request.signal);
});

type Handler = Parameters<typeof defineMiddleware>[0];
// Typed to answer a Response on every path, so the staging wrapper above can always set its header (#1235).
const handle = async (context: Parameters<Handler>[0], next: Parameters<Handler>[1]): Promise<Response> => {
  // #944 (data steward 2026-10-23, condition 9): the User-Agent is reduced to android | ios | other before
  // anything else, and only that value goes on — to the map links the pages write. It is not
  // logged, and no client hint is asked for (no Accept-CH).
  context.locals.mapPlatform = mapPlatformOfUserAgent(context.request.headers.get("user-agent"));
  // #1166: one two-second budget for every API read of this request (#1310: a verified crawler's is eight, `pageBudgetMs`) — the legacy lookup below and the page's own.
  context.locals.budgetEndsAt = budgetFrom(Date.now(), currentAgentClass());
  const nonce = newNonce((n) => randomBytes(n));
  const googleTag = STAGING || processEnv()["GOOGLE_TAG"] === "" ? undefined : processEnv()["GOOGLE_TAG"];
  context.locals.nonce = nonce;
  context.locals.googleTag = googleTag;
  context.locals.clarityId = CLARITY;

  // #1184 phase 2: while viafrei-api says it is saturated, a database page is refused only to a client past its
  // share (#1205, `overload/trip.ts`) that holds no pass; a verified search engine or AI assistant never is, and
  // nothing of it runs otherwise (`overload/challenge.ts`).
  if (context.url.pathname === PASS_ROUTE) return passRoute(context.request, overloadDeps());
  // the router's resolved pattern too: an address it normalises to a gated page or fragment is gated as that page
  const interim = await overloadGate(context.request, context.url, nonce, overloadDeps(), currentAgentClass(), context.routePattern);
  if (interim !== null) return interim;

  // TEMPORARY (#892, removed by #898): a pre-#892 address answers its one-hop 301 here and nowhere else; one that leads
  // nowhere, or whose page nobody can tell now, is answered below in the place of a route's page.
  let old: NoPage | null = null;
  if (context.request.method === "GET" || context.request.method === "HEAD") {
    const env = readEnv();
    old = await legacyAnswer(context.url, { timeoutMs: env.placeTimeoutMs }, sitemapApiCache(env.apiUrl), context.locals.budgetEndsAt);
    // 2.4.4 review N1: a redirect carries the security headers too (CSP, nosniff …), not only a page
    if (old?.state === "moved") return securedRedirect(new Response(null, codeOf(old)));
  }

  // 2.4.4 (owner 2026-10-27, "redirect once"): a visitor entering on a German page is sent once to the same page in
  // their language, and a click in the language menu keeps that choice in `vf_lang` (its own small POST, #358;
  // `i18n/lang-redirect.ts` holds the conditions, the cookie decision and the privacy reasoning). Header logic, no I/O.
  const switched = languageResponse(decideLanguage(context.request.method, context.url, context.request.headers));
  if (switched !== null) return securedRedirect(switched);

  // #741: a page that threw is one structured line keyed by its route
  // TEMPLATE (`/de/place/[slug]` → `/de/place/:slug`), never the address a
  // visitor asked for, and a server error the page answered is one too.
  const t0 = Date.now();
  let response: Response;
  // the API's refusals the render met (429/503 by problem type, and the limiter's late card reads), counted through
  // the render AND the read of its body (Astro streams: a layout's frontmatter runs while the body is read), and carried
  // on this page's one line, written once the body is read (`lib/api-problems.ts`)
  const seen = newApiProblems();
  try {
    // an old address stands under its language (`legacyDecision`)
    response = await inApiProblems(seen, () => (old === null ? next() : noPageAnswer({ request: context.request, locals: context.locals, rewrite: next }, "place", langOfPath(context.url.pathname)!, old)));
  } catch (err) {
    logLine(50, { kind: "ssr_exception", key: routeTemplate(context.routePattern), status: 500, ms: Date.now() - t0, err }, "a page threw while it rendered");
    throw err;
  }
  return answered(context, response, { seen, t0, nonce, googleTag, afterBlockFailure: false });
};

/** What one request's answer is built from, beside its render's Response. */
type Answering = {
  readonly seen: ReturnType<typeof newApiProblems>;
  readonly t0: number;
  readonly nonce: string;
  readonly googleTag: string | undefined;
  /** The answer replaces a render whose block failed before its first byte left: that check is not made again. */
  readonly afterBlockFailure: boolean;
};

/** A render's first piece, read before the headers leave: the policy is decided on what the page declared by then. */
type FirstPiece = { readonly reader: ReadableStreamDefaultReader<Uint8Array>; readonly first: ReadableStreamReadResult<Uint8Array> | undefined };

/**
 * The answer of a render that is no page of this pass's to rewrite: a 304 or 204 (#939: a body may not be given one),
 * an answer that is not HTML, or a page the inner pass already secured (#1144: a 404 renders `404.astro`, which runs
 * this middleware once more inside `next()`, with its own nonce on the body: its policy and its nonce are one pair).
 */
const passesAsIs = (response: Response): boolean =>
  response.status === 304 || response.status === 204 || !(response.headers.get("content-type") ?? "").startsWith("text/html") || response.headers.has("Content-Security-Policy");

/**
 * The answer `main` gave a client that is no person when a block of the page failed (its whole render waited on every
 * read): the 503 a verified crawler's miss is replayed over (`verifiedReplay`), never a 200 carrying the block's error.
 */
const blockFailedAnswer = (): Response => new Response(null, codeOf({ state: "untold" }));

const answered = async (context: Parameters<Handler>[0], rendered: Response, a: Answering): Promise<Response> => {
  const { seen, t0 } = a;
  let response = rendered;
  // #1205 review S3 (owner: a verified crawler is never refused while anything can answer it): a verified crawler's
  // database page that could not be read now is answered with the last copy this process rendered (`lib/page-held.ts`),
  // a 200 marked degraded; only with nothing held does it keep its 503, counted apart (`verified_refused`)
  const cls = currentAgentClass();
  const replay = verifiedReplay({ method: context.request.method, url: context.url, mapPlatform: context.locals.mapPlatform, cls, response });
  if (replay.flags !== null) {
    response = replay.response;
    context.locals.hasScript = replay.flags.hasScript;
    context.locals.hasForm = replay.flags.hasForm;
    context.locals.clarityPage = replay.flags.clarityPage;
    context.locals.preloadSheet = replay.flags.preloadSheet;
  }
  if (cls === "search" && response.status >= 500) countVerifiedRefused(routeTemplate(context.routePattern), response.status, Date.now() - t0);
  const final = response;
  const logOutcome = (): void => {
    const problems = apiProblemsOf(seen);
    // the page's time split, read wait and the rest (`lib/page-timing.ts`), when switched on and at least the minimum
    const ms = Date.now() - t0;
    if (PAGE_TIMING_LINE === 1 && ms >= PAGE_TIMING_MIN_MS) {
      const t = pageTimingOf(seen);
      // a place page that ended with the late block, and why; and a request that was a browser's reload (the late block's
      // one reload is one): together they give the share of COMPLETE pages inside a time (`lib/late-reload.ts`)
      const late = pageLateOf(seen);
      const reload = isBrowserReload(context.request.headers.get("cache-control"));
      logLine(30, { kind: "page_timing", key: routeTemplate(context.routePattern), status: final.status, ms, ...t, renderMs: Math.max(0, ms - t.readWaitMs), ...(late === undefined ? {} : { late }), ...(reload ? { reload: 1 } : {}) }, "a page's time: the wait on its API reads, where it went, and the rest");
    }
    // a server error says where its time went: a long call, a long wait for a permit or a joined read (another page's
    // call, its time on that page's line) is an answer that came too late; none of them, and no problem, is one the page
    // itself could not use
    // (`page_loading`: a person's page that nobody could tell now and that asks again by itself, `lib/page-answer.ts`;
    // a figure of its own beside the other server errors, owner 2026-12-28, at the level its 200 was logged at)
    if (final.status >= 500) {
      const loading = final.headers.get(DEGRADED_HEADER) !== null && !notAPerson(context.request.headers);
      const { calls, joined, readWaitMs, queueMaxMs, callMaxMs } = pageTimingOf(seen);
      logLine(loading ? 40 : 50, { kind: loading ? "page_loading" : "route_5xx", key: routeTemplate(context.routePattern), status: final.status, ms: Date.now() - t0, calls, joined, readWaitMs, queueMaxMs, callMaxMs, ...(problems === undefined ? {} : { problems }) }, loading ? "a person got the page that asks again by itself" : "a page answered with a server error");
    }
    // #1205: a held copy replayed for a verified crawler is a degraded 200, never a silent one. A page that answered while one of its
    // API reads was refused (a card's error, or a stale copy served) writes it too, with the refusals by problem type.
    else if (final.headers.get(DEGRADED_HEADER) !== null || problems !== undefined) logLine(40, { kind: "page_degraded", key: routeTemplate(context.routePattern), status: final.status, ms: Date.now() - t0, ...(problems === undefined ? {} : { problems }) }, "a page was answered degraded: its fragment was refused, late or failed");
  };
  // the answers returned unread had their body built before they returned: their count is complete when their line is written
  if (passesAsIs(response)) return (logOutcome(), response);

  // The page leaves as it is written (`lib/html-stream.ts`): the shell before the slow blocks' reads resolve. The
  // policy is sent with the first byte, so it is decided on what the page declared by its first piece: Base.astro
  // declares its script, its form and whether it is a Clarity page in its frontmatter, before it writes a byte; a
  // declaration made later cannot reach the header and is logged (`csp_late_declaration`), never silently dropped.
  const reader = response.body?.getReader();
  const piece: FirstPiece | undefined = reader === undefined ? undefined : { reader, first: await inApiProblems(seen, () => reader.read()) };
  // A block that failed before the first byte left (`lib/streamed-block.ts`): `main` read every block before it
  // answered, and a client that is no person got its 503 (`codeOf`), replayed for a verified crawler. That
  // answer stands: this render is dropped unsent. A person keeps the page with the block's degraded markup.
  if (!a.afterBlockFailure && piece !== undefined && blockFailedIn(seen) && notAPerson(context.request.headers)) {
    await piece.reader.cancel();
    return answered(context, blockFailedAnswer(), { ...a, afterBlockFailure: true });
  }
  return streamed(context, response, piece, { ...a, logOutcome });
};

/** The page's answer, its pieces rewritten as they arrive (`rewrittenStream`), with this pass's headers. */
const streamed = (context: Parameters<Handler>[0], response: Response, piece: FirstPiece | undefined, a: Answering & { readonly logOutcome: () => void }): Response => {
  const { seen, nonce, googleTag, logOutcome } = a;
  const cls = currentAgentClass();
  const headers = new Headers(response.headers);
  const flagsNow = () => ({ hasScript: context.locals.hasScript === true, hasForm: context.locals.hasForm === true, clarityPage: context.locals.clarityPage === true, preloadSheet: context.locals.preloadSheet ?? null });
  const declared = flagsNow();
  // the render's own headers, before this pass adds its own: what a held copy is judged by (`answerIsPerClient`)
  const rendered = new Headers(headers);
  // The page DECLARES its script (`locals.hasScript`) — never sniffed from the HTML, where a `<script` inside an
  // embedded fragment would switch the policy itself (#404 review). A page that declares none keeps
  // `script-src 'none'` without a tag.
  // #716: the motorway page's filter is a GET form to this origin (`locals.hasForm`).
  // #717: Clarity's origins only on a page Base.astro declared a Clarity page (`locals.clarityPage`): an island page
  // that is not a motorway page (the C-4 fallback of 2026-10-27).
  const clarity = CLARITY !== undefined && declared.clarityPage;
  headers.set("Content-Security-Policy", contentSecurityPolicy(nonce, googleTag, declared.hasScript, declared.hasForm, clarity));
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  // owner 2026-12-20: the stylesheet the page's head preloads, as a header too, so Cloudflare's Early Hints can send it
  // in a 103 before the page (`lib/early-hints.ts`); a page that preloads nothing (a lab type) and every non-page has none
  const link = preloadLink(declared.preloadSheet);
  if (link !== null) headers.append("Link", link);
  // #944: a page's map links follow the User-Agent's platform, so every HTML answer says so to any cache on the way
  // (the pages are no-store today; this keeps a future shared cache from serving one platform's links to another).
  headers.set("Vary", varyWith(headers.get("vary"), "User-Agent"));
  // A German page that MAY redirect is answered per visitor: it varies with the language headers, and no shared cache
  // may hand one visitor's answer to another (a cached 200 would skip the redirect a later visitor is owed).
  if ((context.request.method === "GET" || context.request.method === "HEAD") && mayRedirect(context.url.pathname)) {
    for (const name of REDIRECT_VARY) headers.set("Vary", varyWith(headers.get("vary"), name));
    if (!/\b(?:private|no-store)\b/.test(headers.get("cache-control") ?? "")) headers.set("Cache-Control", "private, no-cache");
  }
  headers.delete("content-length");
  // the edge passes each piece on as it arrives (nginx buffers a proxied answer, and its gzip holds a small one, unless told)
  headers.set("X-Accel-Buffering", "no");
  const ended = (raw: string): void => {
    logOutcome();
    // the preloaded sheet too: a page naming it after the headers left was sent without its `Link` (`lib/early-hints.ts`)
    const late = [...(["hasScript", "hasForm", "clarityPage"] as const).filter((k) => (context.locals[k] === true) !== declared[k]), ...((context.locals.preloadSheet ?? null) !== declared.preloadSheet ? ["preloadSheet"] : [])];
    if (late.length > 0) logLine(50, { kind: "csp_late_declaration", key: routeTemplate(context.routePattern), status: response.status, count: late.length }, `a page declared ${late.join(", ")} after its first byte left: the policy sent did not name it`);
    // #1205 review S3/B1: a verified crawler's own render of a held page family, whole and about no visitor, is kept for its
    // next miss, with what the whole render declared (a replay leaves in one piece)
    keepRendered({ method: context.request.method, url: context.url, mapPlatform: context.locals.mapPlatform, cls, perVisitor: context.locals.perVisitor === true, status: response.status, headers: rendered, cookie: context.request.headers.has("cookie"), raw, nonce, flags: flagsNow(), apiRefused: apiProblemsOf(seen) !== undefined, maxAgeMs: context.locals.copyMaxAgeMs });
  };
  if (piece?.first === undefined || piece.first.done) {
    ended(piece?.first?.value === undefined ? "" : new TextDecoder().decode(piece.first.value));
    return new Response(null, { status: response.status, headers });
  }
  // #1103: the nonce goes onto every page's <style> and <script> elements — a page's inline style does not depend on
  // whether it carries a script, and every page's policy names the nonce in `style-src` (`noScriptPolicy`).
  // viafrei-web#13: the API pages' map-app slots become the request's platform links as the page leaves; a page of many
  // example answers carries the connect how-to once, every later note a link to it (`rewrittenStream`)
  // the page's scripts below the late sheet's hold leave as calls queued for one file (`lib/late-scripts.ts`)
  const platform = context.locals.mapPlatform;
  const late = lateScriptsRewriter();
  const stream = rewrittenStream(piece.reader, piece.first.value, { before: (html) => late(resolveMapApps(html, platform)), after: (html) => withNonce(html, nonce) }, {
    onEnd: ended,
    // a render that failed after its first byte: the page ended where it stopped (never held), and the failure is logged
    onFail: (err) => {
      logOutcome();
      logLine(50, { kind: "page_stream_failed", key: routeTemplate(context.routePattern), status: response.status, err }, "a page's render failed after its first byte left: the page ends where it stopped");
    },
    onAbort: () => logOutcome(),
  });
  return new Response(stream, { status: response.status, headers });
};
