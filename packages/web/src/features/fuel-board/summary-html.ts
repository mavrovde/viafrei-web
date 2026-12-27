/** The summary printed: cheapest and median per grade, the medians' sample and its window, then the qualifier. */
import { esc } from "@viafrei/design";
import { HOME_COPY, tt } from "../../home/copy.js";
import { berlinClock } from "../../shared/moments.js";
import type { Lang } from "../../site/pages.js";
import { isQuiet } from "./seen.js";
import type { SummaryView } from "./summary.js";
import type { SummaryCheapest, SummaryGrade } from "./types.js";
import { stationHtml } from "./where.js";
import { priceText, unitOf, windowEnds } from "./words.js";

/** The figure and its unit held together on one line (a no-break space). */
const priced = (lang: Lang, price: string | null, unit: string): string => (price === null ? "—" : `${esc(priceText(lang, price))}\u00a0${esc(unitOf(lang, unit))}`);
/** A translated page names the grade in its words, the German one by the register's label. */
const labelOf = (lang: Lang, g: SummaryGrade): string => HOME_COPY[lang].fuelWords?.grades[g.grade] ?? g.label;

const HOLE = "\u0000";
function medianHtml(lang: Lang, g: SummaryGrade): string {
  if (g.median === null) return "";
  const price = priced(lang, g.median, g.unit);
  return ` <span class="fuel__median">${esc(tt(lang, "fuel.medianOf", { p: HOLE })).replace(HOLE, () => price)}</span>`;
}

/** Where the cheapest price is, and when it was seen. */
function cheapestHtml(lang: Lang, c: SummaryCheapest, now: Date): string {
  const station = stationHtml(lang, { ...c, name: c.stationName }, "fuel__station");
  const when = `<span class="fuel__seen">${esc(tt(lang, "fuel.board.seen", { t: berlinClock(lang, new Date(Date.parse(c.observedAt)), now) }))}</span>`;
  return `<p class="fuel__where">${station}${station === "" ? "" : " · "}${when}</p>`;
}

const gradeRow = (lang: Lang, g: SummaryGrade, now: Date): string =>
  `<li class="fuel__row">` +
  `<p class="fuel__line"><span class="fuel__grade">${esc(labelOf(lang, g))}</span> <span class="fuel__price num">${priced(lang, g.cheapest?.price ?? null, g.unit)}</span>${medianHtml(lang, g)}</p>` +
  (g.cheapest === null ? "" : cheapestHtml(lang, g.cheapest, now)) +
  `</li>`;

function sampleHtml(lang: Lang, sample: SummaryView["sample"], now: Date): string {
  if (sample === null) return "";
  const window = sample.window === null ? "" : ` · ${esc(tt(lang, "fuel.window", windowEnds(lang, sample.window.from, sample.window.to, now)))}`;
  return `<p class="tile__sub">${esc(tt(lang, "fuel.sample", { n: sample.stations }))}${window}</p>`;
}

export function summaryHtml(lang: Lang, v: SummaryView, now: Date): string {
  if (isQuiet(v.state)) return "";
  return (
    `<p class="fuel__legend">${esc(tt(lang, "fuel.cheapest"))} · ${esc(tt(lang, "fuel.median"))}</p>` +
    `<ul class="fuel">${v.grades.map((g) => gradeRow(lang, g, now)).join("")}</ul>` +
    sampleHtml(lang, v.sample, now) +
    `<p class="tile__sub">${esc(tt(lang, "fuel.qualifier"))}</p>`
  );
}
