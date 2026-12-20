/**
 * The `Link` header of a page (owner 2026-12-20): Cloudflare's Early Hints answer a page with a 103 built from the
 * `Link: rel=preload` headers the origin sent for it before, so a page that names its render-critical files gets them
 * fetched while the origin still renders. Only what the first paint needs: the bundled stylesheet `Base.astro`
 * preloads in its head (`locals.preloadSheet`). A lab page type fetches its sheet after the first paint and names
 * nothing; the site has no web font (system fonts only), so no font is named; a fragment, the manifest or any other
 * answer that `Base.astro` did not render has no preload and no header.
 */

/** A same-origin stylesheet address as the bundler writes it (`sheet.css?url`): a path, no scheme, no query. */
const SHEET_PATH = /^\/(?!\/)[\w./-]+\.css$/u;

/** The `Link` value preloading the stylesheet at `href`, or null when there is none or it is no same-origin sheet path. */
export function preloadLink(href: string | null | undefined): string | null {
  if (href === null || href === undefined || !SHEET_PATH.test(href) || href.includes("..")) return null;
  return `<${href}>; rel=preload; as=style`;
}
