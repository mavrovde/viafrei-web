/**
 * The site's one external stylesheet without blocking the first paint (`layouts/Base.astro`). The first screen's rules
 * are inline (`styles/first-screen.ts`); the whole sheet is linked `media="print"`, which a browser fetches at once
 * but never waits for, and this script applies it to the screen as soon as it has loaded (at once, when it already
 * has). A browser without scripts reads the `<noscript>` link beside it, an ordinary blocking stylesheet.
 */

/** The id of the sheet's link. */
export const SHEET_ID = "vf-sheet";

/** Applies the sheet once it has loaded; runs under the request's nonce like every inline script. */
export const SHEET_SWAP_SCRIPT = `(function(l){if(!l)return;var a=function(){l.media="all"};if(l.sheet)a();else l.addEventListener("load",a)})(document.getElementById("${SHEET_ID}"));`;
