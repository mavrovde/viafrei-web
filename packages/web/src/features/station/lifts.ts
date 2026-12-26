/** The card of the lifts and escalators, and their counts for the page's first block and chips. */
import { esc, PAGE_HEAD_COPY } from "@viafrei/design";
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { showsOriginal } from "../../i18n/original.js";
import { PAGE_ROWS, pagedRows, PHONE_ROWS } from "../../lib/card-rows.js";
import { isKvbUnit, kvbUnitLabel } from "../../lib/kvb-units.js";
import { fillHtml } from "../../shared/html.js";
import { int, isObj, str } from "../../shared/json.js";
import { foreignHtml, foreignNotes, type ForeignText, translationOf } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { card, footOf, germanCard, headSign, leadP } from "./card-parts.js";
import { STATION_AROUND_ROWS } from "./rules.js";

const LIFT_SYM: Readonly<Record<string, string>> = { elevator: "🛗", escalator: "↗", travelator: "→" };

/** The tracks a lift's German position names ("zu Gleis 1", "Gleis 3/4", "Gleise 5 und 6"), in order; none when it names none. */
function liftTracks(position: string): readonly string[] {
  const m = /\bGleis(?:e|en)?\s+(\d+[a-z]?(?:\s*(?:\/|,|und|-|–|bis)\s*\d+[a-z]?)*)/iu.exec(position);
  return m === null ? [] : [...m[1]!.matchAll(/\d+[a-z]?/giu)].map((t) => t[0]);
}

/** The lifts and escalators (`listStationFacilities`): out of service first (the API's order), each with its state. */
export function liftsCard(lang: Lang, r: BlockRead | null, slug: string | null, now: Date): string {
  const l = BLOCKS_COPY[lang].station.live;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["facilities"])) return card(lang, "lifts", l.liftsTitle, leadP(l.liftsError));
  const counts = isObj(r.data["counts"]) ? r.data["counts"] : {};
  const out = int(counts["inactive"]) ?? 0;
  const total = out + (int(counts["active"]) ?? 0) + (int(counts["unknown"]) ?? 0);
  const rows = r.data["facilities"].filter(isObj);
  if (rows.length === 0) return card(lang, "lifts", l.liftsTitle, leadP(l.liftsNone) + staleHtml(lang, r, now), footOf(lang, r), false, headSign(lang, r, now));
  const kinds = l.liftKind as Readonly<Record<string, string>>;
  // the lifts' texts the list prints translated: plain in each row, and said once under the list to be automatic translations
  const shownTexts = new Map<string, ForeignText>();
  const translated = (original: string, v: unknown): string | null => {
    const t: ForeignText = { original, translation: translationOf(v) };
    const said = foreignHtml(lang, t, { marked: false });
    if (said !== null) shownTexts.set(original, t);
    return said;
  };
  const item = (x: Record<string, unknown>): string => {
    const kind = str(x["kind"]) ?? "other";
    const state = str(x["state"]) ?? "unknown";
    // #1147b, #487: a Köln Stadtbahn unit is shown by its Kennung (stop area and unit, "011-51"), never by KVB's own
    // description (its marks condition: the publisher is named by its credit line alone)
    const kvb = isKvbUnit(str(x["sourceFamily"]));
    const no = kvb ? (kvbUnitLabel(str(x["id"]) ?? "", str(x["position"])) ?? str(x["equipmentNo"])) : str(x["equipmentNo"]);
    const pos = str(x["position"]);
    // today's `placeOf`: the publisher's German words on the German page (never KVB's: its tracks, else its number);
    // on every other page the translation of those words, else its tracks (or its number)
    const tracks = pos === null || x["nameShared"] === true ? [] : liftTracks(pos);
    const byTracks = tracks.length > 0 ? fill(l.liftPlatform, { p: tracks.join("/") }) : no !== null ? fill(l.liftNumber, { n: no }) : "";
    const where = showsOriginal(lang) && !kvb ? (pos !== null && x["nameShared"] !== true ? pos : no !== null ? fill(l.liftNumber, { n: no }) : (pos ?? "")) : byTracks;
    const placed = kvb || pos === null || x["nameShared"] === true ? null : translated(pos, x["positionTranslation"]);
    const word =
      state === "inactive"
        ? `<strong class="stlive__out"><span class="stpage__sym" aria-hidden="true">⛔</span>${esc(l.platformLift.out)}</strong>`
        : state === "active"
          ? `<span class="stlive__ok"><span class="stpage__sym" aria-hidden="true">✓</span>${esc(l.platformLift.ok)}</span>`
          : `<span><span class="stpage__sym" aria-hidden="true">?</span>${esc(l.liftUnknown)}</span>`;
    const why = state === "inactive" ? str(x["stateExplanation"]) : null;
    const reason = why === null ? null : showsOriginal(lang) ? esc(why) : translated(why, x["stateExplanationTranslation"]);
    return `<li class="stlive__lift stlive__lift--${state === "inactive" || state === "active" ? state : "unknown"}"><span class="stpage__sym" aria-hidden="true">${LIFT_SYM[kind] ?? "▪"}</span><strong>${esc(kinds[kind] ?? kinds["other"] ?? kind)}</strong> ${placed === null ? (where === "" ? "" : `${esc(where)}: `) : `${placed}: `}${word}${reason === null ? "" : ` · ${fillHtml(l.liftReason, { r: reason })}`}</li>`;
  };
  // #1094 (owner 2026-10-27: no limit on lifts): every unit stays in the page. #1175 (0.11.7's digest card): those out of
  // service first and open, an unknown state open too (never counted as working); the working ones behind one fold. When every
  // unit works, the first `STATION_AROUND_ROWS` stand in view (owner 2026-12-22: a card's first rows always do)
  const stateOf = (x: Record<string, unknown>): string => str(x["state"]) ?? "unknown";
  const list = (xs: readonly Record<string, unknown>[]): string => `<ul class="stpage__list stlive__lifts">${xs.map(item).join("")}</ul>`;
  const active = rows.filter((x) => stateOf(x) === "active");
  const broken = rows.filter((x) => stateOf(x) === "inactive");
  const others = [...broken, ...rows.filter((x) => stateOf(x) !== "active" && stateOf(x) !== "inactive")];
  const open = others.length > 0 ? others : active.slice(0, STATION_AROUND_ROWS);
  const working = others.length > 0 ? active : active.slice(STATION_AROUND_ROWS);
  const fold =
    working.length === 0
      ? ""
      : `<details class="pcard__more"><summary class="pcard__moresum">${esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: `${String(working.length)} ${l.platformLift.ok}` }))}</summary><div class="pcard__morebody">${list(working)}</div></details>`;
  const body = leadP(fill(l.liftsLead, { n: total })) + (open.length === 0 ? "" : pagedRows(lang, open.map(item), '<ul class="stpage__list stlive__lifts">', Math.max(PAGE_ROWS, broken.length), "station-lifts-rest", PHONE_ROWS < 1 ? 0 : Math.max(PHONE_ROWS, broken.length))) + fold;
  const notes = foreignNotes(lang, [...shownTexts.values()], { href: germanCard(slug, "lifts"), of: l.liftsTitle, germanOnly: "" }).map((n) => `<p class="pcard__note">${n}</p>`).join("");
  return card(lang, "lifts", l.liftsTitle, body + notes + staleHtml(lang, r, now), footOf(lang, r, rows.map((x) => x["sourceFamily"])), out > 0, headSign(lang, r, now));
}

/** The lifts read's counts: out of service, and all; null when it failed. */
export function liftCountsOf(lifts: BlockRead | null): { readonly out: number; readonly units: number } | null {
  const counts = lifts !== null && isObj(lifts.data) && isObj(lifts.data["counts"]) ? lifts.data["counts"] : null;
  if (counts === null) return null;
  const out = int(counts["inactive"]) ?? 0;
  return { out, units: out + (int(counts["active"]) ?? 0) + (int(counts["unknown"]) ?? 0) };
}
