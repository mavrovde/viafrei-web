/**
 * The long-distance coaches and private trains near a place, in its public transport card (viafrei-web#308,
 * `listCoachDepartures`): the next departures with their stop and the delay where the operator publishes one, in a block
 * of their own apart from the local stops. The one place that reads this answer.
 *
 * Its timetable is a share-alike database: its rows stand apart with their own credit and the offer of the database.
 * A train the stops above list too is shown once, there. A departure without a prediction says it is the timetable's.
 */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead, instant } from "../../blocks/common.js";
import { ageHtml, blockHtml, clockOf, credits, failedBlock, headHtml, joined, type Obj, radiusText, rowsHtml, whereHtml } from "../../blocks/context-block.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { sourceFreshHtml } from "../../blocks/motorway-card.js";
import { t } from "../../i18n/index.js";
import { TAGS, atEleven } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

const ID = "pcard-coaches";
/** A name with its hole filled by a name of the answer, which is no text to translate. */
const named = (text: string, hole: string, name: string): string => esc(fill(text, { [hole]: "\u0000" })).replace("\u0000", () => nameHtml(name));
const lineKey = (v: unknown): string => (str(v) ?? "").replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();

/** Whether a stop's board above lists this train too: the same line at the same planned time. */
function onBoard(x: Obj, boards: readonly Obj[]): boolean {
  const line = lineKey(x["line"]);
  const at = instant(x["planned"])?.getTime();
  if (x["vehicle"] !== "train" || line === "") return false;
  return boards.some((b) => b["mode"] !== "bus" && instant(b["plannedAt"])?.getTime() === at && lineKey(b["line"]) === line);
}

/** When it leaves: cancelled, on time, late or early by the operator's prediction, else the timetable's time. */
function stateText(lang: Lang, x: Obj): string {
  const s = BLOCKS_COPY[lang].place.stations;
  if (x["cancelled"] === true) return s.cancelled;
  const delay = num(x["delayMinutes"]);
  const expected = instant(x["expected"]);
  if (delay === null || expected === null) return s.timetable;
  if (delay === 0) return s.onTime;
  if (delay < 0) return fill(s.early, { m: numberFormat(TAGS[lang]).format(-delay) });
  return atEleven(fill(BLOCKS_COPY[lang].place.city.coaches.delayed, { n: numberFormat(TAGS[lang]).format(delay), t: clockOf(lang, expected) }));
}

function departureRow(lang: Lang, x: Obj, planned: Date, now: Date): string {
  const w = BLOCKS_COPY[lang].place.city.coaches;
  const stop = isObj(x["stop"]) ? x["stop"] : {};
  const line = str(x["line"]);
  const to = str(x["destination"]);
  const from = str(stop["name"]);
  const operator = str(x["operator"]);
  const vehicle = [esc(x["vehicle"] === "train" ? w.train : w.coach), line === null ? "" : nameHtml(line), to === null ? "" : named(w.to, "x", to)].filter((x) => x !== "").join(" ");
  const parts = [`<time datetime="${esc(planned.toISOString())}">${esc(berlinWhen(lang, planned, now))}</time>`, vehicle, `<span class="pcard__state">${esc(stateText(lang, x))}</span>`, from === null ? "" : named(w.from, "s", from), operator === null ? "" : nameHtml(operator)];
  return `<li>${joined(parts)}${whereHtml(lang, stop)}</li>`;
}

/** The departures still to come that the answer credits and the stops above do not list, in the answer's order. */
function upcoming(r: BlockRead, rows: readonly Obj[], boards: readonly Obj[], now: Date): readonly { readonly x: Obj; readonly planned: Date }[] {
  return rows.flatMap((x) => {
    const planned = instant(x["planned"]);
    if (planned === null || !credits(r, x["sourceFamily"]) || (x["vehicle"] !== "coach" && x["vehicle"] !== "train") || onBoard(x, boards)) return [];
    // a kept answer may hold a departure that has left
    const leaves = instant(x["expected"]) ?? planned;
    return leaves.getTime() < now.getTime() - 60_000 ? [] : [{ x, planned }];
  });
}

/** The share-alike offer of each database the rows come from, by its own licence, linked as the answer's credit links it. */
function offersHtml(lang: Lang, r: BlockRead, families: ReadonlySet<string>): string {
  const lines = r.meta.attribution.flatMap((a) => {
    const url = a.shareAlikeOffer;
    if (!families.has(a.family) || !a.shareAlike || url === null || !/^https:\/\//u.test(url)) return [];
    const link = `<a href="${esc(url)}">${esc(t(lang, "ask.offerLink"))}</a>`;
    const text = esc(fill(BLOCKS_COPY[lang].place.city.coaches.offer, { lic: a.licence, link: "\u0000" })).replace("\u0000", () => link);
    return [`<p class="tile__licence">${text}</p>`];
  });
  return lines.length === 0 ? "" : `<div class="pcard__nearsrc">${[...new Set(lines)].join("")}</div>`;
}

/**
 * The block after the public transport card's own rows; "" while the API does not offer it, and where none leaves.
 * `boards`: the departures the card's own stops list.
 */
export function coachesHtml(lang: Lang, r: BlockRead | null | undefined, boards: readonly Obj[], now: Date): string {
  if (r === undefined) return "";
  const w = BLOCKS_COPY[lang].place.city.coaches;
  const radiusM = r !== null && isObj(r.data) ? num(r.data["radiusM"]) : null;
  if (r === null || !isObj(r.data) || radiusM === null) return failedBlock(lang, ID, w.title);
  const rows = upcoming(r, objs(r.data["departures"]), boards, now);
  if (rows.length === 0) return "";
  const families = new Set(rows.map(({ x }) => String(x["sourceFamily"])));
  const predicted = rows.map(({ x }) => x["predictedAt"]).filter((t) => instant(t) !== null);
  // the predictions' own time, else the timetable's
  const age = predicted.length > 0 ? ageHtml(lang, predicted, now) : [...families].map((f) => sourceFreshHtml(lang, r, now, f)).filter((x) => x !== "").map((x) => `<p class="pcard__note">${x}</p>`).join("");
  const body = headHtml(ID, fill(w.lead, { d: radiusText(lang, radiusM) })) + rowsHtml(lang, rows.map(({ x, planned }) => departureRow(lang, x, planned, now)), ID) + age;
  return blockHtml(lang, r, now, body, families, offersHtml(lang, r, families));
}
