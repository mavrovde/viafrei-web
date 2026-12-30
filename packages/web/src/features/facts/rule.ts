/**
 * Who may use a place and for which vehicles it is, from the API's closed lists (`whoMayPark`, `forVehicles`). A value the
 * site does not know, and one it cannot read, is a rule nobody here can name: said as that, never as open to everybody.
 */
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { strs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

type Row = Readonly<Record<string, unknown>>;
/** The values stated, each once; null: the source states none; undefined: the answer does not have the field. */
type Stated = readonly string[] | null | undefined;
export type Rule = { readonly who: Stated; readonly vehicles: Stated; /** It was read from the place's name alone. */ readonly byName: boolean };

const UNKNOWN = "other";

function statedOf(v: unknown): Stated {
  if (v === undefined) return undefined;
  if (v === null || (Array.isArray(v) && v.length === 0)) return null;
  const values = Array.isArray(v) ? v : [v];
  return [...new Set(values.map((x) => (typeof x === "string" && x !== "" ? x : UNKNOWN)))];
}
export function ruleOf(x: Row): Rule {
  const by = strs(x["ruleStatedBy"]);
  return { who: statedOf(x["whoMayPark"]), vehicles: statedOf(x["forVehicles"]), byName: by.includes("name") && !by.includes("access") };
}

/** The words of the values, those without one of their own as one. */
const wordsOf = (words: Readonly<Record<string, string>> & { readonly other: string }, values: Stated): readonly string[] => [...new Set((values ?? []).map((v) => (Object.hasOwn(words, v) ? (words[v] ?? words.other) : words.other)))];

/** The rule in the page's words, "for customers, for lorries"; null when none is stated. */
export function ruleText(lang: Lang, r: Rule): string | null {
  const c = BLOCKS_COPY[lang].facts;
  const said = [...wordsOf(c.who, r.who), ...wordsOf(c.vehicles, r.vehicles)];
  return said.length === 0 ? null : said.join(", ");
}
/** The same with what it was read from, where that is the name alone. */
export function ruleWithSource(lang: Lang, r: Rule): string | null {
  const said = ruleText(lang, r);
  return said !== null && r.byName ? fill(BLOCKS_COPY[lang].facts.byName, { rule: said }) : said;
}

/** Whether it is for some people or some vehicles only: such a place is no example of one everybody may use. `vehicle`: the one that asks. */
export const isReserved = ({ who, vehicles }: Rule, vehicle: "car" | "lorry"): boolean =>
  (Array.isArray(who) && !who.includes("public")) || (Array.isArray(vehicles) && !vehicles.includes(vehicle));
