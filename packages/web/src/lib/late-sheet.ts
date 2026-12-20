/**
 * The whole sheet fetched after the first paint, on a page whose first screen paints on its own inline rules
 * (`styles/first-screen.ts`, `FIRST_SCREEN_CSS_OF`). A stylesheet linked in the page (a `<link>` in the body, or a
 * preload in the head) is found by the browser's preload scanner and fetched at the highest priority, beside the
 * document itself: on a slow line it takes the document's bandwidth before the first paint. Here a script, where the
 * page's head ends, holds back what comes after it (`LATE_SHEET_CSS`: the streamed cards, the footer — what the
 * linked sheet held back before, so nothing paints unstyled), and once the page has painted (the next frame, then a
 * task) appends the sheet's link to the head; when it has loaded, or failed, the hold is removed and the rest shows.
 * Nothing above the hold moves: what appears stands below it. Without scripts, a `<noscript>` link stands in its place.
 * With the sheet it adds the page's scripts below the hold as one file (`lib/late-scripts.ts`), which acts whenever it
 * lands: the hold waits for the sheet alone (a crawler that renders but does not run the file still sees the whole
 * page), but on the page types `WEB_LATE_HOLD_GATE_PAGES` names (none by default since LCP 3, owner 2026-12-20: a
 * station's wait for the file was a phone's 1.9 s render delay at p75, and the desk's folds now stand closed from the
 * first paint, `deskFirstPaintCss`; a station's was named before), where those scripts re-lay
 * out the held cards above the page's first block and showing them first moved it (lab, desktop station: CLS 0.207 in
 * 2 of 8 runs; 0 of 8 gated): there the hold also waits for the file, lifted at once on its error and at the bound
 * below at the latest. robots.txt allows the file (`site/discovery.ts`), so a rendering crawler fetches it. The hold goes at the latest after `WEB_LATE_HOLD_MAX_MS`, loaded or not: a request that
 * stalls without an answer hides nothing for longer. In a tab opened in the background no frame runs, so the files are
 * asked for on a task there, not after a frame.
 *
 * A page loaded with a `#hash` whose target is held back: the browser found nothing to scroll to (the target was not
 * shown), so the target is scrolled to once, as the browser would have (its `scroll-margin-top` keeps it below the
 * header, #1197), when the hold has gone and the scripts' file has run (or failed, or the bound has passed): those
 * scripts lay out what stands above the target (folds, filters), and a landing before them ended above or below it.
 * Only the scroll waits for them, never what is shown. Not if the page has moved already (the browser reached a target
 * above the hold, or the visitor scrolled).
 */

import { lateScriptsSrc } from "./late-scripts.js";
import { SETTINGS } from "./settings.js";

/** The hold goes at the latest this long after the script ran, the sheet loaded or not (`WEB_LATE_HOLD_MAX_MS`). */
export const LATE_HOLD_MAX_MS = SETTINGS.lateHoldMaxMs;

/** The page types whose hold also waits for the late scripts' file, as a sum of `LATE_HOLD_GATE_BITS` (`WEB_LATE_HOLD_GATE_PAGES`). */
export const LATE_HOLD_GATE_PAGES = SETTINGS.lateHoldGatePages;

/** Each late-sheet page type's bit in `WEB_LATE_HOLD_GATE_PAGES` (`styles/first-screen.ts`, `LATE_SHEET_TYPES`). */
export const LATE_HOLD_GATE_BITS: Readonly<Record<string, number>> = { news: 1, state: 2, road: 4, place: 8, motorway: 16, station: 32 };

/** Whether a page type's hold also waits for the late scripts' file, under a given setting (the server's by default). */
export function holdWaitsForScripts(type: string, pages: number = LATE_HOLD_GATE_PAGES): boolean {
  const bit = LATE_HOLD_GATE_BITS[type];
  return bit !== undefined && (pages & bit) !== 0;
}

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
export function sheetMarkup(href: string, late: boolean, gate = false): string {
  if (!SHEET_HREF.test(href)) throw new Error(`late sheet: not a sheet address: ${href}`);
  if (!late) return `<link rel="stylesheet" href="${href}">`;
  return `<script>${lateSheetScript(href, gate)}</script><noscript><link rel="stylesheet" href="${href}"></noscript>`;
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
 * The script written where the page's head ends; `href` is the bundled sheet's own address (`sheet.css?url`); `gate`:
 * the hold also waits for the late scripts' file (`holdWaitsForScripts`).
 */
export function lateSheetScript(href: string, gate = false): string {
  if (!SHEET_HREF.test(href)) throw new Error(`late sheet: not a sheet address: ${href}`);
  return (
    `(()=>{const d=document,s=d.currentScript,h=d.createElement("i");h.className=${JSON.stringify(LATE_SHEET_HOLD)};h.hidden=true;` +
    `if(s&&s.parentNode)s.parentNode.insertBefore(h,s);let gone=false,sheet=false,ran=false,landed=false;` +
    `const land=()=>{if(gone&&ran&&!landed){landed=true;landOnHash()}};` +
    `const lift=()=>{if(gone||!sheet${gate ? "||!ran" : ""})return;gone=true;h.remove();land();d.dispatchEvent(new Event(${JSON.stringify(LATE_SHEET_EVENT)}))};` +
    `const done=()=>{sheet=true;lift()};const ranAll=()=>{ran=true;lift();land()};` +
    `const landOnHash=()=>{let t=null;try{t=location.hash.length>1?d.getElementById(decodeURIComponent(location.hash.slice(1))):null}catch{}` +
    `if(t&&window.scrollY<1&&t.getClientRects().length>0)t.scrollIntoView({block:"start"})};` +
    `setTimeout(()=>{sheet=true;ranAll()},${String(LATE_HOLD_MAX_MS)});const n0=s&&s.nonce||"";` +
    `const go=()=>{const l=document.createElement("link");l.rel="stylesheet";l.href=${JSON.stringify(href)};l.onload=done;l.onerror=done;d.head.appendChild(l);` +
    `const j=d.createElement("script");j.src=${JSON.stringify(lateScriptsSrc())};if(n0)j.nonce=n0;j.onload=ranAll;j.onerror=ranAll;d.head.appendChild(j)};` +
    `if(d.hidden)setTimeout(go,0);else requestAnimationFrame(()=>setTimeout(go,0))})();`
  );
}
