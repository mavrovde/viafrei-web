/**
 * #1205 review S3/B1 (owner decision, applied by the lead 2026-11-12: a verified crawler is never refused while anything
 * can answer it): the last copy of a database page that a VERIFIED CRAWLER was itself served, kept so that the same
 * kind of request — a search engine or AI crawler on the digest's search lane (`overload/verified-class.ts`,
 * `cls === "search"`) — whose page could not be read now is answered with that copy: a 200 marked `X-VF-Degraded: 1`,
 * the stale marker the held sitemaps carry (`sitemap-held.ts`), logged by the middleware as `page_degraded`, instead
 * of a 503. Only when nothing is held does it keep the 503 with `Retry-After`, counted apart (`verifiedRefused`, the
 * middleware's `verified_refused` line).
 *
 * THE INVARIANT: a copy is held only from a verified crawler's OWN render, and only when that render depends on no
 * visitor. A person's render is never held, with or without a cookie — so nothing a person sees, chose, stored or was
 * located by can reach a crawler, and a person's page never pays for the compression. A crawler's render is refused
 * as well when
 *  - it read the visitor: the request's address, the GeoIP file or the user agent's class decided something in it
 *    (`locals.perVisitor`, set by the station index's near-IP panel, the motorway page's around block, the fuel page
 *    and the home), because such a render is about one client and not about the page;
 *  - the request carried a cookie, or the answer sets one (`Set-Cookie`), varies by one (`Vary: Cookie` or `*`), or
 *    is `Cache-Control: private` (S7) — the pages that are about one visitor (the home, the fuel page) say `private`.
 *    `no-store` alone is NOT a refusal: every database page layout sends it for freshness (no cache may serve a
 *    closure that has ended), so refusing it would hold nothing; what makes a render one visitor's is named above;
 *  - it is not a whole 200 (a degraded answer, any other status, a HEAD).
 * A WHOLE COPY IS NEVER LOST TO A PARTIAL ONE: a render a read of which failed (`lib/failed-reads.ts`: some part is missing
 * or says that it could not be read) is held only where no whole copy is, marked `partial`, and the next whole render
 * takes its place. A render the API or our own limiter refused a read of (`lib/api-problems.ts`) is not held at all.
 * A PAGE THAT IS GONE IS FORGOTTEN: when the API says itself that a page's slug names nothing, or that the page stands under another one, whoever asked, every copy
 * held of that page is dropped (`forgetGone`), so a later 503 never hands a crawler the old 200. Any other answer keeps
 * it: a 503, a timeout, a cut answer, a 404 of an address no page reads.
 * A COPY MAY HAVE AN END: a page whose content may be shown for a time only says for how long its copy may be replayed
 * (`locals.copyMaxAgeMs`); past it the copy is forgotten. A page that says nothing has no such end.
 * A COPY OF AN EARLIER DAY SAYS SO: the page's own times name no day when it is today's ("14:05"), and a day later that
 * would be read as today. Such a copy begins its main part with the day and time it was rendered.
 * FUEL IS NEVER HELD OR REPLAYED: the fuel pages carry the MTS-K prices (Tankerkönig), which may not be handed to a
 * corpus crawler from a store of ours, so `HELD_PAGE` does not name them at all.
 *
 * The copy is keyed by the address and the map platform (`locals.mapPlatform`, the one per-request input of a database
 * page's links), with the render's CSP nonce removed (the replay gets its own). Bounded by `HeldStore` (gzip level 1,
 * `PAGE_HELD_MAX_BYTES` in all, `PAGE_HELD_ENTRY_MAX_BYTES` each, the least recently used dropped first; the web
 * container's memory is 192 MiB, its old space 96 MB), lost on a restart, never written anywhere.
 */
import { isLang, t } from "../i18n/index.js";
import { berlinDateTime, berlinDayOf } from "./dates.js";
import { DEGRADED_HEADER } from "./degraded.js";
import { HeldStore } from "./held-store.js";
import { logLine } from "./log.js";
import { SETTINGS } from "./settings.js";

/** The page families held for a verified crawler: a place, a station (and its stop), a motorway, a road, a Land, a charging site, and their indexes — never fuel. */
export const HELD_PAGE = /^\/[a-z]{2}\/(?!place\/[^/]+\/fuel(?:\/|$))(?:place|station|autobahn|road|state|states|charging)(?:\/|$)/;
export const PAGE_HELD_MAX_BYTES = SETTINGS.pageHeldMaxBytes;
export const PAGE_HELD_ENTRY_MAX_BYTES = SETTINGS.pageHeldEntryMaxBytes;

/** What the replay needs besides the body: the page's own declarations, which pick its CSP. */
type HeldFlags = { readonly hasScript: boolean; readonly hasForm: boolean; readonly clarityPage: boolean; readonly preloadSheet: string | null; readonly cacheControl: string | null };

const store = new HeldStore<{ readonly flags: HeldFlags; readonly renderedAt: Date; readonly partial: boolean }>(PAGE_HELD_MAX_BYTES, PAGE_HELD_ENTRY_MAX_BYTES);
let refused = 0;

/** The key of a page's copy: its address (path and query) and the map platform its links were written for. */
const heldKey = (url: URL, mapPlatform: string | undefined): string => `${url.pathname}${url.search}|${mapPlatform ?? ""}`;

const withoutEndSlash = (path: string): string => path.replace(/\/+$/, "");
/** The page a key's copy is of: its path, without the query, the map platform and a slash at its end. */
const pageOfKey = (key: string): string => withoutEndSlash(key.includes("?") ? key.slice(0, key.indexOf("?")) : key.slice(0, key.lastIndexOf("|")));

/** Keep `raw` (the body as rendered, before the middleware's nonce) for `key`, its `nonce` attribute removed. */
function holdPage(key: string, raw: string, nonce: string, meta: { readonly flags: HeldFlags; readonly partial: boolean }, maxAgeMs?: number): boolean {
  if (meta.partial && store.metaOf(key)?.partial === false) return false;
  return store.set(key, raw.split(` nonce="${nonce}"`).join(""), { ...meta, renderedAt: new Date() }, maxAgeMs);
}

/** The copy held for `key` (moved to the young end), or null. */
function heldPage(key: string): { readonly raw: string; readonly flags: HeldFlags; readonly renderedAt: Date } | null {
  const e = store.get(key);
  return e === null ? null : { raw: e.text, ...e.meta };
}

const MAIN = '<main id="main">';
/** A copy as it is replayed `now`: one of an earlier Berlin day names its day and time first in its main part. */
function datedCopy(path: string, raw: string, renderedAt: Date, now: Date): string {
  const lang = path.slice(1, 3);
  if (!isLang(lang) || berlinDayOf(renderedAt) === berlinDayOf(now)) return raw;
  return raw.replace(MAIN, () => `${MAIN}<p class="wrap muted"><time datetime="${renderedAt.toISOString()}">${t(lang, "ask.asOf", { time: berlinDateTime(renderedAt, lang) })}</time></p>`);
}

const isGet = (method: string): boolean => method === "GET" || method === "HEAD";

/**
 * The middleware's replay, right after the page answered: a VERIFIED crawler's (`cls === "search"`) 503 on a held page
 * family becomes the copy held for its address — a 200 with `X-VF-Degraded: 1` and the copy's own declarations — and
 * anything else is answered as it came. A verified crawler's answer that is still a 5xx after this is the last resort,
 * counted (`countVerifiedRefused`) by the caller.
 */
export function verifiedReplay(o: { readonly method: string; readonly url: URL; readonly mapPlatform?: string; readonly cls: string | null; readonly response: Response }): { readonly response: Response; readonly flags: HeldFlags | null } {
  if (o.cls !== "search" || !isGet(o.method) || o.response.status !== 503 || !HELD_PAGE.test(o.url.pathname)) return { response: o.response, flags: null };
  const copy = heldPage(heldKey(o.url, o.mapPlatform));
  if (copy === null) return { response: o.response, flags: null };
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": copy.flags.cacheControl ?? "no-store", [DEGRADED_HEADER]: "1" };
  return { response: new Response(o.method === "HEAD" ? null : datedCopy(o.url.pathname, copy.raw, copy.renderedAt, new Date()), { status: 200, headers }), flags: copy.flags };
}

/**
 * `objectPage`'s forget (`lib/page-answer.ts`): `path` is the address of a kind's page, built from a well-formed slug that
 * holds none (any more), so every copy held of it goes: each query, each map platform, with and without a slash at its
 * end. Never the request's address with the answer's status: Astro reads a path loosely (an encoded backslash is a
 * slash, an encoded tab nothing), so a 404 of a misspelt address can carry a living page's path, and anybody could
 * empty the store with it.
 */
export function forgetGone(path: string): void {
  if (!HELD_PAGE.test(path)) return;
  store.dropWhere((key) => pageOfKey(key) === path);
}

/** S7: an answer that says it is one client's — it sets a cookie, varies by one, or is private to its receiver. */
export function answerIsPerClient(headers: Headers): boolean {
  if (headers.has("set-cookie")) return true;
  const vary = (headers.get("vary") ?? "").toLowerCase().split(",").map((v) => v.trim());
  // `X-Forwarded-For` and `User-Agent` too: the home and the fuel page vary by the visitor's address
  if (vary.some((v) => v === "*" || v === "cookie" || v === "x-forwarded-for" || v === "user-agent")) return true;
  return /(?:^|,)\s*private\b/i.test(headers.get("cache-control") ?? "");
}

/** The middleware's keep: a held page family rendered whole (200, not degraded) for a verified crawler's own request that read no visitor. */
export function keepRendered(o: {
  readonly method: string;
  readonly url: URL;
  readonly mapPlatform?: string;
  readonly cls: string | null;
  readonly perVisitor: boolean;
  readonly status: number;
  readonly headers: Headers;
  readonly cookie: boolean;
  readonly raw: string;
  readonly nonce: string;
  readonly flags: Omit<HeldFlags, "cacheControl">;
  /** The render met an API refusal (`lib/api-problems.ts`): some card is its error, so it never replaces a fuller copy. */
  readonly apiRefused?: boolean;
  /** A read of the render failed (`lib/failed-reads.ts`): held only where no whole copy is. */
  readonly partial?: boolean;
  /** How long the copy may be replayed, when the page says so (`locals.copyMaxAgeMs`). */
  readonly maxAgeMs?: number | undefined;
}): boolean {
  if (o.cls !== "search" || o.perVisitor || o.cookie || o.apiRefused === true) return false;
  if (o.method !== "GET" || o.status !== 200 || o.headers.get(DEGRADED_HEADER) !== null || !HELD_PAGE.test(o.url.pathname)) return false;
  if (answerIsPerClient(o.headers)) return false;
  return holdPage(heldKey(o.url, o.mapPlatform), o.raw, o.nonce, { flags: { ...o.flags, cacheControl: o.headers.get("cache-control") }, partial: o.partial === true }, o.maxAgeMs);
}

/**
 * The last resort: a verified crawler answered with a 503 because nothing was held. Counted and logged at warn — one
 * line per refusal, keyed by the route template — so the evidence read reports it apart from every other 5xx.
 */
export function countVerifiedRefused(route: string | null, status: number, ms: number): void {
  refused += 1;
  logLine(40, { kind: "verified_refused", key: route, status, ms }, "a verified crawler was refused: nothing was held to answer it");
}

/** Tests and the evidence: the copies held, their bytes (and what their allocations really hold), and the verified crawlers refused since this process started. */
export function heldPages(): { readonly pages: number; readonly bytes: number; readonly backingBytes: number; readonly verifiedRefused: number } {
  const s = store.stats();
  return { pages: s.entries, bytes: s.bytes, backingBytes: s.backingBytes, verifiedRefused: refused };
}

/** Forget every held page and the count (tests). */
export function clearHeldPages(): void {
  store.clear();
  refused = 0;
}
