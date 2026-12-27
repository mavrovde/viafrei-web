/** The desktop's script: the blocks that stand under the map from 1024 px on, and the way back to the phone's page. */
export const MOVES_JS = `  var held = [];
  function place() {
    // a block moved into a fragment that was swapped since (a road page's map, \`vf:main\`) is held here: it goes into the new one
    held.forEach(function (h) {
      var into = h[0].isConnected ? null : document.querySelector(h[2]);
      if (into) into.append(h[0]);
    });
    (C.move || []).forEach(function (m) {
      var b = document.querySelector(m[0]), into = document.querySelector(m[1]);
      // a block already a child of its target stays; one nested deeper (the home map's slot inside the roads
      // list moved before it) is moved to the end of the target; never into a block of its own
      if (!b || !into || b.parentNode === into || b.contains(into)) return;
      var mark = document.createComment("desk");
      b.before(mark);
      held.push([b, mark, m[1]]);
      into.append(b);
    });
  }
  function back() {
    held.forEach(function (h) { if (h[1].parentNode) h[1].replaceWith(h[0]); });
    held = [];
  }
  function whole() {
    back();
    root.querySelectorAll("[data-desk]").forEach(function (s) { s.removeAttribute("data-desk"); });
    root.querySelectorAll(".desk__cut").forEach(function (r) { r.classList.remove("desk__cut"); });
    root.querySelectorAll(".desk__more").forEach(function (b) { b.remove(); });
    root.querySelectorAll("[data-desk-id]").forEach(function (s) { s.removeAttribute("id"); s.removeAttribute("data-desk-id"); });
    if (ro) ro.disconnect();
    ro = null;
    window.removeEventListener("resize", top);
    document.documentElement.style.removeProperty("--desk-top");
  }`;
