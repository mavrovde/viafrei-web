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
import { SETTINGS } from "./settings.js";

/** How long after the late page was parsed its one reload goes. */
export const PLACE_LATE_RELOAD_MS = SETTINGS.placeLateReloadMs;
/** A page late again within this long of its reload is not reloaded by the script again. */
export const PLACE_LATE_RELOAD_FLOOR_MS = SETTINGS.placeLateReloadFloorMs;
/** The late block's id: what the script looks for; a page with its cards has none. */
export const PLACE_LATE_ID = "place-late";

export type LateReloadConfig = { readonly afterMs: number; readonly floorMs: number; readonly id: string };

/** The late cards' block: the loading sentence, the link to load the page again, and that link for a reader without script. */
export function lateCardsHtml(lang: Lang, path: string): string {
  const link = `<a href="${esc(path)}">${esc(t(lang, "place.reloadCards"))}</a>`;
  return loadingFrame(
    PLACE_LATE_ID,
    t(lang, "place.failed"),
    `<p class="place-fill__note">${esc(t(lang, "place.loadingCards"))}</p><p class="place-fill__note" hidden>${link}</p><noscript><p class="place-fill__note">${link}</p></noscript>`,
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment -- runs in a browser, tested against a fake one; `any` is the browser's own objects */
export function lateReload(w: any, C: LateReloadConfig): void {
  const d = w.document;
  const el = d.getElementById(C.id);
  if (!el) return;
  // no reload (any more): the block says the cards could not be loaded and shows the link to load the page again
  const again = (): void => {
    // the frame, no longer loading: its error state (the loading class is the placeholder's own to print, `lib/fill.ts`)
    el.className = "place-fill place-fill--loading is-error";
    el.setAttribute("aria-busy", "false");
    const notes = el.querySelectorAll("p.place-fill__note");
    if (notes[0]) notes[0].textContent = el.getAttribute("data-vf-failtext") ?? "";
    if (notes[1]) notes[1].removeAttribute("hidden");
  };
  const key = "vf.late:" + String(w.location.pathname) + String(w.location.search);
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
  // a field one types text into, focused or holding something typed: a reload would lose it
  const typing = (): boolean => {
    const a = d.activeElement;
    const tag = a ? String(a.tagName).toUpperCase() : "";
    return tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && !/^(?:button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/i.test(String(a.type))) || (a ? a.isContentEditable === true : false);
  };
  let waits = false;
  const go = (): void => {
    if (d.hidden === true) {
      waits = true;
      return;
    }
    if (typing()) return again();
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
  const c: LateReloadConfig = { afterMs: PLACE_LATE_RELOAD_MS, floorMs: PLACE_LATE_RELOAD_FLOOR_MS, id: PLACE_LATE_ID };
  return `(${INLINE_SCRIPTS.late})(window, ${JSON.stringify(c)});`;
}
