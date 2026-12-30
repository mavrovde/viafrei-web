/** The live map's script, first part: the figure's parts, and the toggles as this browser keeps them. */
import { LIVE_MAP_KEY, LIVE_MAP_ROUTE, MAP_LAYER_ROUTE } from "./rules.js";

export const SETUP_JS = `if (typeof fetch !== "function" || !window.JSON) return;
var figs = document.querySelectorAll("figure.lmap");
for (var f = 0; f < figs.length; f++) if (!figs[f].hasAttribute("data-live")) { figs[f].setAttribute("data-live", ""); init(figs[f]); }
function init(fig) {
var svg = fig.querySelector("svg.motorway-overview__svg"), bar = fig.querySelector(".lmap__bar"), roadsG = fig.querySelector(".lmap__roads"), hotG = fig.querySelector(".lmap__hot");
var tip = fig.querySelector(".lmap__tip"), view0 = fig.querySelector(".lmap__view"), src = fig.querySelector(".motorway__mapsrc"), tpl = fig.querySelector(".lmap__tpl");
var range = bar && bar.querySelector("input[type=range]"), when = fig.querySelector(".lmap__when"), status = fig.querySelector(".lmap__status");
var legends = fig.querySelectorAll(".motorway__legend"), twin = fig.querySelector(".lmap__twin"), sasrc = fig.querySelector(".lmap__sasrc");
if (!svg || !bar || !roadsG || !range || !src || !tpl || !tpl.content || !view0 || !svg.viewBox || !svg.viewBox.baseVal) return;
var keys = fig.querySelector(".lmap__legend > template");
if (keys && keys.content) keys.parentNode.replaceChild(keys.content, keys);
var NS = "http://www.w3.org/2000/svg", KEY = "${LIVE_MAP_KEY}", ROUTE = "${LIVE_MAP_ROUTE}", LAYER = "${MAP_LAYER_ROUTE}";
var vb = svg.viewBox.baseVal, X0 = vb.x, Y0 = vb.y, W = vb.width, H = vb.height, view = { x: X0, y: Y0, w: W, h: H };
var GW = Number(fig.getAttribute("data-gw")) || W, P = fig.id + "-";
var layers = { roads: true, works: true, rail: false, warn: false, sa: false }, now = null, shown = null, hours = [], at = null, timer = 0, live = false;
var geo = { rail: null, kreise: null, dots: null }, asked = { rail: false, kreise: false }, sa = null, saSvg = null;
function word(c) { var e = tpl.content.querySelector("." + c); return e ? e.textContent : ""; }
try {
  var kept = JSON.parse(localStorage.getItem(KEY) || "null");
  if (kept && typeof kept === "object") { layers.roads = kept.r !== 0; layers.works = kept.w !== 0; layers.rail = kept.b === 1; layers.warn = kept.d === 1; layers.sa = kept.s === 1; }
} catch (e) {}
var boxes = bar.querySelectorAll("input[type=checkbox]");
for (var b = 0; b < boxes.length; b++) {
  boxes[b].checked = layers[boxes[b].name] === true;
  boxes[b].addEventListener("click", function (ev) {
    var x = ev.currentTarget;
    layers[x.name] = x.checked;
    try { localStorage.setItem(KEY, JSON.stringify({ r: layers.roads ? 1 : 0, w: layers.works ? 1 : 0, b: layers.rail ? 1 : 0, d: layers.warn ? 1 : 0, s: layers.sa ? 1 : 0 })); } catch (e) {}
    need(); paint();
  });
}`;
