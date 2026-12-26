/** The live map's script, last part: the overlay now, asked again while the page is in view, and at a past hour of today. */
import { LIVE_MAP_REFRESH_MS } from "./rules.js";

export const FRAMES_JS = `function pick(i) {
  if (i >= hours.length) {
    at = null; shown = now;
    status.textContent = "";
    fig.classList.remove("lmap--past");
    paint();
    return;
  }
  at = hours[i][0];
  load(at, 0);
}
function blank(p) { for (var i = 0; i < p.roads.length; i++) if (p.roads[i][1] !== "") return false; return true; }
function load(h, tries) {
  if (h !== null) status.textContent = word("lmap__loading");
  fetch(ROUTE + "?lang=" + C.lang + (h === null ? "" : "&h=" + h), { credentials: "omit", headers: { accept: "application/json" } })
    .then(function (r) {
      if (r.status === 503 && h !== null && tries < 5) {
        setTimeout(function () { if (at === h) load(h, tries + 1); }, 1000);
        return undefined;
      }
      return r.status === 200 ? r.json() : null;
    })
    .then(function (p) {
      if (p === undefined) return;
      if (!p || !p.roads || !p.credits) { if (h !== null && at === h) status.textContent = word("lmap__none"); return; }
      if (h === null) {
        now = p;
        hours = p.hours || [];
        range.max = String(hours.length);
        if (at === null) { range.value = String(hours.length); shown = p; start(); need(); paint(); }
        return;
      }
      if (at !== h) return;
      shown = p;
      status.textContent = blank(p) ? word("lmap__none") : word("lmap__asof").replace("{t}", function () { return p.at; });
      fig.classList.add("lmap--past");
      paint();
    })
    .catch(function () {});
}
load(null, 0);
setInterval(function () { if (at === null && document.visibilityState === "visible") load(null, 0); }, ${String(LIVE_MAP_REFRESH_MS)});
}`;
