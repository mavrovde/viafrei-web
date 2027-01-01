/** What the card of the lifts says, as data: each unit's place, state and reason, and which units stand open. */
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { showsOriginal } from "../../i18n/original.js";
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

/** One way to tell a unit: where it is, in its publisher's words with the answer's translation of them, or its number. */
type UnitName = { readonly place: string; readonly translation: unknown } | { readonly number: string };

/**
 * The names of a lift or an escalator (`StationFacility`) from its own row, the best first. A source whose terms ask
 * that its description is not shown (`descriptionShown` false) is told by its label. Every other unit is told by where
 * it is: `place`, which leaves out the unit's kind and number, else the whole `position`, which an answer without
 * `place` (viafrei-api before 2.42) gives alone; then by its number, which goes first where the answer itself says that
 * another unit of the station has its position too.
 */
function unitNamesOf(x: Row): readonly UnitName[] {
  const placed = (place: string | null, translation: unknown): readonly UnitName[] => (place === null ? [] : [{ place, translation }]);
  const numbered = (number: string | null): readonly UnitName[] => (number === null ? [] : [{ number }]);
  const number = numbered(str(x["equipmentNo"]));
  if (x["descriptionShown"] === false) return [...numbered(str(x["label"])), ...number];
  const position = placed(str(x["position"]), x["positionTranslation"]);
  const place = placed(str(x["place"]), x["placeTranslation"]);
  // a position that says no more than the kind and the number gives no place, and is none itself
  const places = "place" in x ? (place.length === 0 ? [] : [...place, ...position]) : position;
  return x["nameShared"] === true ? [...number, ...places] : [...places, ...number];
}

/**
 * The name of each unit of one answer: the first of its names (`unitNamesOf`) that no other unit there can read too, so
 * two lifts to one platform are told by their whole positions, or else by their numbers; its first name where every one
 * is shared. `read` prints a name, null when it cannot be told; `said` is what a reader has of it.
 */
export function namesApart<W>(rows: readonly Row[], read: (n: UnitName) => W | null, said: (w: W, x: Row) => string): readonly (W | null)[] {
  const named = rows.map((x) => unitNamesOf(x).map(read).filter((w) => w !== null).map((w) => ({ w, said: said(w, x) })));
  const units = new Map<string, number>();
  for (const names of named) for (const t of new Set(names.map((n) => n.said))) units.set(t, (units.get(t) ?? 0) + 1);
  return named.map((names) => (names.find((n) => units.get(n.said) === 1) ?? names[0])?.w ?? null);
}

/** A unit's name: its publisher's words on the German page, their translation on every other, or else its tracks; its number. */
function nameWords(lang: Lang, n: UnitName): LiftWords | null {
  const l = BLOCKS_COPY[lang].station.live;
  if ("number" in n) return { text: fill(l.liftNumber, { n: n.number }) };
  if (showsOriginal(lang)) return { text: n.place };
  const tracks = liftTracks(n.place);
  return foreignOf(lang, n.place, n.translation) ?? (tracks.length > 0 ? { text: fill(l.liftPlatform, { p: tracks.join("/") }) } : null);
}

/** The units of one answer, each told apart from the others of its kind; a reason only while it is out of service. */
export function liftRowsOf(lang: Lang, rows: readonly Row[]): readonly LiftRow[] {
  const kindOf = (x: Row): string => str(x["kind"]) ?? "other";
  const places = namesApart(rows, (n) => nameWords(lang, n), (w, x) => `${kindOf(x)} ${"text" in w ? w.text : String(foreignWords(lang, w.foreign))}`);
  return rows.map((x, i) => {
    const said = str(x["state"]);
    const state = said === "inactive" || said === "active" ? said : "unknown";
    const why = state === "inactive" ? str(x["stateExplanation"]) : null;
    const reason = why === null ? null : showsOriginal(lang) ? { text: why } : foreignOf(lang, why, x["stateExplanationTranslation"]);
    return { kind: kindOf(x), state, place: places[i] ?? null, reason };
  });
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
