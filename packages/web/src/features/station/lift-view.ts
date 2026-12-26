/** What the card of the lifts says, as data: each unit's place, state and reason, and which units stand open. */
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { showsOriginal } from "../../i18n/original.js";
import { isKvbUnit, kvbUnitLabel } from "../../lib/kvb-units.js";
import { str } from "../../shared/json.js";
import { type ForeignText, foreignWords, translationOf } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import type { Row } from "./card-parts.js";
import { STATION_AROUND_ROWS } from "./rules.js";

/** The words of a row: printed as they are, or the publisher's German ones printed translated. */
export type LiftWords = { readonly text: string } | { readonly foreign: ForeignText };
export type LiftRow = { readonly kind: string; readonly state: "active" | "inactive" | "unknown"; readonly place: LiftWords | null; readonly reason: LiftWords | null };

/** The tracks a lift's German position names ("zu Gleis 1", "Gleis 3/4", "Gleise 5 und 6"), in order; none when it names none. */
function liftTracks(position: string): readonly string[] {
  const m = /\bGleis(?:e|en)?\s+(\d+[a-z]?(?:\s*(?:\/|,|und|-|–|bis)\s*\d+[a-z]?)*)/iu.exec(position);
  return m === null ? [] : [...m[1]!.matchAll(/\d+[a-z]?/giu)].map((t) => t[0]);
}

/** A German text on a page in another language; null while it has no translation to print. */
function foreignOf(lang: Lang, original: string, translation: unknown): LiftWords | null {
  const foreign: ForeignText = { original, translation: translationOf(translation) };
  return foreignWords(lang, foreign) === null ? null : { foreign };
}

/**
 * Where a unit is: the publisher's German words on the German page (never KVB's: its tracks, else its number); on every
 * other page the translation of those words, else its tracks (or its number). #1147b, #487: a Köln Stadtbahn unit is
 * said by its Kennung (stop area and unit, "011-51"), never by KVB's own description (its marks condition: the publisher
 * is named by its credit line alone).
 */
function liftPlaceOf(lang: Lang, x: Row): LiftWords | null {
  const l = BLOCKS_COPY[lang].station.live;
  const kvb = isKvbUnit(str(x["sourceFamily"]));
  const position = str(x["position"]);
  const no = kvb ? (kvbUnitLabel(str(x["id"]) ?? "", position) ?? str(x["equipmentNo"])) : str(x["equipmentNo"]);
  const number = no === null ? null : fill(l.liftNumber, { n: no });
  // a position another unit of the station has too tells no unit from the other
  const own = x["nameShared"] === true ? null : position;
  const words = (text: string | null): LiftWords | null => (text === null ? null : { text });
  if (showsOriginal(lang) && !kvb) return words(own ?? number ?? position);
  const tracks = own === null ? [] : liftTracks(own);
  return (kvb || own === null ? null : foreignOf(lang, own, x["positionTranslation"])) ?? words(tracks.length > 0 ? fill(l.liftPlatform, { p: tracks.join("/") }) : number);
}

/** One unit of the answer; its reason only while it is out of service. */
export function liftRowOf(lang: Lang, x: Row): LiftRow {
  const said = str(x["state"]);
  const state = said === "inactive" || said === "active" ? said : "unknown";
  const why = state === "inactive" ? str(x["stateExplanation"]) : null;
  const reason = why === null ? null : showsOriginal(lang) ? { text: why } : foreignOf(lang, why, x["stateExplanationTranslation"]);
  return { kind: str(x["kind"]) ?? "other", state, place: liftPlaceOf(lang, x), reason };
}

/**
 * Which units stand open and which behind the fold. #1094 (owner 2026-10-27: no limit on lifts): every unit stays in
 * the page. #1175: those out of service first and open, an unknown state open too (never counted as working); the
 * working ones behind one fold. When every unit works, the first `STATION_AROUND_ROWS` stand in view (owner
 * 2026-12-22: a card's first rows always do). `out`: how many of the open ones are out of service.
 */
export function liftListsOf(rows: readonly LiftRow[]): { readonly open: readonly LiftRow[]; readonly working: readonly LiftRow[]; readonly out: number } {
  const of = (state: LiftRow["state"]): readonly LiftRow[] => rows.filter((x) => x.state === state);
  const active = of("active");
  const broken = of("inactive");
  const others = [...broken, ...of("unknown")];
  return others.length > 0 ? { open: others, working: active, out: broken.length } : { open: active.slice(0, STATION_AROUND_ROWS), working: active.slice(STATION_AROUND_ROWS), out: 0 };
}

/** The German texts the rows print translated, each once. */
export function translatedTexts(rows: readonly LiftRow[]): readonly ForeignText[] {
  const texts = rows.flatMap((x) => [x.place, x.reason]).flatMap((w) => (w !== null && "foreign" in w ? [w.foreign] : []));
  return [...new Map(texts.map((t) => [t.original, t])).values()];
}
