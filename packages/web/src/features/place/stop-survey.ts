/** What a stop has besides its departures: what a step-free survey counted there, and its lifts and escalators. */
import { esc } from "@viafrei/design";
import { sourceNameOf } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, type Plural, pluralWith } from "../../blocks/copy.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { isKvbUnit, kvbUnitLabel } from "../../lib/kvb-units.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

/** The city survey publishers, named as their own credit lines name them. */
const SURVEY_PUBLISHER: Readonly<Record<string, string>> = { dresden_bf_haltestellen: "Landeshauptstadt Dresden", muenster_bf_haltestellen: "Stadtwerke Münster", vbb_haltestellenzugaenge: "VBB" };
/** The national survey's two lists, labelled as the national one's and with their checked state. */
const NATIONAL_SURVEYS: ReadonlySet<string> = new Set(["bfrk_spnv", "bfrk_oepnv"]);

/**
 * The survey's line ("Erhebung VBB: 3 Aufzüge"): a survey, never a working lift. A city's publisher states no data
 * status, so it is named, never called checked; one the site has no words for is named by its credit line. Null when the
 * answer carries no survey that counted something.
 */
function surveyLine(lang: Lang, survey: unknown, attribution: readonly Attribution[]): string | null {
  const source = isObj(survey) ? survey["source"] : null;
  if (!isObj(survey) || typeof source !== "string") return null;
  const v = BLOCKS_COPY[lang].place.stations.survey;
  const boarding = isObj(survey["boarding"]) ? survey["boarding"] : {};
  const count = (word: Plural, stated: unknown): string | null => {
    const n = num(stated);
    return n === null || n <= 0 ? null : pluralWith(lang, word, n, { n });
  };
  const counted = [
    survey["stepFree"] === "yes" ? v.stepFreeYes : survey["stepFree"] === "partial" ? v.stepFreePartial : null,
    count(v.boardingLevel, boarding["level"]),
    count(v.boardingLimited, boarding["limited"]),
    count(v.boardingNone, boarding["none"]),
    count(v.lifts, survey["lifts"]),
    count(v.ramps, survey["ramps"]),
    count(v.guidance, survey["guidance"]),
  ].filter((t): t is string => t !== null);
  if (counted.length === 0) return null;
  const credited = NATIONAL_SURVEYS.has(source) ? undefined : attribution.find((a) => a.family === source);
  const by = SURVEY_PUBLISHER[source] ?? (credited === undefined ? undefined : sourceNameOf(credited));
  const label = by !== undefined ? fill(v.labelBy, { by }) : survey["validated"] === true ? v.labelChecked : v.label;
  return `${label}: ${counted.join(", ")}`;
}

type Unit = { readonly kind: string; readonly isOut: boolean; readonly name: string; readonly family: string | null };
/** A stop's lifts and escalators, each named as the station page names it: its position (a KVB unit by its own label), else its number. */
const unitsOf = (facilities: unknown): readonly Unit[] =>
  objs(isObj(facilities) ? facilities["facilities"] : null).map((u) => {
    const [family, id, position] = [str(u["sourceFamily"]), str(u["id"]) ?? "", str(u["position"])];
    const name = isKvbUnit(family) ? kvbUnitLabel(id, position) : (position ?? str(u["equipmentNo"]));
    return { kind: str(u["kind"]) ?? "other", isOut: u["state"] === "inactive", name: name ?? id, family };
  });

/** What the stop's one closed disclosure says. */
type StopEquipment = {
  readonly survey: string | null;
  /** How many units are out of service, a text for each kind: said without opening anything. */
  readonly down: readonly string[];
  /** Those units by name. */
  readonly out: readonly string[];
  /** The sources of what is said. */
  readonly families: readonly string[];
};
/** `survey` and `facilities` as `listStopBoards` answers them for a stop; null when neither says anything. */
export function stopEquipment(lang: Lang, survey: unknown, facilities: unknown, attribution: readonly Attribution[]): StopEquipment | null {
  const s = BLOCKS_COPY[lang].place.stations;
  const units = unitsOf(facilities);
  const surveyed = surveyLine(lang, survey, attribution);
  if (surveyed === null && units.length === 0) return null;
  const out = units.filter((u) => u.isOut);
  const words: Readonly<Record<string, string>> = s.facility;
  const kinds = [...new Set(units.map((u) => u.kind))].filter((k) => out.some((u) => u.kind === k));
  const down = kinds.map((k) => `${words[k] ?? words["other"] ?? k}: ${String(out.filter((u) => u.kind === k).length)} ${s.outOfService}`);
  const source = surveyed !== null && isObj(survey) ? str(survey["source"]) : null;
  return { survey: surveyed, down, out: out.map((u) => u.name), families: [...(source === null ? [] : [source]), ...units.flatMap((u) => u.family ?? [])] };
}

export function equipmentHtml(lang: Lang, e: StopEquipment | null): string {
  if (e === null) return "";
  const s = BLOCKS_COPY[lang].place.stations;
  const parts = [...(e.survey === null ? [] : [esc(e.survey)]), ...(e.out.length === 0 ? [] : [`<strong>${esc(s.outOfService)}:</strong> ${esc(e.out.join(", "))}`])];
  const summary = `${esc(s.facilities)}${e.down.length === 0 ? "" : ` · <strong>${esc(e.down.join(", "))}</strong>`}`;
  return `<details class="pcard__more"><summary class="pcard__moresum">${summary}</summary><div class="pcard__morebody"><span class="pcard__sub pcard__fac">${parts.join(" · ")}</span></div></details>`;
}
