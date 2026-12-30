/** The cards of the weather: the DWD's warnings on the road's stretches, and its road-weather forecast. */
import { overviewOf } from "../../lib/sources-line.js";
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead, instant, oldWarningsOf } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { gapIn, saidOr } from "../../blocks/quiet.js";
import { junctionNameHtml } from "../../blocks/junction-name.js";
import { mapPart } from "../../blocks/map-app.js";
import { cardHtml, freshHtml, listHtml, warningsFreshHtml, unreadCard } from "../../blocks/motorway-card.js";
import { englishOf, germanFoldHtml, hazardWord } from "../../blocks/weather-words.js";
import { showsOriginal } from "../../i18n/original.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { creditsOfAnswer } from "../../shared/answer-credits.js";
import { anyText, arr, isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { staleOf } from "./card-parts.js";
import { moreFold } from "../../shared/folds.js";

type Warning = { /** What it warns of, by the answer's code or the DWD's event name. */ readonly hazard?: unknown; readonly event?: unknown; /** The DWD's own English text, as issued. */ readonly english?: { readonly headline: string; readonly description: string | null } | null; readonly headline: string; readonly description: string | null; readonly level: number; readonly until: string | null; readonly stretch: { readonly from: { readonly name: string }; readonly to: { readonly name: string } } | null };

type RoadWeather = { readonly name: string; readonly location?: { readonly lat?: unknown; readonly lon?: unknown } | null; readonly segmentType: number | null; readonly junction: { readonly name: string } | null; readonly hours: readonly { readonly validAt: string; readonly runAt: string; readonly surfaceTempC: number | null; readonly airTempC: number | null; readonly roadCondition: number | null }[] };

const junctionName = (j: unknown): string | null => (isObj(j) ? anyText(j["name"]) : null);

/**
 * The warnings of `listMotorwayWeatherWarnings` (`data.warnings[]`: each the warning as getWeatherRisk states one, the
 * stretch of junctions its area covers, its point), in the card's row; null when the answer holds no list, which the
 * card says is unreadable, never that there is no warning. A row without its headline or level is no row.
 */
export function warningsOf(data: unknown): readonly Warning[] | null {
  if (!isObj(data) || !Array.isArray(data["warnings"])) return null;
  return data["warnings"].flatMap((x): Warning[] => {
    const w = isObj(x) ? x["warning"] : null;
    if (!isObj(x) || !isObj(w) || typeof w["headline"] !== "string" || typeof w["level"] !== "number") return [];
    const v = isObj(w["validity"]) ? w["validity"] : {};
    const s = isObj(x["stretch"]) ? x["stretch"] : null;
    const from = s === null ? null : junctionName(s["from"]);
    const to = s === null ? null : junctionName(s["to"]);
    return [{ hazard: w["hazard"], event: w["event"] ?? w["headline"], english: englishOf(w), headline: w["headline"], description: anyText(w["description"]), level: w["level"], until: anyText(v["until"]), stretch: from === null || to === null ? null : { from: { name: from }, to: { name: to } } }];
  });
}

/**
 * A warning's lead and what stands behind its fold: on the German page the DWD's German text; on the English page its own
 * English one; elsewhere, or without it, what it warns of in the page's words, the DWD's German text behind the fold.
 */
function warningWords(lang: Lang, w: Warning): { readonly head: string; readonly more: string } {
  const official = (of: string, t: string): string => `<span class="pcard__official" lang="${of}">${esc(t)}</span>`;
  const en = lang === "en" ? (w.english ?? null) : null;
  if (en !== null) {
    const more = en.description === null ? "" : moreFold(esc(BLOCKS_COPY[lang].mw.warnDetails), `<p class="pcard__official" lang="en">${esc(en.description)}</p>`);
    return { head: official("en", en.headline), more };
  }
  const word = showsOriginal(lang) ? null : hazardWord(lang, w.hazard, w.event);
  if (word !== null) return { head: `<strong>${esc(word)}</strong>`, more: germanFoldHtml(lang, [w.headline, w.description]) };
  return { head: `${official("de", w.headline)}${showsOriginal(lang) ? "" : ` (${esc(BLOCKS_COPY[lang].entries.inGerman)})`}`, more: germanFoldHtml(lang, [w.description]) };
}

/**
 * The DWD's official warnings on the road's stretches, each in the page's language (`warningWords`). A read that failed, or an
 * answer without its list, is the card's error line, as on the main app's page: never "no warning" without the answer.
 */
export function weatherCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  const rows = r === null ? null : warningsOf(r.data);
  if (r === null || rows === null) return cardHtml(lang, "weather", c.cards.kind.weather, null, r === null ? "" : warningsFreshHtml(lang, r, now), `<p class="motorway__error">${esc(c.weather.error)}</p>`);
  // old warnings and none listed: no "none", and no count, so the card is never laid among the quiet ones
  const old = oldWarningsOf(r);
  if (rows.length === 0 && old !== null) return cardHtml(lang, "weather", c.cards.kind.weather, null, warningsFreshHtml(lang, r, now), `<p class="pcard__note">${esc(BLOCKS_COPY[lang].state.weatherStale)}</p>${overviewOf(`${r.stale ? "" : staleOf(lang, r)}${creditsOfAnswer(lang, r)}`)}`);
  const credits = staleOf(lang, r) + creditsOfAnswer(lang, r);
  const body =
    rows.length === 0
      ? `<p class="pcard__note">${esc(saidOr(lang, { gap: gapIn(r) }, c.weather.none))}</p>`
      : `<ul class="pcard__list motorway__list motorway__warnings">${rows
          .map((w, i) => {
            const level = c.warnLevel[w.level] ?? "";
            const end = instant(w.until);
            const until = end === null ? "" : ` · —${esc(berlinWhen(lang, end, now))}`;
            const stretch = w.stretch === null ? "" : ` · ${esc(fill(c.weather.stretch, { a: "\u0000a", b: "\u0000b" })).replace("\u0000a", () => junctionNameHtml(lang, w.stretch!.from.name)).replace("\u0000b", () => junctionNameHtml(lang, w.stretch!.to.name))}`;
            const said = warningWords(lang, w);
            return `<li id="mw-w${String(i)}">${said.head}${level === "" ? "" : ` · <strong>${esc(level)}</strong>`}${until}${stretch}${said.more}</li>`;
          })
          .join("")}</ul>`;
  return cardHtml(lang, "weather", c.cards.kind.weather, rows.length === 0 && gapIn(r) ? null : rows.length, warningsFreshHtml(lang, r, now), body + (rows.length === 0 ? overviewOf(credits) : credits));
}

/**
 * The DWD road-weather forecast at the nearest stations (`listMotorwayRoadWeather`: `data.stations[]`, the run, whether
 * it is stale, whether the forecast is offered): a model, never a measurement or a warning. A read that failed says so;
 * no card when the forecast is not offered (`available` false) or no station answers, which is no failure; a run older
 * than four hours (`stale`) is said first.
 */
export function roadWeatherCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.roadWeather;
  if (r === null || !isObj(r.data)) return unreadCard(lang, "roadweather");
  const d = r.data;
  if (d["available"] === false) return "";
  // each station with its next hour; a station without one is left out
  const rows = (arr(d["stations"]).filter(isObj) as unknown as readonly RoadWeather[]).flatMap((s) => {
    const h = arr(s.hours)[0] as RoadWeather["hours"][number] | undefined;
    const next = instant(h?.validAt);
    return h === undefined || next === null ? [] : [{ s, h, next }];
  });
  if (rows.length === 0) return "";
  const num = (v: number): string => numberFormat(lang, { maximumFractionDigits: 1 }).format(v).replace(/^-/, "−");
  const run = instant(anyText(d["runAt"]) ?? rows[0]?.h.runAt);
  const stale = d["stale"] === true ? `${esc(c.stale)} ` : "";
  const note = run === null ? "" : `<p class="motorway__note">${stale}${esc(fill(c.head, { t: berlinWhen(lang, run, now) }))}</p>`;
  const items = rows.map(({ s, h, next }, i) => {
    const cls = h.roadCondition === null ? c.clsNone : (c.cls[h.roadCondition] ?? c.clsNone);
    const temp = h.surfaceTempC === null ? c.tempNone : fill(c.temp, { v: num(h.surfaceTempC) });
    const air = h.airTempC === null ? "" : ` · ${esc(fill(c.air, { v: num(h.airTempC) }))}`;
    const seg = s.segmentType === 2 ? c.segment.bridge : c.segment.road;
    const at = s.junction === null ? "" : `, ${esc(BLOCKS_COPY[lang].mw.parking.at.replace("{junction}", "\u0000"))}`.replace("\u0000", () => junctionNameHtml(lang, s.junction!.name));
    return `<li id="mw-rw${String(i)}">${junctionNameHtml(lang, s.name)} (${esc(seg)}${at}) · ${esc(fill(c.next, { t: berlinWhen(lang, next, now), cls, temp }))}${air}${isObj(s.location) && typeof s.location.lat === "number" && typeof s.location.lon === "number" ? mapPart(lang, s.location.lat, s.location.lon) : ""}</li>`;
  });
  return cardHtml(lang, "roadweather", BLOCKS_COPY[lang].mw.cards.kind.roadweather, rows.length, freshHtml(lang, r, now), note + listHtml(items) + staleOf(lang, r), { foot: `<p class="motorway__note">${esc(c.slipNote)} ${esc(c.point)}</p>${creditsOfAnswer(lang, r)}` });
}
