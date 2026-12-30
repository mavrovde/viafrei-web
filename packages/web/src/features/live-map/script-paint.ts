/** The live map's script: a layer's geometry, asked once when first turned on, and the drawing under the toggles. */
export const PAINT_JS = `function idOf(road) { return P + road.replace(/[^A-Za-z0-9]/g, ""); }
function drawn(state, works) {
  if (layers.roads) return state === "" || state === "free" || (state === "roadworks" && !layers.works) ? "line" : state;
  return layers.works && works ? "roadworks" : null;
}
var WIDTH = { line: 2.4, roadworks: 2.4, jam: 4, closure: 4 };
function widths() {
  var k = Math.sqrt(GW / view.w), sts = svg.querySelectorAll(".lmap__st");
  roadsG.setAttribute("stroke-width", String(WIDTH.line / k));
  for (var i = 0; i < sts.length; i++) {
    var s = (sts[i].getAttribute("class") || "").replace(/.*lmap__st--/, "");
    var w = (WIDTH[s] || WIDTH.line) / k;
    sts[i].setAttribute("stroke-width", String(w));
    if (s === "roadworks") sts[i].setAttribute("stroke-dasharray", w * 2 + " " + w * 1.5);
  }
}
function box(n) { for (var i = 0; i < boxes.length; i++) if (boxes[i].name === n) return boxes[i]; return null; }
function need() {
  var sb = box("sa");
  if (sb) sb.disabled = !layers.rail;
  if (layers.rail && !asked.rail) { asked.rail = true; geoLoad("rail"); }
  if (layers.warn && !asked.kreise) { asked.kreise = true; geoLoad("kreise"); }
  if (layers.rail && layers.sa) saLoad(0);
}
function geoLoad(l) {
  fetch(LAYER + "?l=" + l + "&lang=" + C.lang, { credentials: "omit", headers: { accept: "image/svg+xml" } })
    .then(function (r) { return r.status === 200 ? r.text() : null; })
    .then(function (t) {
      if (!t) { asked[l] = false; return; }
      var g = document.createElementNS(NS, "g");
      g.innerHTML = t;
      var el = g.firstElementChild;
      if (!el) return;
      // the figure's own ids, so a second map on the page draws its own dots and Kreise (P: the figure's id)
      var ids = el.querySelectorAll("[id]");
      for (var i = 0; i < ids.length; i++) { ids[i].id = P + ids[i].id; if (W < GW && ids[i].tagName === "circle") ids[i].setAttribute("r", String(Math.round(22 * Math.sqrt(W / GW)) / 10)); }
      geo[l] = el;
      // under the motorways, the Kreise under the rail
      var ref = l === "kreise" && geo.rail ? geo.rail : roadsG;
      roadsG.parentNode.insertBefore(el, ref);
      // the dots above the motorways and after them in the keyboard's order (AC 4), the lines under them
      var dots = l === "rail" ? el.querySelector(".lmap__stations") : null;
      if (dots) { roadsG.parentNode.insertBefore(dots, roadsG.nextSibling); geo.dots = dots; }
      paint();
    })
    .catch(function () { asked[l] = false; });
}
function saLoad(tries) {
  fetch(LAYER + "?l=sa&lang=" + C.lang, { credentials: "omit", headers: { accept: "application/json" } })
    .then(function (r) {
      if (r.status === 503 && tries < 5) { setTimeout(function () { if (layers.sa) saLoad(tries + 1); }, 1000); return undefined; }
      return r.status === 200 ? r.json() : null;
    })
    .then(function (p) { if (p === undefined) return; sa = p && p.stations ? p : null; paint(); })
    .catch(function () {});
}
function li(text, cls) { var e = document.createElement("li"); if (cls) e.className = cls; e.textContent = text; return e; }
function paintSa() {
  var on = layers.rail && layers.sa && sa && geo.rail && sa.stations.length > 0;
  if (!on) { if (saSvg) saSvg.setAttribute("display", "none"); if (sasrc) { sasrc.hidden = true; sasrc.innerHTML = ""; } return; }
  if (!saSvg) {
    saSvg = document.createElementNS(NS, "svg");
    saSvg.setAttribute("class", "lmap__sa");
    saSvg.setAttribute("aria-hidden", "true");
    saSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    view0.insertBefore(saSvg, svg.nextSibling);
  }
  saSvg.removeAttribute("display");
  saSvg.setAttribute("viewBox", svg.getAttribute("viewBox"));
  while (saSvg.firstChild) saSvg.removeChild(saSvg.firstChild);
  var list = document.createElement("ul");
  list.className = "lmap__sa-list";
  for (var i = 0; i < sa.stations.length; i++) {
    var s = sa.stations[i], id = P + "lms-" + s[0].replace(/[^a-z0-9-]/g, "");
    if (!document.getElementById(id)) continue;
    var u = document.createElementNS(NS, "use");
    u.setAttribute("href", "#" + id);
    u.setAttribute("class", "lmap__sa--" + s[1]);
    saSvg.appendChild(u);
    list.appendChild(li(s[2] + " · " + word("lmap__sa" + s[1])));
  }
  if (sasrc) { sasrc.innerHTML = sa.credits; sasrc.appendChild(list); sasrc.hidden = false; }
}
function paintLayers() {
  if (geo.rail) geo.rail.setAttribute("display", layers.rail ? "inline" : "none");
  if (geo.dots) geo.dots.setAttribute("display", layers.rail ? "inline" : "none");
  var ks = shown.kreise, warned = {};
  if (geo.kreise) {
    var ps = geo.kreise.querySelectorAll("path");
    if (layers.warn && ks) for (var k = 0; k < ks.length; k++) warned[P + "lmk-" + ks[k][0]] = ks[k][1];
    for (var q = 0; q < ps.length; q++) { var lv = warned[ps[q].id]; ps[q].setAttribute("class", lv ? "lmap__warn--" + lv : ""); }
  }
  if (twin) {
    while (twin.firstChild) twin.removeChild(twin.firstChild);
    if (layers.warn && ks) for (var t = 0; t < ks.length; t++) twin.appendChild(li(ks[t][2]));
    if (layers.warn && !ks) twin.appendChild(li(word("lmap__warnpast")));
    if (layers.warn && ks && typeof shown.warnAt === "string") twin.appendChild(li(word("lmap__asof").replace("{t}", function () { return shown.warnAt; })));
    twin.hidden = !twin.firstChild;
  }
  var lgs = fig.querySelectorAll(".lmap__lg");
  for (var g = 0; g < lgs.length; g++) {
    var c = lgs[g].className;
    lgs[g].hidden = !(c.indexOf("--rail") > 0 ? layers.rail && geo.rail : c.indexOf("--warn") > 0 ? layers.warn && ks && ks.length > 0 : layers.rail && layers.sa && sa && sa.stations.length > 0);
  }
  paintSa();
}
function paint() {
  if (!shown) return;
  var old = svg.querySelectorAll(".lmap__st");
  for (var i = old.length - 1; i >= 0; i--) old[i].parentNode.removeChild(old[i]);
  if (hotG) hotG.setAttribute("display", "none");
  roadsG.setAttribute("visibility", layers.roads ? "visible" : "hidden");
  var groups = { roadworks: [], jam: [], closure: [] }, label = {};
  for (var j = 0; j < shown.roads.length; j++) {
    var r = shown.roads[j], d = drawn(r[1], r[2] === 1);
    label[idOf(r[0])] = r[3];
    if (d && d !== "line") groups[d].push(r[0]);
  }
  var order = ["roadworks", "jam", "closure"];
  for (var o = 0; o < order.length; o++) {
    var g = document.createElementNS(NS, "g");
    g.setAttribute("class", "lmap__st lmap__st--" + order[o]);
    for (var u = 0; u < groups[order[o]].length; u++) {
      var use = document.createElementNS(NS, "use");
      use.setAttribute("href", "#" + idOf(groups[order[o]][u]));
      g.appendChild(use);
    }
    roadsG.parentNode.appendChild(g);
  }
  var links = roadsG.querySelectorAll("a");
  for (var l = 0; l < links.length; l++) {
    var p = links[l].querySelector("path"), name = p ? label[p.id] : null;
    if (name) links[l].setAttribute("aria-label", name);
    if (layers.roads) links[l].removeAttribute("tabindex"); else links[l].setAttribute("tabindex", "-1");
  }
  // a layer whose geometry is not in yet draws nothing, so its lines wait for it (M32/R3)
  var key = (layers.roads ? "1" : "0") + (layers.works ? "1" : "0") + (layers.rail && geo.rail ? "1" : "0") + (layers.warn && geo.kreise ? "1" : "0");
  // written when it changes alone: the line of sources a reader opened stays open
  var said = shown.credits[key] || "";
  if (src.vfSaid !== said) { src.vfSaid = said; src.innerHTML = said; }
  paintLayers();
  widths();
}`;
