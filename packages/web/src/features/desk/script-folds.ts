/** The desktop's script, first part: the sections and lists that stand folded, each with its button, and what a reader opened. */
import { DESK_FROM_PX } from "./pages.js";

export const FOLDS_JS = `function (C) {
  var root = document.querySelector(".desk");
  if (!root) return;
  // the first run is over: from here the script's own marks hold each section (\`data-desk\`), and the stylesheet's
  // first-paint rules (\`deskFirstPaintCss\`), which closed the folds before it ran, hold nothing more. Set on every way
  // out, a throw included, so a section never stays closed with no button to open it
  function on() { root.setAttribute("data-desk-on", ""); }
  if (!window.matchMedia) return on();
  var mq = matchMedia("(min-width: ${String(DESK_FROM_PX)}px)");
  var hit = null, io = null, ro = null;
  // a generated section id is unique for the page's life, not per run: a run after a swap (\`vf:main\`, \`vf:loaded\`,
  // \`vf:swapped\`) adds sections beside the ones already folded, and two \`desk-s0\` would pair a button with another's section
  var seq = 0;
  // the sections the reader opened, by their authored id: an in-place refresh brings a new element for the same card,
  // which stands open again instead of folding under the reader (a section with no id of its own is folded again)
  var opened = {};
  function count(s) {
    if (s.getAttribute("data-desk") === "capped") return String(s.children.length);
    var n = s.querySelector("data.mwk__n");
    if (n && n.getAttribute("value")) return n.getAttribute("value");
    var lis = s.matches("ol, ul") ? s.children.length : s.querySelectorAll("li, tbody > tr").length;
    return String(lis);
  }
  function button(s) {
    if (!s.id) {
      s.id = "desk-s" + seq++;
      s.setAttribute("data-desk-id", "");
    }
    var b = document.createElement("button");
    b.type = "button";
    b.className = "btn desk__more";
    b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-controls", s.id);
    // a section with no row to count (paragraphs, no list: a station's connections that are only its town) is named by
    // its heading, never "alle 0 anzeigen"
    var n = count(s), h = s.querySelector("h2, h3");
    var name = h ? (h.textContent || "").trim() : "";
    b.textContent = n !== "0" ? C.more.replace("{n}", function () { return n; }) : name !== "" ? C.named.replace("{x}", function () { return name; }) : C.more.split("{n}").join("").replace("  ", " ").trim();
    b.addEventListener("click", function () { open(s, true, b); });
    return b;
  }
  function collapse() {
    if (C.fold) root.querySelectorAll(C.fold).forEach(function (s) {
      if (s.hasAttribute("data-desk")) return;
      // a card with its own fold (#1176, FS-2026-11-06) is closed by it: its summary names every publisher inside (FS3)
      var own = s.querySelectorAll(":scope > details.fold");
      if (own.length) {
        s.setAttribute("data-desk", "native");
        if (wasOpen(s)) open(s, false);
        else own.forEach(function (d) { d.open = false; });
        return;
      }
      var head = s.querySelector(":scope > .pcard__head, :scope > h2, :scope > h3");
      s.setAttribute("data-desk", "folded");
      var b = button(s);
      if (head) head.after(b); else s.prepend(b);
      if (wasOpen(s)) open(s, false, b);
    });
    C.cap.forEach(function (c) {
      root.querySelectorAll(c[0]).forEach(function (l) {
        if (l.hasAttribute("data-desk") || l.children.length <= c[1]) return;
        l.setAttribute("data-desk", "capped");
        for (var k = c[1]; k < l.children.length; k++) l.children[k].classList.add("desk__cut");
        var b = button(l);
        l.after(b);
        if (wasOpen(l)) open(l, false, b);
      });
    });
  }
  function key(s) { return s.id && !s.hasAttribute("data-desk-id") ? s.id : ""; }
  function wasOpen(s) { var k = key(s); return k !== "" && opened[k] === true; }
  function open(s, focus, b) {
    if (!s.hasAttribute("data-desk")) return;
    if (key(s)) opened[key(s)] = true;
    if (s.getAttribute("data-desk") === "native") s.querySelectorAll(":scope > details.fold").forEach(function (d) { d.open = true; });
    s.setAttribute("data-desk", "open");
    s.querySelectorAll(":scope > .desk__cut").forEach(function (r) { r.classList.remove("desk__cut"); });
    if (!b) b = root.querySelector('.desk__more[aria-controls="' + s.id + '"]');
    if (b) {
      b.setAttribute("aria-expanded", "true");
      b.hidden = true;
    }
    if (focus) {
      var h = s.querySelector("h2, h3") || s;
      if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
      h.focus({ preventScroll: true });
    }
  }`;
