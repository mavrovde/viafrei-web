/** The position's traffic light: the lamp of the radius and its reasons. */
import { esc } from "@viafrei/design";
import { berlinWhen } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { saidOr } from "../../blocks/quiet.js";
import { ampelHowLink, ampelSvgHtml } from "../../blocks/motorway-ampel-parts.js";
import { distanceText } from "../../blocks/place-fuel.js";
import type { Lang } from "../../site/pages.js";
import { greenText, lampedNow } from "../situation/lamp.js";
import type { Situation } from "../situation/situation.js";
import { LAMP_CARD, LAMP_WORD, whyWord } from "./ampel.js";
import { AROUND_LIST_MAX, aroundAnchor } from "./around-list.js";
import type { Around, AroundItem, Sense } from "./around.js";
import type { Lamp } from "./conditions.js";

/** One reason of the position's lamp. */
type Reason = {
  readonly lamp: Lamp;
  readonly word: string;
  /** How many reports it groups; null for a source out of sight, which counts no report. */
  readonly count: number | null;
  /** The place in the list of its nearest item, and how far along the road that lies; null for none. */
  readonly nearest: { readonly at: number; readonly metres: number } | null;
};
/** The lamp as it stands now, for the answer is kept for minutes: a closure that has begun since turns it red here too. */
export function aroundLampOf(lang: Lang, a: Around, now: Date, readAt: Date): { readonly lamp: Lamp; readonly reasons: readonly Reason[]; readonly situations: readonly Situation[] } {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const situations = a.items.flatMap((i) => i.situation ?? []);
  const { lamp, lampReasons } = lampedNow({ lamp: a.lamp.lamp, lampReasons: a.lamp.reasons, situations }, now, readAt);
  const reasons = lampReasons
    .filter((x) => x.count > 0)
    .map((x): Reason => {
      if (x.reason === "limited_sight") return { lamp: x.lamp, word: c.sight.word, count: null, nearest: null };
      const at = a.items.findIndex((i) => reasonOf(i) === x.reason);
      const item = a.items[at];
      return { lamp: x.lamp, word: whyWord(lang, x.reason), count: x.count, nearest: item === undefined ? null : { at, metres: item.metres } };
    });
  return { lamp, reasons, situations };
}

/** The reason in the lamp's line: its word, and how far its nearest item lies from the position (the API's `distanceM`, along the road). */
function leadHtml(lang: Lang, x: Reason, dir: Sense | null): string {
  const { pos } = BLOCKS_COPY[lang].mw.ampel;
  const where = x.nearest === null ? "" : x.nearest.metres < 500 ? pos.here : fill(dir === null ? pos.away : pos.ahead, { km: distanceText(lang, x.nearest.metres) });
  return `<strong>${esc(x.word)}</strong>${where === "" ? "" : ` · ${esc(where)}`}`;
}
function reasonHtml(lang: Lang, x: Reason): string {
  const said = `<strong>${esc(x.word)}</strong>${x.count === null ? "" : ` · ${esc(fill(BLOCKS_COPY[lang].mw.ampel.grouped, { n: x.count }))}`}`;
  const listed = x.nearest !== null && x.nearest.at < AROUND_LIST_MAX;
  return `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]}">${listed ? `<a href="#${aroundAnchor(x.nearest.at)}">${said}</a>` : said}</li>`;
}

/** The position's Ampel (`motorway-ampel-around`): the lamp, its reasons grouped by code, the scope line of the radius. */
export function aroundAmpelHtml(lang: Lang, a: Around, dir: Sense | null, now: Date, asOf: Date, readAt: Date, gap: boolean): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const { lamp, reasons, situations } = aroundLampOf(lang, a, now, readAt);
  const w = LAMP_WORD[lamp];
  const first = reasons[0];
  const said = first === undefined ? esc(saidOr(lang, { gap }, fill(greenText(lang, situations, now), { t: berlinWhen(lang, asOf, now) }))) : leadHtml(lang, first, dir);
  const scope = `${fill(dir !== null ? c.scope.aroundDir : c.scope.aroundBoth, { r: a.radiusKm })}${a.onRoad ? "" : ` ${c.scope.offRoad}`}`;
  const why = first === undefined ? "" : `<ol class="ampel__why" id="ampela-why" aria-label="${esc(c.reasonsLabel)}">${reasons.map((x) => reasonHtml(lang, x)).join("")}</ol>`;
  // the light is described by the reasons; without one by the line, which then carries their id
  const text = `<p class="ampel__line" id="${first === undefined ? "ampela-why" : "ampela-line"}"><strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${said}</p><p class="motorway__note ampel__scope">${esc(scope)}</p>${why}`;
  return (
    `<section class="pcard pcard--${LAMP_CARD[lamp]} ampel ampel--${w}" id="motorway-ampel-around" aria-labelledby="ampela-h"><header class="pcard__head"><h2 class="pcard__title ampel__title" id="ampela-h">${esc(fill(c.head, { road: a.road }))}</h2></header>` +
    `<div class="ampel__body">${ampelSvgHtml(lang, w, "ampela", "ampela-why")}<div class="ampel__text">${text}</div></div>${ampelHowLink(lang)}</section>`
  );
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
