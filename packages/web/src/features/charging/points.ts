/** The table of a site's charge points: plug, power, state. */
import { esc } from "@viafrei/design";
import { berlinWhenDay } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { pagedBody } from "../../lib/card-rows.js";
import type { Lang } from "../../site/pages.js";
import { plugHtml } from "./plugs.js";
import { kwText } from "./power.js";
import { ENERGY_POINTS_SHOWN } from "./rules.js";
import type { Point, Site } from "./site.js";

/** One point's state in words: "free" only for a current `available`, never for an unknown or stale point. */
function pointStateText(lang: Lang, p: Point, now: Date): string {
  const e = BLOCKS_COPY[lang].energy;
  if (p.state === "available") return e.free;
  if (p.state === "occupied") return e.occupied;
  if (p.state === "out_of_order") return e.outOfOrder;
  if (p.state === "stale" && p.at !== null) return fill(e.staleOnly, { t: berlinWhenDay(lang, p.at, now) });
  return BLOCKS_COPY[lang].place.charging.noStatus;
}

/** The page's points table, "+n" past the shown count and the no-live note; "" without a point. */
export function pointsTable(lang: Lang, s: Site, now: Date): string {
  const e = BLOCKS_COPY[lang].energy;
  const rows = s.points.slice(0, ENERGY_POINTS_SHOWN).map((p) => {
    const power = p.maxKw === null ? "–" : kwText(lang, p.maxKw);
    return `<tr><td>${p.plugs.length === 0 ? "–" : p.plugs.map((x) => plugHtml(lang, x)).join(", ")}</td><td class="num">${esc(power)}</td><td class="evpt evpt--${p.state}">${esc(pointStateText(lang, p, now))}</td></tr>`;
  });
  const more = s.points.length > ENERGY_POINTS_SHOWN ? `<p>+${String(s.points.length - ENERGY_POINTS_SHOWN)}</p>` : "";
  if (rows.length === 0) return "";
  const table = pagedBody(lang, rows, "energy-points-rest");
  const noLive = s.points.some((p) => p.published) ? "" : `<p class="energypage__nolive">${esc(e.noLive)}</p>`;
  return (
    `<h2>${esc(e.points)}</h2><div class="fuelst__wrap"><table class="evpts"><thead><tr><th scope="col">${esc(e.plug)}</th><th scope="col">${esc(e.power)}</th><th scope="col">${esc(e.state)}</th></tr></thead>${table.body}</table></div>${table.fold}${more}` +
    noLive
  );
}
