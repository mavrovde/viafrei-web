/** The card of the official weather warnings at the place, with the road forecast under them. */
import { esc } from "@viafrei/design";
import { type BlockRead, berlinWhen, DWD_WARNINGS_FAMILY, instant, lacksSources, oldWarningsOf, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isQuiet, saidOr } from "../../blocks/quiet.js";
import { warningsFreshHtml } from "../../blocks/motorway-card.js";
import { englishOf, germanFoldHtml, hazardWord } from "../../blocks/weather-words.js";
import { showsOriginal } from "../../i18n/original.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { cardList, type CardView, cardWords, failedView, lead, placeCard, watchWords } from "./card.js";
import { ageOf, footOf, type Row } from "./parts.js";
import { forecastSources, type RoadsAhead, roadsAheadHtml, roadsAheadOf } from "./road-forecast.js";

/** What one line says of a warning. */
type WarningLine = {
  /** What it warns of: in the DWD's own words (`own`) or in the page's; null when the answer does not say. */
  readonly headline: { readonly text: string; readonly own: boolean } | null;
  /** Its level; "" for one without a word. */
  readonly level: string;
  /** Until when. */
  readonly until: string;
  /** The DWD's German texts, within reach where the line does not say it in the DWD's own words. */
  readonly german: readonly (string | null)[];
};

/**
 * A warning's headline: the DWD's German one on the German page, its own English one on the English page (only as the DWD
 * issued it, `unaltered`), elsewhere what it warns of in the page's words. `from`: the row an English text is credited by.
 */
function headlineOf(lang: Lang, w: Row): { readonly headline: WarningLine["headline"]; readonly from: readonly Row[] } {
  const en = lang === "en" ? englishOf(w) : null;
  const text = showsOriginal(lang) ? str(w["headline"]) : (en?.headline ?? hazardWord(lang, w["hazard"], w["event"] ?? w["headline"]));
  return { headline: text === null ? null : { text, own: showsOriginal(lang) || en !== null }, from: en === null ? [] : [en.row] };
}

function warningLine(lang: Lang, w: Row, headline: WarningLine["headline"], now: Date): WarningLine {
  const c = BLOCKS_COPY[lang].place.warnings;
  const level = String(num(w["level"]));
  const until = instant(isObj(w["validity"]) ? w["validity"]["until"] : null);
  return {
    headline,
    level: level in c.level ? c.level[level as keyof typeof c.level] : "",
    until: until === null ? c.open : fill(c.until, { t: berlinWhen(lang, until, now) }),
    german: showsOriginal(lang) || headline?.own === true ? [] : [str(w["headline"]), str(w["description"])],
  };
}

/** What the card says. */
type Warnings = {
  readonly lead: string;
  readonly lines: readonly WarningLine[];
  readonly forecast: RoadsAhead | null;
  /** What its credits rest on. */
  readonly sources: readonly Row[];
};

export const warningsCount = (lang: Lang, n: number): string => (n === 1 ? BLOCKS_COPY[lang].place.warnings.countOne : fill(BLOCKS_COPY[lang].place.warnings.count, { n }));

/**
 * What the card says of a weather answer. `unread`: there is no answer, so nothing is known. `quiet`: no warning is in
 * force and there is no road forecast, so the page has no such card and says so at its end (`quietHtml`). Old warnings
 * with none listed are never "no warning".
 */
export function warningsOf(lang: Lang, r: BlockRead | null, now: Date): Warnings | "unread" | "quiet" {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["warnings"])) return "unread";
  const rows = objs(r.data["warnings"]);
  const forecast = roadsAheadOf(lang, r, now);
  const old = oldWarningsOf(r) !== null;
  const gap = lacksSources(r);
  if (rows.length === 0 && forecast === null && !old && isQuiet(lang, { gap })) return "quiet";
  const said = rows.map((w) => ({ w, ...headlineOf(lang, w) }));
  // beside a forecast the warnings are credited by their one line: the forecast's names the same publisher's stations
  const warned = forecast === null ? rows : [...(rows.length === 0 && !old ? [] : [{ sourceFamily: DWD_WARNINGS_FAMILY }]), ...forecastSources(r)];
  const none = old ? BLOCKS_COPY[lang].state.weatherStale : saidOr(lang, { gap }, BLOCKS_COPY[lang].place.warnings.clear);
  return {
    lead: rows.length === 0 ? none : warningsCount(lang, rows.length),
    lines: said.map((x) => warningLine(lang, x.w, x.headline, now)),
    forecast,
    sources: [...warned, ...said.flatMap((x) => x.from)],
  };
}

function lineItem(lang: Lang, l: WarningLine): string {
  const headline = l.headline === null ? "" : `<strong>${l.headline.own ? nameHtml(l.headline.text) : esc(l.headline.text)}</strong> · `;
  return `<li>${headline}${esc(l.level)} · ${esc(l.until)}${germanFoldHtml(lang, l.german)}</li>`;
}

function warningsCard(lang: Lang, r: BlockRead | null, now: Date, fold: boolean): CardView | null {
  const said = warningsOf(lang, r, now);
  if (r === null || said === "unread") return failedView(lang);
  if (said === "quiet") return null;
  const lines = said.lines.length === 0 ? "" : cardList(said.lines.map((l) => lineItem(lang, l)), fold);
  const forecast = said.forecast === null ? "" : roadsAheadHtml(lang, said.forecast);
  return { state: "rows", body: lead(said.lead) + lines + forecast + staleHtml(lang, r, now), credits: footOf(lang, r, said.sources), attention: true };
}

export const WARNINGS = placeCard({
  ...cardWords("warnings"),
  ...watchWords("warnings"),
  icon: "⛈",
  refresh: "states",
  asks: ["weather"],
  view: ({ weather }, c) => warningsCard(c.lang, weather, c.now, c.fold),
  fresh: ({ weather }, c) => ageOf(weather, c, warningsFreshHtml),
});
