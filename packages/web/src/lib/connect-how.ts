/**
 * The way to the page's one connect how-to (`lib/connect-note.ts`, `#connect-how`): it stands inside the first note's
 * `<details>`, closed. Chromium opens a closed `<details>` that a link's target stands in; WebKit and older Firefox do
 * not, and the link would lead nowhere visible. So on every page the header's script also runs this: a click on a link
 * to the how-to, a `hashchange` to it, or a page opened at it opens the `<details>` around the target, then scrolls to
 * the target and moves focus there (a keyboard or screen-reader user goes on from the how-to). The address keeps the
 * fragment, so Back leaves it as a followed link would.
 *
 * Self-contained ON PURPOSE (it references only its parameters): its `toString` is minified into
 * `src/generated/inline-scripts.json` as `connecthow` (`scripts/inline-min.ts`).
 */
import { INLINE_SCRIPTS } from "./inline-scripts.js";
import { CONNECT_HOW_ID } from "./connect-note.js";

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- runs in a browser, serialised with `toString`; `w` is the page's window */
export function openConnectHow(w: any, id: string): void {
  const d = w.document;
  const hash = `#${id}`;
  const show = (): void => {
    const el = d.getElementById(id);
    if (!el) return;
    const box = el.closest("details");
    if (box && !box.open) box.open = true;
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    el.scrollIntoView({ block: "start" });
    el.focus({ preventScroll: true });
  };
  d.addEventListener("click", (e: any) => {
    // A click another script already handled, a middle click, or a modified one (a new tab or window) is the browser's.
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const t = e.target;
    const a = t && typeof t.closest === "function" ? t.closest("a[href]") : null;
    if (!a || a.getAttribute("href") !== hash || !d.getElementById(id)) return;
    e.preventDefault();
    if (w.location.hash !== hash) w.history.pushState(null, "", hash);
    show();
  });
  w.addEventListener("hashchange", () => {
    if (w.location.hash === hash) show();
  });
  if (w.location.hash === hash) {
    if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", show);
    else show();
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment */

/** The page's call: the minified `openConnectHow` with the window and the how-to's id. */
export function connectHowScript(): string {
  return `(${INLINE_SCRIPTS.connecthow})(window, ${JSON.stringify(CONNECT_HOW_ID)});`;
}
