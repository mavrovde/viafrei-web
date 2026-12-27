/** The home's fuel tile: the national figures, or the withheld state. */
import { esc } from "@viafrei/design";
import { CLARITY_STOP_CLASS } from "../../analytics/clarity.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { pricesCredit } from "../../shared/credit-lines.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { HOME_COPY, tt } from "../copy.js";
import { quietTile, section, type Rendered } from "./frame.js";
import { cheapestNames, shownGrades, windowSecondsOf, type FuelNational, type FuelNationalGrade } from "./fuel-national.js";
import type { RenderContext } from "../../shared/render-context.js";
import { duration, intl } from "../../shared/moments.js";

// the price and its unit never break apart (owner 2026-10-05: "1,739\u00a0€/l", as 0.11.7's board wrote it)
const euro = (lang: Lang, v: string): string => `${numberFormat(TAGS[lang], { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(Number(v))}\u00a0${HOME_COPY[lang].fuelWords?.units["EUR/l"] ?? "€/l"}`;

const EMPTY_CONTEXT_META: RenderContext["meta"] = { requestId: "", generatedAt: new Date(0).toISOString(), language: "", asOf: null, attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} };
/** The frame of a tile that is read from no /v1/germany/now answer. */
const frameOf = (lang: Lang, generatedAt: string = EMPTY_CONTEXT_META.generatedAt): RenderContext => ({ lang, meta: { ...EMPTY_CONTEXT_META, generatedAt }, heldS: 0 });

/**
 * The fuel tile's withheld state: no price, no credit, read from nothing. GET /v1/germany/now never answers fuel
 * (`NOW_NEEDS`), so a part named fuel renders this; the home shows it to the agents the fuel board is withheld from
 * (`boardWithheld`, condition 10 of the viafrei-api#345 ruling, 2026-12-10), and to everyone else the national tile
 * (`fuelNationalTile`).
 */
export const fuelWithheldTile = (lang: Lang): Rendered => quietTile("fuel", frameOf(lang), tt(lang, "fuel.heading"), "withheld", null);

const gradeName = (lang: Lang, g: FuelNationalGrade): string => HOME_COPY[lang].fuelWords?.grades[g.grade] ?? g.grade;

function gradeRow(lang: Lang, g: FuelNationalGrade): string {
  const where = cheapestNames(g.cheapest).map(nameHtml).join(", ");
  return (
    `<li class="fuel-nat__row"><span class="fuel-nat__grade">${esc(gradeName(lang, g))}</span> ` +
    `<span class="fuel-nat__cheap">${esc(tt(lang, "fuel.cheapest"))}: <strong>${esc(euro(lang, g.cheapestEur))}</strong>${where === "" ? "" : ` (${where})`}</span> · ` +
    `<span class="fuel-nat__median">${esc(tt(lang, "fuel.medianOf", { p: euro(lang, g.medianEur) }))}</span> · ` +
    `<span class="fuel-nat__sample">${esc(tt(lang, "fuel.sample", { n: intl(lang, g.stations) }))}</span></li>`
  );
}

/** The answer's credit lines: the first links the prices' own address and carries the consumer notice, so the tile never folds away from it (FS5). */
const pricesCredits = (lang: Lang, n: FuelNational): string =>
  n.attribution.map((a, i) => pricesCredit(lang, { ...a, family: "" }, i === 0 ? n.attributionUrl : a.sourceUrl, i === 0 && n.purpose !== null ? [n.purpose] : [])).join("");

/**
 * The home's national fuel tile from GET /v1/fuel/national (owner 2026-12-10): per grade the median and the cheapest
 * observed price with its station, the stations counted and the window; the Tankerkönig/MTS-K credit and the MTS-K
 * consumer note in the tile. A grade the API leaves out (too few stations) is not shown. No answer: the tile's honest
 * "not readable right now", never a kept or invented figure.
 */
export function fuelNationalTile(lang: Lang, n: FuelNational | null): Rendered {
  const c = frameOf(lang, n?.generatedAt);
  const title = tt(lang, "fuel.heading");
  if (n === null || n.attribution.length === 0) return quietTile("fuel", c, title, "unavailable", null);
  const grades = shownGrades(n);
  const first = grades[0];
  if (first === undefined) return quietTile("fuel", c, title, "empty", null);
  // condition 10: the tile says the window its prices come from ("1 234 with a price from the last 30 min"), the board's words
  const window = esc(tt(lang, "fuel.board.landCount", { n: intl(lang, first.stations), w: duration(lang, windowSecondsOf(n, first)) }));
  const body = `<ul class="fuel-nat">${grades.map((g) => gradeRow(lang, g)).join("")}</ul><p class="fuel-nat__window">${window}</p><p class="fuel-nat__qualifier">${esc(tt(lang, "fuel.qualifier"))}</p>`;
  const figure = { value: euro(lang, first.cheapestEur), unit: gradeName(lang, first) };
  const r = section("fuel", c, { title, outcome: "ok", state: "ok", seen: null, figure, body, credits: [], creditHtml: pricesCredits(lang, n), marker: CLARITY_STOP_CLASS });
  return { ...r, credits: ["tankerkoenig"] };
}
