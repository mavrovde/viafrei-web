/** The live map's script: zoom and pan by the viewBox, never past Germany. */
import { LIVE_MAP_MAX_ZOOM } from "./rules.js";

export const VIEW_JS = `function setView() {
  svg.setAttribute("viewBox", [view.x, view.y, view.w, view.h].map(function (n) { return Math.round(n * 10) / 10; }).join(" "));
  fig.classList.toggle("lmap--zoomed", view.w < W);
  if (saSvg) saSvg.setAttribute("viewBox", svg.getAttribute("viewBox"));
  widths();
}
function clampView() {
  view.w = Math.max(W / ${String(LIVE_MAP_MAX_ZOOM)}, Math.min(W, view.w));
  view.h = view.w * H / W;
  view.x = Math.max(X0 - view.w / 2, Math.min(X0 + W - view.w / 2, view.x));
  view.y = Math.max(Y0 - view.h / 2, Math.min(Y0 + H - view.h / 2, view.y));
}
function zoomAt(f, cx, cy) {
  var nw = Math.max(W / ${String(LIVE_MAP_MAX_ZOOM)}, Math.min(W, view.w / f)), q = nw / view.w;
  view.x = cx - (cx - view.x) * q; view.y = cy - (cy - view.y) * q; view.w = nw;
  clampView(); setView();
}
function centre(f) { zoomAt(f, view.x + view.w / 2, view.y + view.h / 2); }
function reset() { view = { x: X0, y: Y0, w: W, h: H }; setView(); }
function user(px, py) {
  var bx = svg.getBoundingClientRect(), s = Math.min(bx.width / view.w, bx.height / view.h) || 1;
  return { x: view.x + (px - bx.left - (bx.width - view.w * s) / 2) / s, y: view.y + (py - bx.top - (bx.height - view.h * s) / 2) / s, s: s };
}
function pan(dx, dy) { view.x += dx; view.y += dy; clampView(); setView(); }
var pts = {}, last = null, moved = 0;
function gesture() {
  var ids = Object.keys(pts);
  if (ids.length === 0) return null;
  var a = pts[ids[0]];
  if (ids.length === 1) return { x: a.x, y: a.y, d: 0 };
  var c = pts[ids[1]];
  return { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, d: Math.sqrt((a.x - c.x) * (a.x - c.x) + (a.y - c.y) * (a.y - c.y)) };
}`;
