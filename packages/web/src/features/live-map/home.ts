/** The live map on the home: its loader and its fold. */
import { foldWhole, PAGE_HEAD_COPY } from "@viafrei/design";
import { INLINE_SCRIPTS } from "../../lib/inline-scripts.js";
import type { Lang } from "../../site/pages.js";
import { HOME_LIVE_MAP_SLOT, LIVE_MAP_FIGURE_ROUTE, LIVE_MAP_SCRIPT_ROUTE } from "./rules.js";
import { liveMapScriptVersion } from "./script.js";

/**
 * The home's loader (`lmapload`, ~0.5 KB): the home's raw byte budget has no room for the figure and the 10 KB script
 * inline, so a person's browser asks for the figure and then adds the script as a file — the SAME `lmap` script, served
 * by `liveMapScriptFile`. Nothing happens without fetch; a figure that does not arrive leaves the slot empty and hidden.
 */
export const LIVE_MAP_LOADER_JS = `var slot = document.getElementById("${HOME_LIVE_MAP_SLOT}");
// the file it adds carries the page's nonce, as every script of the page does ('strict-dynamic' trusts it either way)
var nonce = document.currentScript ? document.currentScript.nonce : "";
if (!slot || typeof fetch !== "function") return;
fetch("${LIVE_MAP_FIGURE_ROUTE}?lang=" + C.lang, { credentials: "omit", headers: { accept: "text/html" } })
  .then(function (r) { return r.status === 200 ? r.text() : null; })
  .then(function (t) {
    if (!t) return;
    slot.innerHTML = t;
    slot.hidden = false;
    var s = document.createElement("script");
    s.src = "${LIVE_MAP_SCRIPT_ROUTE}?lang=" + C.lang + "&v=" + C.v;
    if (nonce) s.nonce = nonce;
    document.head.appendChild(s);
  })
  .catch(function () {});`;

/** The home's call of the loader. */
export const liveMapLoaderScript = (lang: Lang): string => `(${INLINE_SCRIPTS.lmapload})(${JSON.stringify({ lang, v: liveMapScriptVersion() })});`;

/** The class of the home map's own fold, which the stylesheet opens on a tablet alone. */
const HOME_LIVE_MAP_FOLD = "lmap__homefold";

/**
 * The home's figure folded whole behind its own line ("Karte anzeigen"), its credit lines inside with it and its
 * summary naming their publishers (#1180 AC 5). A phone sees that line under the roads' rows (owner 2026-12-22); from
 * 601 px the fold is open; on the desktop home the map stands behind its line again, because open there it made the
 * middle column 0.3–1.3 screens taller than the place's column.
 */
export function homeMapFold(lang: Lang, figure: string): string {
  // between tags alone, where a quotation mark needs no escape, so the words stay as the texts have them
  const label = PAGE_HEAD_COPY[lang].showCounted.replace("{x}", () => PAGE_HEAD_COPY[lang].map).replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
  return foldWhole(lang, figure, label, HOME_LIVE_MAP_FOLD);
}
