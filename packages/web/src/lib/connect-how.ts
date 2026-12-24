/**
 * The way to the page's one connect how-to (`lib/connect-note.ts`, `#connect-how`): it stands inside the first note's
 * `<details>`, closed. Chromium opens a closed `<details>` that a link's target stands in; WebKit and older Firefox do
 * not, and the link would lead nowhere visible. So on every page the header's script also runs this: a click on a link
 * to the how-to, a `hashchange` to it, or a page opened at it opens the `<details>` around the target, then scrolls to
 * the target and moves focus there (a keyboard or screen-reader user goes on from the how-to). The address keeps the
 * fragment, so Back leaves it as a followed link would.
 *
 * A credit line's link to its source's legal entry (`#source-…`, `site/source-anchor.ts`) leads to a closed `<details>`
 * too, on a phone inside the closed source list: a page opened at it, or a `hashchange` to it, opens every `<details>`
 * around the target, itself included, in the same way. A click on such a link is the browser's, which then does one of
 * the two; only a click at the address the page stands at already does neither, and is answered here.
 *
 * Self-contained ON PURPOSE (it references only its parameters): its `toString` is minified into
 * `src/generated/inline-scripts.json` as `connecthow` (`scripts/inline-min.ts`).
 */
import { INLINE_SCRIPTS } from "./inline-scripts.js";
import { CONNECT_HOW_ID } from "./connect-note.js";
import { SOURCE_ANCHOR } from "../site/source-anchor.js";

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- runs in a browser, serialised with `toString`; `w` is the page's window */
export function openConnectHow(w: any, id: string, entries: string): void {
  const d = w.document;
  const hash = `#${id}`;
  const ours = (h: any): boolean => h === hash || String(h).startsWith(`#${entries}`);
  const show = (): void => {
    const el = d.getElementById(w.location.hash.slice(1));
    if (!el) return;
    for (let box = el.closest("details"); box; box = box.parentElement && box.parentElement.closest("details")) if (!box.open) box.open = true;
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    el.scrollIntoView({ block: "start" });
    el.focus({ preventScroll: true });
  };
  d.addEventListener("click", (e: any) => {
    // A click another script already handled, a middle click, or a modified one (a new tab or window) is the browser's.
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const t = e.target;
    const a = t && typeof t.closest === "function" ? t.closest("a[href]") : null;
    if (!a) return;
    if (a.hash && a.hash !== hash && a.href === w.location.href && ours(a.hash)) show();
    if (a.getAttribute("href") !== hash || !d.getElementById(id)) return;
    e.preventDefault();
    if (w.location.hash !== hash) w.history.pushState(null, "", hash);
    show();
  });
  w.addEventListener("hashchange", () => {
    if (ours(w.location.hash)) show();
  });
  if (ours(w.location.hash)) {
    if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", show);
    else show();
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment */

/** The page's call: the minified `openConnectHow` with the window, the how-to's id and the legal entries' prefix. */
export function connectHowScript(): string {
  return `(${INLINE_SCRIPTS.connecthow})(window, ${JSON.stringify(CONNECT_HOW_ID)}, ${JSON.stringify(SOURCE_ANCHOR)});`;
}
