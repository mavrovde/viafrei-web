/**
 * Who may use a place and for which vehicles it is, from the API's closed lists (`whoMayPark`, `forVehicles`). A value the
 * site does not know, and one it cannot read, is a rule nobody here can name: said as that, never as open to everybody.
 */
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { TAGS } from "../../lib/dates.js";
import { listFormat } from "../../lib/intl-formats.js";
import { strs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

type Row = Readonly<Record<string, unknown>>;
/** The values stated, each once; null: the source states none; undefined: the answer does not have the field. */
type Stated = readonly string[] | null | undefined;
export type Rule = { readonly who: Stated; readonly vehicles: Stated; /** It was read from the place's name alone. */ readonly byName: boolean; /** The place's access states it, alone. */ readonly byAccess: boolean };

/** What stands for a value that is no text: in no list, so said as a rule we do not know. */
const UNKNOWN = "";

function statedOf(v: unknown): Stated {
  if (v === undefined) return undefined;
  if (v === null || (Array.isArray(v) && v.length === 0)) return null;
  const values = Array.isArray(v) ? v : [v];
  return [...new Set(values.map((x) => (typeof x === "string" && x !== "" ? x : UNKNOWN)))];
}
export function ruleOf(x: Row): Rule {
  const by = strs(x["ruleStatedBy"]);
  return { who: statedOf(x["whoMayPark"]), vehicles: statedOf(x["forVehicles"]), byName: by.includes("name") && !by.includes("access"), byAccess: by.includes("access") && !by.includes("name") };
}

/** The words of the values that have one of their own. */
const wordsOf = (words: Readonly<Record<string, string>>, values: readonly string[]): readonly string[] => values.flatMap((v) => (Object.hasOwn(words, v) ? (words[v] ?? []) : []));

/**
 * The rule in the page's words, "only for customers, only for lorries"; "by its name" where only the name says it; null
 * when none is stated. "Public" is never said beside a rule nobody here can name: it would promise too much.
 */
export function ruleText(lang: Lang, r: Rule): string | null {
  const c = BLOCKS_COPY[lang].facts.rule;
  const [who, vehicles] = [r.who ?? [], r.vehicles ?? []];
  const list = (words: readonly string[]): string => listFormat(TAGS[lang], { type: "conjunction" }).format(words);
  // who has business there, a rule of the road, where the access alone states it: a name ("Besucherparkplatz"), also beside
  // an access of another kind, says visitors
  const people = { ...c.groups, visitors: r.byAccess ? c.destination : c.groups.visitors };
  const [groups, kinds] = [wordsOf(people, who), wordsOf(c.vehicles, vehicles)];
  const own: Readonly<Record<string, string>> = { private: groups.length === 0 ? c.private : c.ground, not_public: c.not_public, other: c.other };
  const known = new Set([...Object.keys(c.groups), ...Object.keys(own), "public"]);
  const unknown = who.some((v) => !known.has(v));
  const everybody = who.includes("public") && !unknown;
  const said = [
    ...(everybody ? [c.public] : []),
    ...(groups.length === 0 ? [] : [fill(everybody ? c.also : c.only, { list: list(groups) })]),
    ...wordsOf(own, who),
    ...(unknown ? [c.unknown] : []),
    ...(kinds.length === 0 ? [] : [fill(c.only, { list: list(kinds) })]),
    ...(kinds.length === vehicles.length ? [] : [c.vehicle]),
  ];
  return said.length === 0 ? null : [...said, ...(r.byName ? [c.byName] : [])].join(", ");
}

/** Whether it is for some people or some vehicles only: such a place is no example of one everybody may use. `vehicle`: the one that asks. */
export const isReserved = ({ who, vehicles }: Rule, vehicle: "car" | "lorry"): boolean =>
  (Array.isArray(who) && !who.includes("public")) || (Array.isArray(vehicles) && !vehicles.includes(vehicle));
