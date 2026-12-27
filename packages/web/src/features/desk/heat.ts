/** The home's heat strip: the two "most affected now" lists and the live map in the middle column. */
import { INLINE_SCRIPTS } from "../../lib/inline-scripts.js";
import { HOME_LIVE_MAP_SLOT } from "../live-map/rules.js";
import { DESK_FROM_PX } from "./pages.js";

/**
 * The home's heat strip (#1180): the two "most affected now" lists out of their groups into the middle column, then the
 * national live map's slot, last, because the loader fills it after the first paint (#1183) and above the rail list
 * its closed fold pushed that list ~78 px down. A selector matching nothing moves nothing.
 */
export const HOME_HEAT_MOVES: readonly (readonly [string, string])[] = [
  ["#now-roads > .now__widefold", "#desk-heat"],
  ["#now-rail > .now__widefold", "#desk-heat"],
  [`#${HOME_LIVE_MAP_SLOT}`, "#desk-heat"],
];

/**
 * LCP 1 (owner 2026-12-20): the heat strip's move, written right after "Deutschland jetzt" (`Home.astro`), so it runs as
 * soon as the band is parsed, not at the end of the streamed grid as the desk script does. From 1024 px it moves each
 * block into its place (a comment holds its place in the band) and below it puts them back, at every change of the
 * width; the phone's order is the HTML's. The band waits unseen for its mark (`data-desk-heat`, `site.css`), set on
 * every way out, a throw included; the first row waits for nothing.
 */
export const DESK_HEAT_JS = `function (C) {
  var root = document.querySelector(".desk--home");
  if (!root) return;
  var held = [];
  function place() {
    C.move.forEach(function (m) {
      var b = document.querySelector(m[0]), into = document.querySelector(m[1]);
      if (!b || !into || b.parentNode === into || b.contains(into)) return;
      var mark = document.createComment("desk");
      b.before(mark);
      held.push([b, mark]);
      into.append(b);
    });
  }
  function back() {
    held.forEach(function (h) { if (h[1].parentNode) h[1].replaceWith(h[0]); });
    held = [];
  }
  try {
    if (window.matchMedia) {
      var mq = matchMedia("(min-width: ${String(DESK_FROM_PX)}px)");
      var run = function () { if (mq.matches) place(); else back(); };
      if (mq.addEventListener) mq.addEventListener("change", run);
      run();
    }
  } finally {
    root.setAttribute("data-desk-heat", "");
  }
}`;

/** The home's heat script as the page carries it: the minified function called with its moves. */
export function deskHeatScript(): string {
  return `(${INLINE_SCRIPTS.deskheat})(${JSON.stringify({ move: HOME_HEAT_MOVES }).replace(/</g, "\\u003c")});`;
}
