/**
 * How a click in the language menu is remembered (viafrei-web#48, #358): the menu's links are the clean addresses the
 * page's hreflang names, so the click itself says nothing a server could tell from any other link of ours (a card's
 * "original in German" leads to the same address). This script, on every page with the header, tells it: a POST to the
 * address chosen, sent beside the navigation (`sendBeacon`), answered with the `vf_lang` cookie (`decideLanguage`).
 *
 * WITHOUT JAVASCRIPT the link leads to the page in the chosen language and every page after it stays in that language;
 * only the memory for a later visit is missing, so a German page opened from outside is again shown in the browser's
 * language first.
 */
const MENU_LINK = ".langs a[hreflang]";

/** The script: one listener for the header's and the footer's menu, for the language the page is in too. */
export const langChoiceScript = (): string =>
  `document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest(${JSON.stringify(MENU_LINK)}):null;` +
  `if(a&&navigator.sendBeacon)navigator.sendBeacon(a.pathname,new Blob(["{}"],{type:"application/json"}))});`;
