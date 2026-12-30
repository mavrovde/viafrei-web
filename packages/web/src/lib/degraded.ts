/**
 * #1205: what an address answers while nobody can tell its page (`untoldAnswer`, `lib/page-answer.ts`: the read it cannot
 * do without was refused, late or failed). The code is 503 for everybody (owner 2026-12-28; a person's was 200 before):
 *
 *  - A PERSON gets a small page in their language saying the page is on its way, `no-store`, `noindex`, that
 *    asks for itself again — after 5 s, then 10, 20, 40, and every 60 s from then on (`degradedRefreshS`, counted in
 *    the `vf_wait` query of the address it reloads), so a page that stays unavailable does not add load every 5 s.
 *    A `<meta refresh>`, no script, so no CSP nonce and nothing stored.
 *  - A CLIENT THAT IS NOT A PERSON gets the bare 503: "come back, keep what you indexed". Not a person
 *    (#1205 review): any class of `requestAgentClass` (`overload/verified-class.ts`).
 *    Verified search engines and AI assistants are kept off this path by capacity (#1205, #1290), and a
 *    verified crawler's 503 is then answered by the middleware with the copy a verified crawler was last served (`page-held.ts`, #1205
 *    review S3) — the 503 reaches it only when nothing is held, counted apart as `verified_refused`.
 *
 * Either way the answer carries `X-VF-Degraded: 1` and the middleware logs it: a person's as `page_loading`, a figure of
 * its own beside the other server errors, anybody else's as `route_5xx` (owner 2026-11-08: never hide a problem).
 */
import { t } from "../i18n/index.js";
import { currentAgentClass } from "./agent-class.js";
import { requestAgentClass } from "../overload/verified-class.js";
import type { Lang } from "../site/pages.js";
import { SETTINGS } from "./settings.js";
import { esc } from "@viafrei/design";

export const DEGRADED_HEADER = "x-vf-degraded";
/** The query the person's degraded page counts its reloads in. */
export const DEGRADED_WAIT_PARAM = "vf_wait";
/** The first wait, and the ceiling the doubling stops at. */
export const DEGRADED_REFRESH_S = SETTINGS.degradedRefreshS;
export const DEGRADED_REFRESH_MAX_S = SETTINGS.degradedRefreshMaxS;

/**
 * #1205 review N5: the reload SUCCEEDED once the real page renders at `?vf_wait=N`, so that page takes the counter out
 * of its own address (`history.replaceState`, no reload, no request): a bookmark, a shared link or the next reload is
 * the page's own address again, and the backoff starts from 5 s if the page is ever unavailable again. Rendered by the
 * layout only when the request carries the counter. The canonical never carries it either way: it is built from the
 * page's path alone (`layouts/Base.astro`).
 */
export const DROP_WAIT_SCRIPT = `(function(){var u=new URL(location.href);if(!u.searchParams.has("${DEGRADED_WAIT_PARAM}"))return;u.searchParams.delete("${DEGRADED_WAIT_PARAM}");history.replaceState(history.state,"",u.pathname+u.search+u.hash)})();`;

const step = (n: number): number => (Number.isInteger(n) && n > 0 ? Math.min(n, 8) : 0);

/** The wait before reload number `n` (0 first): 5, 10, 20, 40, then 60 s for good. */
export function degradedRefreshS(n: number): number {
  return Math.min(DEGRADED_REFRESH_S * 2 ** step(n), DEGRADED_REFRESH_MAX_S);
}

/** Whether this request is NOT a person's: the class it runs under, or its headers' own. */
export const notAPerson = (headers: Pick<Headers, "get">): boolean => (currentAgentClass() ?? requestAgentClass(headers)) !== null;

/** Whether what is asked for goes to somebody who keeps or judges the answer: not a person, by the request, or where none is given by the class it runs under. */
export const keptByReader = (request: { readonly headers: Pick<Headers, "get"> } | undefined): boolean => (request === undefined ? currentAgentClass() !== null : notAPerson(request.headers));

/** The degraded page's HTML: one heading, one sentence, a link home; it reloads `url` with its wait counter raised, after `atLeastS` seconds at the earliest. */
export function degradedPage(lang: Lang, url: URL, atLeastS = 0): string {
  const n = step(Number(url.searchParams.get(DEGRADED_WAIT_PARAM) ?? "0"));
  const next = new URL(url);
  next.searchParams.set(DEGRADED_WAIT_PARAM, String(n + 1));
  return (
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="robots" content="noindex"><meta http-equiv="refresh" content="${String(Math.max(degradedRefreshS(n), atLeastS))};url=${esc(`${next.pathname}${next.search}`)}"><title>ViaFrei</title></head>` +
    `<body><main><h1>${esc(t(lang, "tile.loading"))}</h1><p>${esc(t(lang, "tile.loadingNote"))}</p>` +
    `<p><a href="/${lang}">ViaFrei</a></p></main></body></html>`
  );
}
