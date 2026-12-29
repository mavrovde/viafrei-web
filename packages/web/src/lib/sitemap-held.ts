/**
 * #1205: a sitemap whose list the digest did not answer is served from the last body this process built for the
 * same address — a 200, `X-VF-Degraded: 1` (the middleware logs it, `page_degraded`) — instead of a 503. A sitemap
 * lists addresses that change by the day, so the last good list is the right answer for the minutes the digest is
 * busy. With nothing held (a process that never built it) the answer stays the 503 with `Retry-After`: never an
 * empty or shorter urlset, which would tell an index that the pages are gone.
 *
 * A list's file is kept ONCE for all languages, in German (viafrei-web#358): its languages differ in the prefix of the
 * addresses alone (`urlsetIn`). It is written again from the API's list at most every `WEB_CATALOGUE_FRESH_MS`, by the
 * first request after that; until then no request asks the API or writes it anew. 22 languages so cost one read, one
 * writing and one kept body. A file that could not be written from a list read now (a held list, none, or a writer that
 * failed) leaves the kept file the answer for the time a crawler is told to wait (`Retry-After`): then the API is asked
 * again. With no file kept there is nothing to answer with, and each request asks it.
 *
 * #1205 review S8: bounded in BYTES, gzip-compressed, by the same store as the held pages (`held-store.ts`). Urlsets of
 * slugs compress at level 1 to roughly a tenth, so `SITEMAP_HELD_MAX_BYTES` (12 MiB since the charging, fuel and stop parts of 2026-12-21, some
 * twenty parts of up to 20,000 addresses, a few hundred KiB each compressed) holds every list with room, and when it does not, the least
 * recently built list goes first. One list is at most `SITEMAP_HELD_ENTRY_MAX_BYTES` compressed (a list over it is
 * served and not kept). `SITEMAP_HELD_MAX` still bounds the count.
 */
import { DEGRADED_HEADER } from "./degraded.js";
import { HeldStore } from "./held-store.js";
import type { Lang } from "../site/pages.js";
import { urlsetIn, XML_HEADERS } from "../site/sitemaps.js";
import { logLine } from "./log.js";
import { SETTINGS } from "./settings.js";
import { emptyAnswer } from "../shared/answers.js";

/** Bound of the held bodies: every list and part once, and every kind index in every language, with room to spare. */
export const SITEMAP_HELD_MAX = SETTINGS.sitemapHeldMax;
export const SITEMAP_HELD_MAX_BYTES = SETTINGS.sitemapHeldMaxBytes;
export const SITEMAP_HELD_ENTRY_MAX_BYTES = SETTINGS.sitemapHeldEntryMaxBytes;

const store = new HeldStore<null>(SITEMAP_HELD_MAX_BYTES, SITEMAP_HELD_ENTRY_MAX_BYTES, SITEMAP_HELD_MAX);

function unavailableSitemap(retryAfterS: number): Response {
  return emptyAnswer(503, { "retry-after": String(retryAfterS) });
}

/** The Retry-After of a sitemap file's 503 (`WEB_SITEMAP_RETRY_AFTER_S`). */
export const SITEMAP_RETRY_AFTER_S = SETTINGS.sitemapRetryAfterS;

/** A sitemap's 200; `degraded`: from a list or a body kept from before, not one read now. */
function answered(xml: string, degraded: boolean): Response {
  const headers = new Headers(XML_HEADERS);
  if (degraded) headers.set(DEGRADED_HEADER, "1");
  return new Response(xml, { headers });
}

/** `xml` built now (kept for the next miss and answered), or null: the held body for `key`, else the 503. */
export function sitemapAnswer(key: string, xml: string | null, retryAfterS = SITEMAP_RETRY_AFTER_S): Response {
  if (xml !== null) {
    store.set(key, xml, null);
    return answered(xml, false);
  }
  const last = store.get(key);
  return last === null ? unavailableSitemap(retryAfterS) : answered(last.text, true);
}

/** A list's file written in German; `degraded` when the list is one held from before. */
export type SitemapWritten = { readonly xml: string; readonly degraded?: boolean };

/** Until when each list's kept file is served without asking for its list again (epoch ms), and whether it is one from before. */
const freshUntil = new Map<string, { readonly at: number; readonly degraded: boolean }>();
/** The files being written now: whoever asks meanwhile gets the same one. */
const writing = new Map<string, Promise<SitemapWritten | null>>();

/** Writes the file; a writer that fails gives no file, and the log says so: a crawler gets the kept one or the 503, never a 500. */
async function writtenNow(key: string, write: () => Promise<SitemapWritten | null>, retryAfterS: number): Promise<SitemapWritten | null> {
  const w = await write().catch((err: unknown) => {
    logLine(50, { kind: "sitemap_write_failed", key }, err instanceof Error ? err.message : "a sitemap file failed to be written");
    return null;
  });
  if (w !== null) store.set(key, w.xml, null);
  const degraded = w === null || w.degraded === true;
  freshUntil.set(key, { at: Date.now() + (degraded ? retryAfterS * 1000 : SETTINGS.catalogueFreshMs), degraded });
  return w;
}

/** The list's file `key` in `lang`: the kept one while it is fresh, else written now, else the last one kept (degraded), else the 503. */
export async function sitemapInLang(key: string, lang: Lang, write: () => Promise<SitemapWritten | null>, retryAfterS: number): Promise<Response> {
  const until = freshUntil.get(key);
  const fresh = until !== undefined && until.at > Date.now() ? store.get(key) : null;
  if (until !== undefined && fresh !== null) return answered(urlsetIn(lang, fresh.text), until.degraded);
  const now = writing.get(key) ?? writtenNow(key, write, retryAfterS).finally(() => writing.delete(key));
  writing.set(key, now);
  const w = await now;
  if (w !== null) return answered(urlsetIn(lang, w.xml), w.degraded === true);
  const last = store.get(key);
  return last === null ? unavailableSitemap(retryAfterS) : answered(urlsetIn(lang, last.text), true);
}

/** The list behind `key` is another one now (every list, without a key): its file is written anew when it is asked for next. */
export function sitemapOutdated(key?: string): void {
  if (key === undefined) freshUntil.clear();
  else freshUntil.delete(key);
}

/** Tests and the evidence: the lists held and their compressed bytes. */
export function heldSitemaps(): { readonly lists: number; readonly bytes: number; readonly backingBytes: number } {
  const s = store.stats();
  return { lists: s.entries, bytes: s.bytes, backingBytes: s.backingBytes };
}

/** Forget every held body (tests). */
export function clearHeldSitemaps(): void {
  store.clear();
  freshUntil.clear();
}
