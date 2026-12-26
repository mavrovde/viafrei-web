/** The desktop's script, last part: the header's height, and the first run and every later one. */
export const RUN_JS = `  function setTop(px) { document.documentElement.style.setProperty("--desk-top", Math.ceil(px) + "px"); }
  function top() {
    var h = document.querySelector(".site-head");
    if (h) setTop(h.getBoundingClientRect().height);
  }
  // the observer's answer carries the box: no read of the layout at all (an older engine without it: read, after layout)
  function seen(es) {
    var b = es && es[0] && es[0].borderBoxSize;
    if (b && b[0]) setTop(b[0].blockSize); else top();
  }
  // the sticky header changes height without a resize (the place bar opened, a line wrapping): the map and the connect
  // column read its height again whenever it does, so they never slide under it. The first height comes the same way,
  // after the browser's layout, never read here while the page is still being parsed.
  function follow() {
    var h = document.querySelector(".site-head");
    if (ro || !h) return;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(seen);
      ro.observe(h);
    } else {
      window.addEventListener("resize", top, { passive: true });
      window.requestAnimationFrame(top);
    }
  }
  function run() {
    if (mq.matches) {
      follow();
      place();
      collapse();
      fromHash();
    } else whole();
    observe();
  }
  root.addEventListener("pointerover", function (e) { point(e.target); });
  root.addEventListener("focusin", function (e) { point(e.target); });
  root.addEventListener("pointerleave", function () { light(null); });
  root.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? markOf(e.target) : null;
    var row = a && rowOf(a);
    if (row && mq.matches) reveal(row);
  });
  window.addEventListener("hashchange", function () { if (mq.matches) fromHash(); });
  if (mq.addEventListener) mq.addEventListener("change", run);
  // a swap of the page's main fragment (a road page) or of the place's cards (the island, the home) is collapsed again,
  // and so are a place page's cards that arrived late through the filler (\`vf:filled\`)
  ["vf:main", "vf:loaded", "vf:swapped", "vf:filled"].forEach(function (n) { document.addEventListener(n, run); });
  try {
    run();
  } finally {
    on();
  }
}`;
