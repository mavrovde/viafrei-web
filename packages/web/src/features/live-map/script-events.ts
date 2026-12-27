/** The live map's script: what a person does on the map (pointer, wheel, keys, buttons, slider), and the name of a line in a tip. */
export const EVENTS_JS = `function start() {
  if (live) return;
  live = true;
  bar.hidden = false;
  fig.classList.add("lmap--live");
  svg.setAttribute("tabindex", "0");
  if (legends.length > 1) { legends[0].hidden = true; legends[1].hidden = false; }
  bar.querySelector("button[name=in]").addEventListener("click", function () { centre(1.6); });
  bar.querySelector("button[name=out]").addEventListener("click", function () { centre(1 / 1.6); });
  bar.querySelector("button[name=reset]").addEventListener("click", reset);
  svg.addEventListener("wheel", function (e) {
    if (!e.ctrlKey && view.w >= W && !fig.contains(document.activeElement)) return;
    e.preventDefault();
    var p = user(e.clientX, e.clientY);
    zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
  }, { passive: false });
  svg.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    moved = 0; last = gesture();
  });
  svg.addEventListener("pointermove", function (e) {
    var p = pts[e.pointerId];
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    var g = gesture();
    if (!last || !g) { last = g; return; }
    if (g.d && last.d) { var c = user(g.x, g.y); zoomAt(g.d / last.d, c.x, c.y); }
    moved += Math.abs(g.x - last.x) + Math.abs(g.y - last.y) + Math.abs(g.d - last.d);
    if (moved > 4 && svg.setPointerCapture && !svg.hasPointerCapture(e.pointerId)) { try { svg.setPointerCapture(e.pointerId); } catch (x) {} }
    var s = user(0, 0).s;
    pan(-(g.x - last.x) / s, -(g.y - last.y) / s);
    last = g;
    e.preventDefault();
  });
  function up(e) { delete pts[e.pointerId]; last = gesture(); }
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", up);
  svg.addEventListener("click", function (e) { if (moved > 4) { e.preventDefault(); e.stopPropagation(); } moved = 0; }, true);
  svg.addEventListener("keydown", function (e) {
    var k = e.key, step = view.w * 0.1;
    if (k === "+" || k === "=") centre(1.6);
    else if (k === "-" || k === "_") centre(1 / 1.6);
    else if (k === "0") reset();
    else if (k === "ArrowLeft") pan(-step, 0);
    else if (k === "ArrowRight") pan(step, 0);
    else if (k === "ArrowUp") pan(0, -step);
    else if (k === "ArrowDown") pan(0, step);
    else return;
    e.preventDefault();
  });
  function showTip(a, x, y) {
    var t = a && a.getAttribute("aria-label");
    if (!t || !tip) return;
    var bx = view0.getBoundingClientRect();
    tip.textContent = t;
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(bx.width - tip.offsetWidth, x - bx.left + 12)) + "px";
    tip.style.top = Math.max(0, y - bx.top - tip.offsetHeight - 8) + "px";
  }
  function hideTip() { if (tip) tip.hidden = true; }
  function linkOf(t) { return t && t.closest ? t.closest("a") : null; }
  roadsG.addEventListener("pointerover", function (e) { if (e.pointerType === "mouse") showTip(linkOf(e.target), e.clientX, e.clientY); });
  roadsG.addEventListener("pointerout", hideTip);
  // on the svg, not the group: Chromium makes an SVG element with focus listeners a tab stop of its own
  svg.addEventListener("focusin", function (e) { var a = linkOf(e.target); if (!a) return; var r = a.getBoundingClientRect(); showTip(a, r.left + r.width / 2, r.top + r.height / 2); });
  svg.addEventListener("focusout", hideTip);
  range.addEventListener("input", function () {
    var i = Number(range.value);
    when.textContent = i >= hours.length ? word("lmap__now") : hours[i][1];
    clearTimeout(timer);
    timer = setTimeout(function () { pick(i); }, 200);
  });
}`;
