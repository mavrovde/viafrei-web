/** Today's hours: how many jams each hour saw. */
import { esc } from "@viafrei/design";
import { type Asked, askedHtml, unreadLine } from "../../blocks/asked.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { gapIn, isQuiet, type Known } from "../../blocks/quiet.js";
import { sectionNameHtml } from "../../blocks/junction-name.js";
import { showsOriginal } from "../../i18n/original.js";
import { nameHtml } from "../../shared/html.js";
import { arr, isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

type TimelineHour = { readonly hour: number; readonly observed: boolean; readonly reached: boolean; readonly jams: number; readonly items: readonly { readonly headline: string; /** API 2.22: `viafrei` for our own word of a jam, never the operator's. */ readonly headlineBy?: string; readonly subtitle: string | null }[] };

const two = (n: number): string => String(n).padStart(2, "0");

/** A bar's shade: none, one, two or three, four and more jams. */
function jamLevel(n: number): number {
  if (n <= 0) return 0;
  if (n === 1) return 1;
  return n <= 3 ? 2 : 3;
}

/** A jam's name in the strip: a word of ViaFrei's own is the page's word for a jam, never a name of the publisher's. */
function timelineJamName(lang: Lang, j: TimelineHour["items"][number]): string {
  if (j.headlineBy === "viafrei") return esc(BLOCKS_COPY[lang].mw.kind.jam);
  if (showsOriginal(lang)) return nameHtml(j.headline);
  // a translated page names the jam's stretch in its own words (#449): the publisher's title is "A7 | AS X - AS Y"
  return sectionNameHtml(lang, j.headline.slice(j.headline.indexOf("|") + 1).trim());
}

/** One jam of an hour's panel: its name and, in brackets, its subtitle as published. */
function timelineJamHtml(lang: Lang, j: TimelineHour["items"][number]): string {
  const subtitle = (j.subtitle ?? "").trim();
  const subtitleHtml = subtitle === "" ? "" : ` <span translate="no">(${esc(subtitle)})</span>`;
  return `<li>${timelineJamName(lang, j)}${subtitleHtml}</li>`;
}

/** One hour of the strip: its bar, and its panel where it saw jams it can list. */
function timelineHour(lang: Lang, c: (typeof BLOCKS_COPY)[Lang]["mw"]["timeline"], h: TimelineHour, label: string, id: string): { readonly bar: string; readonly panel: string | null } {
  const span = `${two(h.hour)}:00–${two((h.hour + 1) % 24)}:00`;
  if (!h.reached || !h.observed) {
    const k = h.reached ? "gap" : "later";
    return { bar: `<li class="timeline__bar timeline__bar--${k}" aria-label="${esc(`${span}: ${k === "gap" ? c.timelineGap : c.timelineLater}`)}"><span>${label}</span></li>`, panel: null };
  }
  const n = h.jams;
  const count = fill(c.timelineJams, { n });
  const level = jamLevel(n);
  if (n === 0 || h.items.length === 0) return { bar: `<li class="timeline__bar timeline__bar--l${String(level)}" aria-label="${esc(`${span}: ${count}`)}"><span>${label}</span></li>`, panel: null };
  const rows = h.items
    .slice(0, 6)
    .map((j) => timelineJamHtml(lang, j))
    .join("");
  return {
    bar: `<li class="timeline__bar timeline__bar--l${String(level)}"><a href="#${id}-${label}" aria-label="${esc(`${span}: ${count}`)}">${label}</a></li>`,
    panel: `<div class="timeline__panel" id="${id}-${label}" tabindex="-1"><p><strong>${esc(span)}</strong> · ${esc(count)}</p><ul>${rows}${n > 6 ? "<li>…</li>" : ""}</ul></div>`,
  };
}

/**
 * Today's strip of an answer, by the rule of what was asked: `line` stands under its head where the hours did not come.
 */
export const hoursHtml = (lang: Lang, r: Asked, known: Known, line: string = unreadLine(lang), id = "mw-tl"): string =>
  askedHtml(r, stripHtml(lang, id, line), (a) => timelineHtml(lang, a.data, { ...known, gap: known.gap || gapIn(a) }, id));

const stripHtml = (lang: Lang, id: string, body: string): string =>
  `<section class="timeline" id="${id}" aria-labelledby="${id}-h"><h3 class="timeline__head" id="${id}-h">${esc(BLOCKS_COPY[lang].mw.timeline.timelineHead)}</h3>${body}</section>`;

/**
 * Today's strip (the main app's `timelineHtml`), its ids from `id`: nothing when no hour was observed. `known`: what the
 * page knows beside it, before it may say that there was no jam today; an hour nobody observed is a gap of its own.
 */
export function timelineHtml(lang: Lang, v: unknown, known: Known, id = "mw-tl"): string {
  const c = BLOCKS_COPY[lang].mw.timeline;
  const hours = isObj(v) ? (arr(v["hours"]) as readonly TimelineHour[]) : [];
  if (!hours.some((h) => h.reached && h.observed)) return "";
  const seen = new Set<string>();
  let peak = 0;
  const bars: string[] = [];
  const panels: string[] = [];
  for (const h of hours) {
    let label = two(h.hour);
    if (seen.has(label)) label = `${label}b`;
    seen.add(label);
    const one = timelineHour(lang, c, h, label, id);
    bars.push(one.bar);
    if (one.panel !== null) panels.push(one.panel);
    if (h.reached && h.observed) peak = Math.max(peak, h.jams);
  }
  const unseen = hours.some((h) => h.reached && !h.observed);
  const quiet = peak === 0 && isQuiet(lang, { ...known, gap: known.gap || unseen }) ? `<p class="timeline__quiet">${esc(c.timelineQuiet)}</p>` : "";
  return stripHtml(lang, id, `<ol class="timeline__bars">${bars.join("")}</ol>${quiet}${panels.join("")}`);
}
