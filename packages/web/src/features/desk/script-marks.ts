/** The desktop's script: the map's marks and their rows, lit together, and a row shown when its mark is chosen. */
export const MARKS_JS = `  function map() { return root.querySelector(C.map); }
  // a mark is a link in the map's drawing: to its row ("#id", #1043), or to the page a row of the list also links to
  // (a station's stops, each to its own view) - then the row is the row of the map's own card holding that same link
  function drawn() {
    var m = map();
    return m ? Array.prototype.slice.call(m.querySelectorAll("svg a[href]")) : [];
  }
  function own(row) {
    return Array.prototype.filter.call(row.querySelectorAll("a[href]"), function (x) { return !x.closest("svg"); }).map(function (x) { return x.getAttribute("href"); });
  }
  function marks(id) {
    var row = id ? document.getElementById(id) : null;
    if (!row) return [];
    // a row's own links pair only inside the map's card (a station's stop list beside its drawing)
    var m = map();
    var hs = m && m.contains(row) ? own(row) : [];
    hs.push("#" + id);
    return drawn().filter(function (a) { return hs.indexOf(a.getAttribute("href")) >= 0; });
  }
  function rowOf(a) {
    var h = a.getAttribute("href") || "";
    if (h.charAt(0) === "#") return document.getElementById(h.slice(1));
    var rows = map().querySelectorAll("li[id], tr[id]");
    for (var k = 0; k < rows.length; k++) if (own(rows[k]).indexOf(h) >= 0) return rows[k];
    return null;
  }
  function markOf(t) {
    var a = t.closest("svg a[href]");
    var m = map();
    return a && m && m.contains(a) ? a : null;
  }
  function light(on) {
    root.querySelectorAll(".is-hot").forEach(function (e) { e.classList.remove("is-hot"); });
    if (on) on.forEach(function (e) { e.classList.add("is-hot"); });
  }
  function point(t) {
    if (!mq.matches || !t || !t.closest) return;
    var a = markOf(t);
    if (a) {
      var r = rowOf(a);
      light(r ? [a, r] : [a]);
      return;
    }
    // the row: the nearest element with an id a mark of the map names (a list row, a place's entry, a stop)
    for (var row = t; row && row !== root; row = row.parentElement) {
      if (!row.id) continue;
      var ms = marks(row.id);
      if (ms.length) {
        light([row].concat(ms));
        return;
      }
    }
    light(null);
  }
  function reveal(row) {
    var f = row.closest("[data-desk]");
    if (f && f.getAttribute("data-desk") !== "open") open(f, false);
    for (var d = row.closest("details"); d; d = d.parentElement ? d.parentElement.closest("details") : null) d.open = true;
    // a list's kept rows: a line that only shows them is opened; a pager's would also load the next step and move the
    // focus away from the row the reader chose, so its list shows them and the line stays closed
    for (var e = row; e; e = e.parentElement) {
      var line = e.nextElementSibling;
      if (!line || !line.matches(".pcard__more--rows")) continue;
      if (line.matches(".pager")) e.classList.add("is-shown"); else line.open = true;
    }
    if (hit) hit.classList.remove("is-hit");
    hit = row;
    row.classList.add("is-hit");
  }
  function observe() {
    if (io) io.disconnect();
    if (!window.IntersectionObserver || !mq.matches) return;
    io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        e.target.querySelectorAll("[id]").forEach(function (r) {
          marks(r.id).forEach(function (a) { a.classList.toggle("is-near", e.isIntersecting); });
        });
      });
    }, { rootMargin: "-45% 0px -45% 0px" });
    root.querySelectorAll(".pcard, ol.motorway__junctions").forEach(function (s) { if (s.querySelector("[id]")) io.observe(s); });
  }
  function fromHash() {
    var id = location.hash.slice(1);
    var row = id ? document.getElementById(id) : null;
    if (row && root.contains(row) && row.closest("[data-desk]")) {
      // #1197: the browser has already scrolled to a row it could show, and a second scroll here (centring it) moved
      // the page back. Only a row the collapse kept out of view is scrolled to, once shown, as the browser would have
      var shown = row.checkVisibility ? row.checkVisibility() : row.getClientRects().length > 0;
      reveal(row);
      if (!shown) row.scrollIntoView({ block: "start" });
    }
  }`;
