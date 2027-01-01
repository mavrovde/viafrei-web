/**
 * What a place is called, the one sentence of every list: its own name; without one its kind, its operator or else its
 * brand, and where it is ("near" a street that is not its own, never "in" it: it may be the next one). Where neither
 * operator nor brand is stated, that is said: withheld and privately run are never called unknown.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { objOf, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { kindWord } from "./kind.js";

type Row = Readonly<Record<string, unknown>>;

/** Why no operator is shown: one is stated and is withheld, or all that is stated is that the place is privately run. */
export type OperatorMark = "withheld" | "private";
/** What tells a place from the others of a list. */
export type Called = {
  readonly name: string | null;
  readonly kind: string | null;
  readonly category: string | null;
  /** Its operator, else its brand. */
  readonly by: string | null;
  readonly mark: OperatorMark | null;
  /** Its own street, with its number. */
  readonly street: string | null;
  readonly nearStreet: string | null;
  /** The row states anything else of it: its hours, a price, who may use it. */
  readonly more: boolean;
};

export function operatorMarkOf(x: Row): OperatorMark | null {
  const more = objOf(x["moreFacts"]);
  if (more?.["operator_withheld"] === "yes") return "withheld";
  return more?.["operator_private"] === "yes" ? "private" : null;
}

function streetOf(x: Row): string | null {
  const a = objOf(x["address"]) ?? x;
  const street = str(a["street"]);
  return street === null ? null : [street, str(a["number"] ?? a["houseNo"] ?? a["houseNumber"])].filter((t) => t !== null).join(" ");
}

/** What a row may state of a place beside its name, its operator and where it is. */
const MORE = ["openingHours", "fee", "maxStay", "maxHeight", "payment", "capacityTotal", "capacityDisabled", "capacityTruck", "occupancy", "forecast", "amenities", "wheelchair", "cuisine", "phone", "website", "note", "whoMayPark", "forVehicles",
  "openingState", "openUntil", "opensAt", "addressText", "access", "terms", "chargePoints", "summary", "bestPrice", "bay", "prices"] as const;
/** Members that say nothing of the place: why there is no operator, whose reading it is and of when. */
const ASIDE: ReadonlySet<string> = new Set(["operator_withheld", "operator_private", "sourceFamily", "observedAt", "unchangedSince", "asOf"]);
/** Members whose "no" is a fact too: nothing is charged, no card is needed. */
const NO_COUNTS: ReadonlySet<string> = new Set(["charged", "card", "free", "open247", "public"]);
const UNSAID: ReadonlySet<unknown> = new Set(["unknown", "not_stated"]);
/** Whether a value says anything: an empty text and "unknown" do not, nor a list or an object of nothing else. */
function says(v: unknown, name = ""): boolean {
  if (Array.isArray(v)) return v.some((x) => says(x));
  if (typeof v === "object" && v !== null) return Object.entries(v).some(([k, x]) => !ASIDE.has(k) && says(x, k));
  if (typeof v === "boolean") return v || NO_COUNTS.has(name);
  return typeof v === "number" || (str(v) !== null && !UNSAID.has(v));
}

/** `kind`: that of a list which holds one kind alone, whose rows do not state it. */
export const calledOf = (x: Row, kind: string | null = str(x["kind"])): Called => ({
  name: str(x["name"]),
  kind,
  category: str(x["category"]),
  by: str(x["operator"]) ?? str(x["brand"]),
  mark: operatorMarkOf(x),
  street: streetOf(x),
  nearStreet: str(x["nearStreet"]),
  more: MORE.some((k) => says(x[k])) || says(x["moreFacts"]),
});

/** What the line of a list says already beside the name. */
type Beside = { readonly kind?: boolean; readonly street?: boolean };
type Part = { readonly text: string; readonly html: string };
const word = (text: string): Part => ({ text, html: esc(text) });
const proper = (text: string): Part => ({ text, html: nameHtml(text) });

/** Where nobody is named: that it is withheld or private, else that it is unknown; that the details are, where nothing at all is stated of the place. */
function unsaidOf(lang: Lang, c: Called): Part {
  const w = BLOCKS_COPY[lang].facts.unnamed;
  if (c.mark !== null) return word(w[c.mark]);
  return word(c.street === null && c.nearStreet === null && !c.more ? w.details : w.operator);
}
function whereOf(lang: Lang, c: Called, beside: Beside): readonly Part[] {
  if (c.street !== null) return beside.street === true ? [] : [proper(c.street)];
  if (c.nearStreet === null) return [];
  const { near } = BLOCKS_COPY[lang].facts.unnamed;
  return [{ text: fill(near, { street: c.nearStreet }), html: fillHtml(near, { street: nameHtml(c.nearStreet) }) }];
}
function partsOf(lang: Lang, c: Called, beside: Beside): readonly Part[] {
  if (c.name !== null) return [proper(c.name)];
  const kind = beside.kind === true ? [] : [word(kindWord(lang, c.kind, c.category))];
  const where = whereOf(lang, c, beside);
  return c.by === null ? [...kind, ...where, unsaidOf(lang, c)] : [...kind, proper(c.by), ...where];
}

/** As text, for a label or a search hit. */
export const placeName = (lang: Lang, c: Called): string => partsOf(lang, c, {}).map((p) => p.text).join(", ");
/** As markup, its proper names kept from translation. */
export const placeNameHtml = (lang: Lang, c: Called, beside: Beside = {}): string => partsOf(lang, c, beside).map((p) => p.html).join(", ");
