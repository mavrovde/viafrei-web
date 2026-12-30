/** The live map's controls and legend, `hidden` until the script shows them. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";

/** The rule yellow and red follow in the delay layer, as its legend says it: the platform's for rail. */
const RAIL_AMPEL_FIGURES = { minTrips: 3, lateOverMin: 5, redCancelledPct: 20, redLatePct: 40, yellowLatePct: 10 } as const;

/** The delay layer's legend, plain text. */
function delayLegendOf(lang: Lang): { readonly late: string; readonly bad: string; readonly share: string } {
  const t = BLOCKS_COPY[lang].lmap;
  const r = RAIL_AMPEL_FIGURES;
  return {
    late: fill(t.saLateKey, { latePct: r.yellowLatePct, min: r.lateOverMin }),
    bad: fill(t.saBadKey, { cancelledPct: r.redCancelledPct, redLatePct: r.redLatePct, min: r.lateOverMin }),
    share: fill(t.saShareKey, { n: r.minTrips }),
  };
}

/** The toggles, the zoom and the time slider; the words the script needs ride in a `<template>`. */
export function liveBarHtml(lang: Lang): string {
  const t = BLOCKS_COPY[lang].lmap;
  const sa = delayLegendOf(lang);
  const box = (name: string, word: string, more = "", cls = ""): string => `<label${cls}><input type="checkbox" name="${name}"${more}> ${esc(word)}</label>`;
  const button = (name: string, sign: string, label = ""): string => `<button type="button" name="${name}"${label === "" ? "" : ` aria-label="${esc(label)}"`}>${sign}</button>`;
  return (
    `<div class="lmap__bar" hidden>` +
    `<fieldset class="lmap__layers"><legend>${esc(t.layers)}</legend>` +
    box("roads", t.roads, " checked") +
    box("works", t.works, " checked") +
    box("rail", t.rail) +
    box("sa", t.sa, " disabled", ' class="lmap__sub"') +
    `${box("warn", t.warn)}</fieldset>` +
    `<div class="lmap__zoom" role="group" aria-label="${esc(t.zoom)}">${button("in", "+", t.zoomIn)}${button("out", "−", t.zoomOut)}${button("reset", esc(t.reset))}</div>` +
    `<label class="lmap__time">${esc(t.time)} <input type="range" name="t" min="0" max="0" value="0" step="1"></label>` +
    `<output class="lmap__when">${esc(t.now)}</output>` +
    `<p class="lmap__hint">${esc(t.hint)}</p>` +
    `<p class="lmap__status" role="status"></p>` +
    `<template class="lmap__tpl"><span class="lmap__now">${esc(t.now)}</span><span class="lmap__asof">${esc(t.asOf)}</span><span class="lmap__loading">${esc(t.loading)}</span><span class="lmap__none">${esc(t.none)}</span><span class="lmap__warnpast">${esc(t.warnPast)}</span><span class="lmap__salate">${esc(sa.late)}</span><span class="lmap__sabad">${esc(sa.bad)}</span></template>` +
    `</div>`
  );
}

/**
 * The four states' legend and the layers' keys, shown by the script in place of the no-script one: the same on every page
 * that has the map, so it rides in a `<template>` the script opens and is no text of the page (viafrei-web#358).
 */
export function liveLegendHtml(lang: Lang): string {
  const t = BLOCKS_COPY[lang].lmap;
  const sa = delayLegendOf(lang);
  const sign = (cls: string): string => `<span class="mw-key ${cls}" aria-hidden="true"></span>`;
  const state = (cls: string, word: string): string => `<li>${sign(cls)}${esc(word)}</li>`;
  const layer = (name: "rail" | "warn" | "sa", cls: string | null, word: string): string => `<li class="lmap__lg lmap__lg--${name}" hidden>${cls === null ? "" : sign(cls)}${esc(word)}</li>`;
  return (
    `<ul class="motorway__legend lmap__legend" hidden><template>` +
    state("mw-key--line", t.free) +
    state("lmap__key--works", t.roadworks) +
    state("mw-key--jam", t.jam) +
    state("mw-key--closure", t.closure) +
    layer("rail", "lmap__key--rail", t.railLegend) +
    layer("rail", "lmap__key--station", t.station) +
    layer("warn", "lmap__key--warn", t.warnLegend) +
    layer("sa", "lmap__key--sa-late", sa.late) +
    layer("sa", "lmap__key--sa-bad", sa.bad) +
    `${layer("sa", null, sa.share)}</template></ul>`
  );
}
