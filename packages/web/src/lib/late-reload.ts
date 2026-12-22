/**
 * A place page whose cards did not arrive within the page's wait (owner 2026-12-22): the page says so and loads itself
 * again ONCE, so the server composes the whole page from what its reads kept meanwhile. The page's filler does not
 * fill a place page any more: the cards it put in were not the page (`components/PlaceBlock.astro` and
 * `PlaceLate.astro` decide from the cards which scripts the page carries, its topic bar, its first block under the
 * H1, its next step and its icons; a filled placeholder had none of them. Prod 2026-12-22: three place pages in four
 * ended so).
 *
 *  - the block (`lateCardsHtml`): the loading sentence, a link to load the page again (hidden while the script waits),
 *    and the same link inside `<noscript>` for a reader without script;
 *  - only cards whose reads were STILL RUNNING when the page stopped waiting are worth a reload. Cards the API or the
 *    site's own limiter REFUSED (a 429, a 503, no permit) and cards whose reads had already FAILED or run out are not
 *    asked again by a reload: a slow or refusing API would get up to twice the pages and reads. Their block says at
 *    once that the cards could not be loaded and shows the link; the script leaves it alone;
 *  - when the reload goes: after every read of the first page has ended. A read's deadline is the page's budget
 *    (`WEB_PLACE_PAGE_BUDGET_MS` from the request's start); the page stops waiting `WEB_PLACE_PAGE_CARDS_MS` in, so a
 *    read has at most the difference left, and `WEB_PLACE_LATE_RELOAD_MS` may not be under it (`lib/settings.ts`,
 *    refused at start). By the reload a running read has answered, and its answer is kept, or it has timed out;
 *  - never under a reader's hands: once the reader has moved focus to anything, scrolled, or pressed a key or a
 *    pointer, the script does not reload; it shows the link;
 *  - the script (`lateReload`): after `afterMs` it reloads the page, once. A reload is marked in the tab's session
 *    store under the page's address; a page that is late again within `floorMs` of that mark is not reloaded by the
 *    script: it says the cards could not be loaded and shows the link. So is a page whose store cannot be written (no
 *    mark, no reload: never a loop), and one whose reader is typing in a field when the time comes. A hidden tab is
 *    reloaded when it is shown.
 *
 * A reload finds the cards when their reads answered after the page stopped waiting: a read runs to its own deadline
 * (the API's two seconds), past the page's wait, and its answer is kept (`api/cache.ts`).
 *
 * Self-contained ON PURPOSE (it references only its parameters): its `toString` is minified into
 * `src/generated/inline-scripts.json` as `late` (`scripts/inline-min.ts`) and runs alone in the page.
 */
import { esc } from "@viafrei/design";
import { t } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import { loadingFrame } from "./fill.js";
import { INLINE_SCRIPTS } from "./inline-scripts.js";
import { LATE_RELOAD_MARK } from "./late-mark.js";
import { SETTINGS } from "./settings.js";

/** How long after the late page was parsed its one reload goes. */
export const PLACE_LATE_RELOAD_MS = SETTINGS.placeLateReloadMs;
/** A page late again within this long of its reload is not reloaded by the script again. */
export const PLACE_LATE_RELOAD_FLOOR_MS = SETTINGS.placeLateReloadFloorMs;
/** The late block's id: what the script looks for; a page with its cards has none. */
export const PLACE_LATE_ID = "place-late";

/** Why a place page ended with the late block: its cards' reads were still running (`late`), were refused, or had failed or run out. */
export type LateReason = "late" | "refused" | "failed";

export type LateReloadConfig = { readonly afterMs: number; readonly floorMs: number; readonly id: string; /** the one-shot mark the reloaded page reads (`lib/late-mark.ts`) */ readonly mark: string };

/**
 * The late cards' block. `late`: the loading sentence, the link to load the page again (hidden for the script's wait),
 * and that link for a reader without script. `refused` and `failed`: the sentence that the cards could not be loaded
 * and the link, for everyone, at once; no reload by script. The sentence is a status (`role="status"`): what the
 * script changes in it is announced.
 */
export function lateCardsHtml(lang: Lang, path: string, reason: LateReason = "late"): string {
  const link = `<a href="${esc(path)}">${esc(t(lang, "place.reloadCards"))}</a>`;
  if (reason !== "late") return `<div class="place-fill place-fill--loading is-error" id="${PLACE_LATE_ID}" data-vf-late="${reason}"><p class="place-fill__note" role="status">${esc(t(lang, "place.failed"))}</p><p class="place-fill__note">${link}</p></div>`;
  return loadingFrame(
    PLACE_LATE_ID,
    t(lang, "place.failed"),
    `<p class="place-fill__note" role="status">${esc(t(lang, "place.loadingCards"))}</p><p class="place-fill__note" hidden>${link}</p><noscript><p class="place-fill__note">${link}</p></noscript>`,
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- runs in a browser, tested against a fake one; `any` is the browser's own objects */
export function lateReload(w: any, C: LateReloadConfig): void {
  const d = w.document;
  const el = d.getElementById(C.id);
  // no late block, or one whose cards were refused or had failed (it says so itself): nothing is reloaded
  if (!el || el.getAttribute("data-vf-late") !== null) return;
  // no reload (any more): the block says the cards could not be loaded and shows the link to load the page again
  const again = (): void => {
    // the frame, no longer loading: its error state (the loading class is the placeholder's own to print, `lib/fill.ts`)
    el.className = "place-fill place-fill--loading is-error";
    el.setAttribute("aria-busy", "false");
    const notes = el.querySelectorAll("p.place-fill__note");
    if (notes[0]) notes[0].textContent = el.getAttribute("data-vf-failtext") ?? "";
    if (notes[1]) notes[1].removeAttribute("hidden");
  };
  const address = String(w.location.pathname) + String(w.location.search);
  const key = "vf.late:" + address;
  const now = Number(w.Date.now());
  try {
    const last = Number(w.sessionStorage.getItem(key));
    if (last > 0 && now - last < C.floorMs) return again();
    // the mark first: a page that cannot keep it is never reloaded by the script
    w.sessionStorage.setItem(key, String(now));
    if (Number(w.sessionStorage.getItem(key)) !== now) return again();
  } catch {
    return again();
  }
  // the reader's hands: focus moved to anything, a scroll, a key or a pointer since the page was parsed; a reload would
  // take the page from under them (and a screen reader's place in it)
  let touched = false;
  const touch = (): void => {
    touched = true;
  };
  for (const n of ["focusin", "scroll", "keydown", "pointerdown", "touchstart", "wheel"]) w.addEventListener(n, touch, { capture: true, passive: true });
  const engaged = (): boolean => {
    const a = d.activeElement;
    // a scroll made before this script listened left no event: the page not at its top says so
    return touched || Number(w.scrollY) > 0 || (a !== null && a !== undefined && a !== d.body && a !== d.documentElement);
  };
  let waits = false;
  const go = (): void => {
    if (d.hidden === true) {
      waits = true;
      return;
    }
    if (engaged()) return again();
    // the page that loads next is this visit still: it reads the mark once and sends no second page view
    try {
      w.sessionStorage.setItem(C.mark, address);
    } catch {
      /* no mark: the reload is counted as a view, nothing else changes */
    }
    w.location.reload();
  };
  d.addEventListener("visibilitychange", () => {
    if (waits && d.hidden !== true) {
      waits = false;
      go();
    }
  });
  w.setTimeout(go, C.afterMs);
}
/* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment */

/** The page's script: the minified `lateReload` called with the page's window and the settings. */
export function lateReloadScript(): string {
  const c: LateReloadConfig = { afterMs: PLACE_LATE_RELOAD_MS, floorMs: PLACE_LATE_RELOAD_FLOOR_MS, id: PLACE_LATE_ID, mark: LATE_RELOAD_MARK };
  return `(${INLINE_SCRIPTS.late})(window, ${JSON.stringify(c)});`;
}
