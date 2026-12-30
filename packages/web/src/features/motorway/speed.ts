/**
 * The speed-enforcement card along a motorway: the § 23 Abs. 1c StVO notice first, the official rows, then OpenStreetMap's in
 * a block of their own with their credit and the ODbL offer; no card when nothing is published along the road.
 */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead, speedRowsOn } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { cardHtml, freshHtml, unreadCard } from "../../blocks/motorway-card.js";
import { pointOf } from "../../blocks/osm-near.js";
import { checkWordsOf, ownPageOf, speedFactsHtml, speedFactsOf, speedNotesHtml } from "../../blocks/speed-facts.js";
import { creditsFor, offerHtml } from "../../shared/answer-credits.js";
import { withoutNotes } from "../../shared/credit-lines.js";
import { isSpeedNotice, speedNoticeHtml } from "../../shared/credit-notes.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, nonBlank, num, objOf, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { Row } from "./along-parts.js";
import { CARD_FIRST, listMore } from "./layer-rows.js";

/** One row as the place card says it (kind, place, what it checks, the limits), then the junction's name. */
function speedRow(lang: Lang, x: Row, page: string | null = null): string {
  const { kind, facts } = checkWordsOf(lang, x);
  const where = nonBlank(x["locationLabel"]) ?? nonBlank(x["street"]);
  const at = pointOf(x["location"]);
  const junction = nonBlank(objOf(x["junction"])?.["name"]);
  const parts = [
    kind === null ? "" : `<strong>${esc(kind)}</strong>`,
    where === null ? esc(BLOCKS_COPY[lang].place.speed.unnamed) : nameHtml(where),
    ...facts.map((t) => esc(t)),
    ...speedFactsHtml(lang, speedFactsOf(lang, x, page)),
  ];
  return `<li>${parts.filter((t) => t !== "").join(" · ")}${mapPart(lang, at?.lat, at?.lon)}${junction === null ? "" : ` · ${nameHtml(junction)}`}</li>`;
}

/** The locations of one of the answer's two lists: those listed, and how many more it holds than the `given` ones. */
type SpeedList = { readonly rows: readonly Row[]; readonly more: number; readonly given: number };
/** The two lists, the official one without the checks that are over; null when the answer is an old one or holds none. */
export function speedListsOf(r: BlockRead | null, now: Date): { readonly official: SpeedList; readonly mapped: SpeedList } | null {
  if (r === null || r.stale || !isObj(r.data)) return null;
  const [given, mapped] = [objs(r.data["official"]), objs(r.data["osm"])];
  const rows = speedRowsOn(given, now);
  if (rows.length === 0 && mapped.length === 0) return null;
  // an exit page's list is a part of the one given, which says beside it how many that were (`near-exit.ts`)
  const listOf = (shown: readonly Row[], all: number, total: unknown, of: unknown): SpeedList => ({ rows: shown, more: Math.max(0, (num(total) ?? 0) - (num(of) ?? all)), given: num(of) ?? all });
  return { official: listOf(rows, given.length, r.data["officialTotal"], r.data["officialGiven"]), mapped: listOf(mapped, mapped.length, r.data["osmTotal"], r.data["osmGiven"]) };
}
/** The dates the rows state their data is of, each once, the oldest first. */
export const dataDatesOf = (rows: readonly Row[]): readonly string[] => [...new Set(rows.flatMap((x) => nonBlank(x["dataAsOf"]) ?? []))].sort((a, b) => Number(a > b) - Number(a < b));

/** The speed-enforcement card, or "" when nothing is published along the road (never "free of checks"). */
export function speedCard(lang: Lang, r: BlockRead | null, now: Date): string {
  if (r === null) return unreadCard(lang, "speed");
  const lists = speedListsOf(r, now);
  if (lists === null) return "";
  const c = BLOCKS_COPY[lang].mw;
  const { official, mapped } = lists;
  // review of #200: the page asks every location the API gives (`MOTORWAY_SPEED_ROWS`, its most); a corridor holding more
  // says so in words (the source's batch, the rest not listed), never a bare "+N"
  const plus = (l: SpeedList): string => (l.more > 0 ? `<p class="pcard__note">${esc(fill(c.panels.speedMore, { n: l.more, m: l.given }))}</p>` : "");
  const dates = dataDatesOf(official.rows).map((d) => `<p class="pcard__note">${esc(fill(c.panels.dataDate, { d: berlinWhen(lang, new Date(d.slice(0, 10) + "T12:00:00Z"), new Date(0)) }))}</p>`);
  // the notice stands as the card's first line, so its credits do not say it again
  const cited = { ...r, meta: withoutNotes(r.meta, isSpeedNotice) };
  const credits = (l: SpeedList): string => creditsFor(lang, cited, new Set(l.rows.map((x) => nonBlank(x["sourceFamily"]) ?? "")));
  const pageOf = ownPageOf(official.rows);
  const body = [
    `<p class="pcard__note">${speedNoticeHtml(lang)}</p>`,
    official.rows.length === 0 ? "" : listMore(lang, official.rows.map((x) => speedRow(lang, x, pageOf(x)))) + speedNotesHtml(lang, official.rows) + plus(official) + dates.join("") + credits(official),
    mapped.rows.length === 0 ? "" : `<div class="pcard__osm">${listMore(lang, mapped.rows.map((x) => speedRow(lang, x)), CARD_FIRST, "pcard__list")}${plus(mapped)}${credits(mapped)}${offerHtml(lang)}</div>`,
  ];
  return cardHtml(lang, "speed", c.cards.kind.speed, official.rows.length + mapped.rows.length, freshHtml(lang, r, now), body.join(""));
}
