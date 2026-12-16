/**
 * The whole sheet fetched after the first paint, on a page whose first screen paints on its own inline rules
 * (`styles/first-screen.ts`, `FIRST_SCREEN_CSS_OF`). A stylesheet linked in the page (a `<link>` in the body, or a
 * preload in the head) is found by the browser's preload scanner and fetched at the highest priority, beside the
 * document itself: on a slow line it takes the document's bandwidth before the first paint. Here a script, where the
 * page's head ends, holds back what comes after it (`LATE_SHEET_CSS`: the streamed cards, the footer — what the
 * linked sheet held back before, so nothing paints unstyled), and once the page has painted (the next frame, then a
 * task) appends the sheet's link to the head; when it has loaded, or failed, the hold is removed and the rest shows.
 * Nothing above the hold moves: what appears stands below it. Without scripts, a `<noscript>` link stands in its place.
 */

/** The hold's class: the script writes it as an empty `<i hidden>` right before itself. */
export const LATE_SHEET_HOLD = "vf-hold";

/** Dispatched on the document when the hold has gone: what stood below it can now take the focus (`consent-ui.ts`). */
export const LATE_SHEET_EVENT = "vf:sheet";

/**
 * The inline rule that holds back what follows the hold in the document: its later siblings, and the later siblings
 * of each element holding it. Appended to a lab page type's first-screen rules (`Base.astro`).
 */
export const LATE_SHEET_CSS = `.${LATE_SHEET_HOLD}~*,:has(.${LATE_SHEET_HOLD})~*{display:none!important}`;

/** A sheet's address: the bundle's own path, nothing to escape in an attribute or a script's string. */
const SHEET_HREF = /^\/[\w./-]+\.css$/;

/**
 * The whole sheet's markup where a page links it (`SheetLink`): the late script and its `<noscript>` link on a lab page
 * type, else the plain link.
 */
export function sheetMarkup(href: string, late: boolean, before: readonly string[] = []): string {
  const all = [...before, href];
  for (const h of all) if (!SHEET_HREF.test(h)) throw new Error(`late sheet: not a sheet address: ${h}`);
  const links = all.map((h) => `<link rel="stylesheet" href="${h}">`).join("");
  if (!late) return links;
  return `<script>${lateSheetScript(href, before)}</script><noscript>${links}</noscript>`;
}

/**
 * A station's cards with the sheet's markup after the first card (`#pcard-station-board`, its live board) and before
 * the next: a phone's first screen is the board, and the station's other cards (its lifts, platforms, alerts, the
 * nearby stops and what is around) were laid out before the first paint on the inline rules, the page's slowest style
 * and layout (lab, simulated: Köln Hbf 1 600 elements before the hold, LCP 1 027 ms). Held back, they show with the
 * sheet, below the board; a crawler and a browser without scripts read them as before. `null` when there is no board,
 * or no card after it: the sheet then follows all the cards.
 */
export function sheetAfterBoard(html: string, markup: string): string | null {
  const board = html.indexOf(' id="pcard-station-board"');
  if (board < 0) return null;
  const next = html.indexOf("<article ", board);
  if (next < 0) return null;
  return html.slice(0, next) + markup + html.slice(next);
}

/**
 * The script written where the page's head ends; `href` is the bundled sheet's own address (`sheet.css?url`), `before`
 * a page's own late sheets (the station's, `station-sheet.css?url`), linked ahead of it in this order, as their rules
 * stood ahead of the site's sheet when they were inline. The hold goes when every one has loaded, or failed.
 */
export function lateSheetScript(href: string, before: readonly string[] = []): string {
  const all = [...before, href];
  for (const h of all) if (!SHEET_HREF.test(h)) throw new Error(`late sheet: not a sheet address: ${h}`);
  return (
    `(()=>{const s=document.currentScript,h=document.createElement("i");h.className=${JSON.stringify(LATE_SHEET_HOLD)};h.hidden=true;` +
    `if(s&&s.parentNode)s.parentNode.insertBefore(h,s);const done=()=>{h.remove();document.dispatchEvent(new Event(${JSON.stringify(LATE_SHEET_EVENT)}))};` +
    `const go=()=>{let n=${String(all.length)};const one=()=>{if(--n===0)done()};for(const u of ${JSON.stringify(all)}){const l=document.createElement("link");l.rel="stylesheet";l.href=u;l.onload=one;l.onerror=one;document.head.appendChild(l)}};` +
    `requestAnimationFrame(()=>setTimeout(go,0))})();`
  );
}
