/**
 * The one-shot mark a late place page leaves in the tab's session store right before its one reload by script
 * (`lib/late-reload.ts`): the address it reloads. The page that loads next reads it once and removes it
 * (`takeLateReload`): a page reloaded so is the same visit of the same page, and sends no second page view
 * (`analytics/consent-ui.ts`). Nothing about the reader is in it; it is gone with the tab at the latest.
 *
 * Its own small module, with the event of the late stylesheet: the page's bundled script reads both, and must not carry
 * the server's settings with it (`test/client-scripts.test.ts`).
 */
export const LATE_RELOAD_MARK = "vf.late.now";

/** Dispatched on the document when the hold of `lib/late-sheet.ts` has gone: what stood below it can now take the focus (`consent-ui.ts`). */
export const LATE_SHEET_EVENT = "vf:sheet";

type Store = { getItem(key: string): string | null; removeItem(key: string): void };

/** Whether the page at `address` (path and query) is the late block's reload; the mark is removed either way. */
export function takeLateReload(store: () => Store, address: string): boolean {
  try {
    const s = store();
    const marked = s.getItem(LATE_RELOAD_MARK);
    if (marked === null) return false;
    s.removeItem(LATE_RELOAD_MARK);
    return marked === address;
  } catch {
    return false;
  }
}
