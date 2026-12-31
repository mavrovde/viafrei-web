/**
 * What the address of a Land page resolves to, decided before anything renders (Astro lets only a PAGE answer with a redirect):
 *   - the slug (`/de/state/bayern`) → the page;
 *   - another spelling of one (`Bayern`, `by`, `bavaria`, `Thüringen`) → moved to the slug;
 *   - anything else → unknown (the sixteen are fixed);
 *   - the API not answering → untold (`lib/page-answer.ts`).
 */
import type { ApiCache } from "../../api/cache.js";
import type { PageAnswer } from "../../lib/page-answer.js";
import type { Lang } from "../../site/pages.js";
import { stateAddress, statePath } from "../../site/states.js";
import { renderStateIndex } from "./index-page.js";
import { LANDS, stateCodeOf } from "../../shared/lands.js";
import { renderStatePage } from "./page.js";
import { readStateParts, readStateRoads, readStateRow } from "./read.js";

/** The site cache, the cache of the sitemaps' lists, the read deadline, the clock. */
type StateApi = { readonly cache: ApiCache; readonly index?: ApiCache; readonly timeoutMs?: number; readonly now?: () => Date };

/** `html`: the whole page once the card reads answered. */
type StateAnswer = PageAnswer<{ readonly slug: string; readonly code: string; readonly html: Promise<string> }>;

type StateIndexAnswer = { readonly kind: "unavailable" } | { readonly kind: "page"; readonly html: string };

const timeoutOf = (api: StateApi): { readonly timeoutMs?: number } => (api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs });

/**
 * A Land page: its status is decided by the page's own read alone (the Land's motorways); the card reads start beside
 * it and are awaited by the page's body (`StatePage.astro`), after its head and H1 have left.
 */
export async function resolveStatePage(lang: Lang, raw: string, api: StateApi): Promise<StateAnswer> {
  const a = stateAddress(raw);
  if (a.kind === "respell") return { state: "moved", to: statePath(lang, a.slug) };
  const code = a.kind === "none" ? null : stateCodeOf(a.slug);
  if (a.kind === "none" || code === null) return { state: "unknown" };
  const t = timeoutOf(api);
  // the page's own read asks first, so it holds its permit before the card reads queue for theirs
  const roadsP = readStateRoads(api.cache, lang, code, t);
  const parts = readStateParts(api.cache, lang, code, t, api.index, api.now?.());
  const roads = await roadsP;
  if (roads === null) return { state: "untold" };
  const html = parts.then((p) => renderStatePage(lang, code, { roads, ...p }, api.now?.() ?? new Date()));
  // its failure is the page body's to log and show (`streamedBlock`): marked handled until the body awaits it
  html.catch(() => undefined);
  return { state: "current", path: statePath(lang, a.slug), slug: a.slug, code, html, whole: html };
}

/** The index: one read per Land; 503 only when none answers (a Land that does not is its unknown row). */
export async function resolveStateIndex(lang: Lang, api: StateApi): Promise<StateIndexAnswer> {
  const rows = await Promise.all(LANDS.map(({ code }) => readStateRow(api.cache, lang, code, timeoutOf(api))));
  const html = renderStateIndex(lang, rows);
  return html === null ? { kind: "unavailable" } : { kind: "page", html };
}
