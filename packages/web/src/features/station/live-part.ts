/** The live part of a station page while it is not there: its loading state (#1042). */
import { t } from "../../i18n/index.js";
import type { Lang } from "../../site/pages.js";

/**
 * 2.4.6: the block a page shows when its live part was not ready inside the deadline — its loading state. Without
 * script nothing more will come, so it says the error sentence; the page's script shows the loading sentence instead,
 * asks for the page again and puts the live part in its place (`REFRESH_JS`, `lib/card-refresh.ts`), and after the
 * last try says the error sentence again.
 */
export function stationLiveLoading(lang: Lang): string {
  return `<section class="stlive stpart--loading" id="station-live"><p class="stpage__note" role="status">${escapeText(t(lang, "tile.errorNote"))}</p><p class="stpage__note" hidden>${escapeText(t(lang, "tile.loading"))}</p></section>`;
}

/** Between tags alone, where a quotation mark needs no escape: the block is compared with the page's own words, which keep theirs. */
const escapeText = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
