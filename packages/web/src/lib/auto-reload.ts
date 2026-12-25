/**
 * The home's automatic reload (D3, owner 2026-10-03: a fresh page every 20 minutes, `HOME_REFRESH_S`), as a script
 * instead of `<meta http-equiv="refresh">`. A timed meta refresh reloads under a person's hands — a half-typed search,
 * a screen reader mid-sentence — which is what WCAG 2.2.1 and the `meta-refresh` audit (axe, Lighthouse) name. This
 * script keeps the behaviour and drops that:
 *
 *  - the page is reloaded once `afterMs` have passed since it was opened, to `to` — the home's MARKED address
 *    (`?r=auto`, `HOME_REFRESH_URL`), so a marked render asks no provider for anything (`lib/fuel-refresh.ts`) — by
 *    `location.replace`, the history handling a declarative refresh has, so Back does not walk through the reloads;
 *  - not while the person is on the page: focus in a text field (a search, the place bar), any text field holding
 *    something typed (focused or not), or any key, pointer, wheel, touch, focus move or scroll within the last
 *    `idleMs` (a screen reader's browse mode moves focus and scrolls without a key the page sees). The reload then
 *    looks again every `retryMs`, and goes once the person is idle;
 *  - not into a hidden tab: a tab in the background is reloaded when it is shown again, if its time has passed by then.
 *
 * Without a script the page keeps the meta refresh, inside `<noscript>` only (`Base.astro`): a browser running scripts
 * never parses it into the document.
 *
 * Self-contained ON PURPOSE (it references only its parameters): its `toString` is minified into
 * `src/generated/inline-scripts.json` as `reload` (`scripts/inline-min.ts`) and runs alone in the page.
 */
import { INLINE_SCRIPTS } from "./inline-scripts.js";
import { SETTINGS } from "./settings.js";
import { HOME_REFRESH_URL } from "../site/pages.js";

/** A key, pointer, wheel, touch, focus move or scroll within this long means the person is still on the page. */
export const AUTO_RELOAD_IDLE_MS = SETTINGS.autoReloadIdleMs;
/** How often a reload that waits for the person looks again. */
export const AUTO_RELOAD_RETRY_MS = SETTINGS.autoReloadRetryMs;

/**
 * The home's automatic reload, in seconds (D3). Owner 2026-10-03: 20 minutes
 * instead of 60 s, because a timed reload throws screen-reader and keyboard
 * users back to the top (axe meta-refresh, WCAG 2.2.1). Every tile shows its
 * own age between reloads. `e2e/a11y.e2e.ts` excepts meta-refresh on the home
 * ONLY at exactly this value, so a change here is a change to that exception.
 */
export const HOME_REFRESH_S = SETTINGS.homeRefreshS;
/** The meta refresh's `content`, exactly: the delay and the marked address. The a11y exception and the Lighthouse gate pin this value. */
export const HOME_REFRESH_CONTENT = `${String(HOME_REFRESH_S)};url=${HOME_REFRESH_URL}`;

export type AutoReloadConfig = {
  /** Milliseconds after the page was opened. */
  readonly afterMs: number;
  /** The address the reload goes to, relative to the page; null = the page's own address. */
  readonly to: string | null;
  readonly idleMs: number;
  readonly retryMs: number;
};

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return -- runs in a browser, serialised with `toString`; `w` is the page's window */
export function autoReload(w: any, C: AutoReloadConfig): void {
  const d = w.document;
  const now = (): number => w.Date.now();
  const due = now() + C.afterMs;
  let touched = -Infinity;
  let timer: unknown = null;
  const touch = (): void => {
    touched = now();
  };
  for (const n of ["keydown", "pointerdown", "wheel", "touchstart", "input", "focusin", "scroll"]) w.addEventListener(n, touch, { capture: true, passive: true });
  // a field one types text into; a button, box or slider is not one (a click leaves focus there for good)
  const textField = (e: any): boolean => {
    const tag = String(e.tagName).toUpperCase();
    return tag === "TEXTAREA" || (tag === "INPUT" && !/^(?:button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/i.test(String(e.type)));
  };
  // focus in a field, or anything typed into a text field anywhere on the page: a reload would lose it
  const typing = (): boolean => {
    const a = d.activeElement;
    if (a && (a.isContentEditable === true || String(a.tagName).toUpperCase() === "SELECT" || textField(a))) return true;
    for (const e of d.querySelectorAll("input, textarea")) if (textField(e) && e.value !== "") return true;
    return false;
  };
  const check = (): void => {
    timer = null;
    // a hidden tab waits for `visibilitychange`
    if (d.hidden === true) return;
    const left = due - now();
    if (left > 0) timer = w.setTimeout(check, left);
    else if (typing() || now() - touched < C.idleMs) timer = w.setTimeout(check, C.retryMs);
    else if (C.to === null) w.location.reload();
    else w.location.replace(C.to);
  };
  d.addEventListener("visibilitychange", () => {
    if (d.hidden !== true && timer === null) check();
  });
  check();
}
/* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return */

/** The page's script: the minified `autoReload` called with the page's window and its configuration. */
export function autoReloadScript(refreshS: number, to: string | undefined): string {
  const c: AutoReloadConfig = { afterMs: refreshS * 1000, to: to ?? null, idleMs: AUTO_RELOAD_IDLE_MS, retryMs: AUTO_RELOAD_RETRY_MS };
  return `(${INLINE_SCRIPTS.reload})(window, ${JSON.stringify(c).replace(/</g, "\\u003c")});`;
}

/** The `<noscript>` fallback's meta refresh `content`: the delay and, when there is one, the address. */
export function metaRefreshContent(refreshS: number, to: string | undefined): string {
  return to === undefined ? String(refreshS) : `${String(refreshS)};url=${to}`;
}

/**
 * A page's reload, read from its HTML (the Lighthouse gate and the browser suites): its `<noscript>` refresh's
 * content, and whether the reload script is there. Both, or the page no longer reloads as the owner's D3 says.
 */
export function homeReload(html: string): { readonly noscript: string | null; readonly script: boolean } {
  const noscript = /<noscript><meta http-equiv="refresh" content="([^"]+)"><\/noscript>/.exec(html)?.[1] ?? null;
  return { noscript, script: html.includes(`(${INLINE_SCRIPTS.reload})(window, `) };
}
