/** The position's traffic light: the lamp of the radius and its reasons. */
import { esc } from "@viafrei/design";
import { berlinWhen } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { greenText, lampedNow } from "../../blocks/entry.js";
import { ampelHowHtml, ampelSvgHtml } from "../../blocks/motorway-ampel-parts.js";
import { distanceText } from "../../blocks/place-fuel.js";
import type { Lang } from "../../site/pages.js";
import { AROUND_LIST_MAX, aroundAnchor } from "./around-list.js";
import type { Around, AroundItem, Sense } from "./around.js";

/** The position's Ampel (`motorway-ampel-around`): the lamp, its reasons grouped by code, the scope line of the radius. */
export function aroundAmpelHtml(lang: Lang, a: Around, dir: Sense | null, now: Date, asOf: Date, readAt: Date): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const word = { red: "red", amber: "yellow", green: "green" } as const;
  const card = { red: "attention", amber: "info", green: "clear" } as const;
  const why: Readonly<Record<string, string>> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", weather_warning: "warning" };
  // the answer is kept for minutes: a closure that has begun since turns the lamp red here too
  const situations = a.items.flatMap((i) => (i.situation === null ? [] : [i.situation]));
  const lit = lampedNow({ lamp: a.lamp.lamp, lampReasons: a.lamp.reasons, situations }, now, readAt);
  const w = word[lit.lamp];
  const rows = lit.lampReasons
    .filter((x) => x.count > 0)
    .map((x) => {
      // a source out of sight is no warning, and its count is of sources, not of reports
      if (x.reason === "limited_sight") return { lamp: x.lamp, head: `<strong>${esc(c.sight.word)}</strong>`, html: `<strong>${esc(c.sight.word)}</strong>` };
      const what = `<strong>${esc(c.why[(why[x.reason] ?? "warning") as keyof typeof c.why])}</strong>`;
      const first = a.items.findIndex((i) => reasonOf(i) === x.reason);
      const text = `${what} · ${esc(fill(c.grouped, { n: x.count }))}`;
      // the line says how far the reason's nearest row lies from the position (the API's `distanceM`, along the road)
      const at = a.items[first];
      const pos = at === undefined ? "" : ` · ${esc(at.metres < 500 ? c.pos.here : fill(dir !== null ? c.pos.ahead : c.pos.away, { km: distanceText(lang, at.metres) }))}`;
      return { lamp: x.lamp, head: `${what}${pos}`, html: first >= 0 && first < AROUND_LIST_MAX ? `<a href="#${aroundAnchor(first)}">${text}</a>` : text };
    });
  const line = rows.length === 0 ? `<strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${esc(fill(greenText(lang, situations, now), { t: berlinWhen(lang, asOf, now) }))}` : `<strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${rows[0]?.head ?? ""}`;
  const scope = `${fill(dir !== null ? c.scope.aroundDir : c.scope.aroundBoth, { r: a.radiusKm })}${a.onRoad ? "" : ` ${c.scope.offRoad}`}`;
  const list = rows.length === 0 ? "" : `<ol class="ampel__why" id="ampela-why" aria-label="${esc(c.reasonsLabel)}">${rows.map((x) => `<li class="ampel__reason ampel__reason--${word[x.lamp]}">${x.html}</li>`).join("")}</ol>`;
  const twin = rows.length === 0 ? "ampela-why" : "ampela-line";
  return `<section class="pcard pcard--${card[lit.lamp]} ampel ampel--${w}" id="motorway-ampel-around" aria-labelledby="ampela-h"><header class="pcard__head"><h2 class="pcard__title ampel__title" id="ampela-h">${esc(fill(c.head, { road: a.road }))}</h2></header><div class="ampel__body">${ampelSvgHtml(lang, w, "ampela", "ampela-why")}<div class="ampel__text"><p class="ampel__line" id="${twin}">${line}</p><p class="motorway__note ampel__scope">${esc(scope)}</p>${list}</div></div>${ampelHowHtml(lang)}</section>`;
}

/** The Ampel reason code an item stands for (the conditions' codes), or null. */
function reasonOf(i: AroundItem): string | null {
  if (i.kind === "closure") return i.situation?.closureScope === "ramp" ? "ramp_closed" : "road_closed";
  if (i.kind === "jam") return "jam";
  if (i.kind === "roadworks") return "narrowing";
  if (i.kind === "warning") return "warning";
  if (i.kind === "dwd") return "weather_warning";
  return null;
}
