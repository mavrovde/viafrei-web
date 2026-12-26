/**
 * The speed-enforcement card along a motorway: the § 23 Abs. 1c StVO notice first, the official rows, then OpenStreetMap's in
 * a block of their own with their credit and the ODbL offer; no card when nothing is published along the road.
 */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead, speedRowsOn } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { cardHtml, freshHtml } from "../../blocks/motorway-card.js";
import { pointOf } from "../../blocks/osm-near.js";
import { ownPageOf, speedFactsHtml, speedFactsOf, speedNotesHtml } from "../../blocks/speed-facts.js";
import { creditsFor, offerHtml } from "../../shared/answer-credits.js";
import { withoutNotes } from "../../shared/credit-lines.js";
import { isSpeedNotice, speedNoticeHtml } from "../../shared/credit-notes.js";
import { nameHtml } from "../../shared/html.js";
import { arr, isObj, nonBlank, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { CARD_FIRST, listMore } from "./layer-rows.js";

/** One row as the place card says it (kind, place, what it checks, the limits), then the junction's name. */
function speedRow(lang: Lang, x: Record<string, unknown>, page: string | null = null): string {
  const s = BLOCKS_COPY[lang].place.speed;
  const kind = nonBlank(x["kind"]);
  const enforces = nonBlank(x["enforces"]);
  const where = nonBlank(x["locationLabel"]) ?? nonBlank(x["street"]);
  const limit = num(x["limitKmh"]);
  const lorry = num(x["lorryLimitKmh"]);
  const at = pointOf(x["location"]);
  const j = isObj(x["junction"]) ? nonBlank(x["junction"]["name"]) : null;
  const parts = [
    kind !== null && kind in s.kinds ? `<strong>${esc(s.kinds[kind as keyof typeof s.kinds])}</strong>` : "",
    where === null ? esc(s.unnamed) : nameHtml(where),
    enforces !== null && enforces in s.enforces ? esc(s.enforces[enforces as keyof typeof s.enforces]) : "",
    limit === null ? "" : esc(`${String(limit)} km/h`),
    lorry === null ? "" : esc(`${s.hgv} ${String(lorry)} km/h`),
    ...speedFactsHtml(lang, speedFactsOf(lang, x, page)),
  ].filter((t) => t !== "");
  const junction = j === null ? "" : " · " + nameHtml(j);
  return `<li>${parts.join(" · ")}${mapPart(lang, at?.lat, at?.lon)}${junction}</li>`;
}

/** Each source's data date (today's `standText`), once per date the rows state. */
function datesHtml(lang: Lang, rows: readonly Record<string, unknown>[]): string {
  // code-unit order, as a bare sort() orders: ISO dates in the order they are read
  const dates = [...new Set(rows.map((x) => nonBlank(x["dataAsOf"])).filter((d): d is string => d !== null))].sort((a, b) => Number(a > b) - Number(a < b));
  return dates.map((d) => `<p class="pcard__note">${esc(fill(BLOCKS_COPY[lang].mw.panels.dataDate, { d: berlinWhen(lang, new Date(d.slice(0, 10) + "T12:00:00Z"), new Date(0)) }))}</p>`).join("");
}

/** The speed-enforcement card, or "" when nothing is published along the road (never "free of checks"). */
export function speedCard(lang: Lang, r: BlockRead | null, now: Date): string {
  if (r === null || r.stale || !isObj(r.data)) return "";
  const listed = arr(r.data["official"]).filter(isObj);
  const official = speedRowsOn(listed, now);
  const osmAll = arr(r.data["osm"]).filter(isObj);
  if (official.length === 0 && osmAll.length === 0) return "";
  const c = BLOCKS_COPY[lang];
  const osmTotal = Math.max(num(r.data["osmTotal"]) ?? 0, osmAll.length);
  const more = Math.max(0, (num(r.data["officialTotal"]) ?? listed.length) - listed.length);
  // every OpenStreetMap row the card counts is listed (prod 2026-12-15: A3 counted 30, listed 20), the long list folded
  const osmRows = osmAll;
  const fam = (rows: readonly Record<string, unknown>[]): Set<string> => new Set(rows.map((x) => nonBlank(x["sourceFamily"]) ?? ""));
  // review of #200: the page asks every location the API gives (`MOTORWAY_SPEED_ROWS`, its most); a corridor holding more
  // says so in words (the source's batch, the rest not listed), never a bare "+N"
  const plus = (n: number, given: number): string => (n > 0 ? `<p class="pcard__note">${esc(fill(c.mw.panels.speedMore, { n, m: given }))}</p>` : "");
  // the notice stands as the card's first line, so its credits do not say it again
  const cited = { ...r, meta: withoutNotes(r.meta, isSpeedNotice) };
  const pageOf = ownPageOf(official);
  const officialPart = official.length === 0 ? "" : listMore(lang, official.map((x) => speedRow(lang, x, pageOf(x)))) + speedNotesHtml(lang, official) + plus(more, listed.length) + datesHtml(lang, official) + creditsFor(lang, cited, fam(official));
  const osmList = listMore(lang, osmRows.map((x) => speedRow(lang, x)), CARD_FIRST, "pcard__list");
  const osm = osmRows.length === 0 ? "" : `<div class="pcard__osm">${osmList}${plus(osmTotal - osmRows.length, osmRows.length)}${creditsFor(lang, cited, fam(osmRows))}${offerHtml(lang)}</div>`;
  return cardHtml(lang, "speed", c.mw.cards.kind.speed, official.length + osmAll.length, freshHtml(lang, r, now), `<p class="pcard__note">${speedNoticeHtml(lang)}</p>${officialPart}${osm}`);
}
