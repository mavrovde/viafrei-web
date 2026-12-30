/**
 * The ETag of a page, and the 304 that answers it (viafrei-web#358): a search engine asks for a page it has again with
 * the page's ETag, and is told in a few bytes that nothing changed.
 *
 * Which pages: every page that may be kept. A page of live data says `no-store`, changes with every minute (its state,
 * its times) and leaves as it is written, before its last read; it has none. For whom: a verified crawler. The tag has to
 * be known before the first byte, so the whole page is waited for, which a person never is made to do.
 *
 * The content policy stays whole. Every render has its own nonce, in its policy and on its elements, so the tag is made
 * of the page without it, and is a weak one: the same page, not the same bytes. A 304 lays its headers over those kept
 * with the page (RFC 9111, 4.3.4), and a policy with a new nonce would shut out the scripts and styles kept with the old
 * one. So the 304 names no policy at all: the kept page keeps the one it came with.
 */
import { createHash } from "node:crypto";

/** The headers a 304 carries, where the page has them (RFC 9110, 15.4.5); never the policy. */
const ON_304 = ["Cache-Control", "Vary"] as const;

const etagOf = (html: string, nonce: string): string => `W/"${createHash("sha256").update(html.replaceAll(nonce, "")).digest("base64url").slice(0, 27)}"`;

const opaque = (tag: string): string => tag.trim().replace(/^W\//u, "");
/** Whether `If-None-Match` names the tag, compared weakly. */
const names = (asked: string | null, etag: string): boolean => asked !== null && (asked.trim() === "*" || asked.split(",").some((t) => opaque(t) === opaque(etag)));

/** Whether this answer gets a tag: a page as it is, for a verified crawler, that may be kept. */
export function hasEtag(a: { readonly method: string; readonly cls: string | null; readonly status: number; readonly headers: Headers }): boolean {
  return a.method === "GET" && a.cls === "search" && a.status === 200 && !/\bno-store\b/u.test(a.headers.get("cache-control") ?? "");
}

/** `page` read whole, with its tag, or the 304 to a request that has it. `whole`: its render reached its end. */
export async function withEtag(page: Response, asked: string | null, nonce: string, whole: () => boolean): Promise<Response> {
  const html = await page.text();
  const headers = new Headers(page.headers);
  if (!whole()) return new Response(html, { status: page.status, headers });
  const etag = etagOf(html, nonce);
  if (!names(asked, etag)) {
    headers.set("ETag", etag);
    return new Response(html, { status: page.status, headers });
  }
  const few = new Headers({ ETag: etag });
  for (const name of ON_304) {
    const v = headers.get(name);
    if (v !== null) few.set(name, v);
  }
  return new Response(null, { status: 304, headers: few });
}
