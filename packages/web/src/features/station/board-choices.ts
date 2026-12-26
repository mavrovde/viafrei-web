/** The choices a board's answer offers (`BoardWindow.choices`, asked with `choices=true`): each with how many rows it keeps under the other choices. */
import { count, isObj, nonBlank } from "../../shared/json.js";
import { BOARD_TRAVEL, type BoardTravel } from "./board-filter.js";

export type PlaceKind = "track" | "stop" | "stand" | "plain";
export type BoardChoices = {
  readonly total: number;
  readonly travel: readonly { readonly mode: BoardTravel; readonly n: number }[];
  readonly places: readonly { readonly value: string; readonly kind: PlaceKind; readonly key: string; readonly n: number }[];
  readonly destinations: readonly { readonly name: string; readonly n: number }[];
  readonly names: readonly string[];
  readonly issues: number;
  readonly stepFree: number | null;
  readonly dropped: { readonly value: string; readonly kind: PlaceKind | null; readonly key: string | null } | null;
};

const KINDS: readonly PlaceKind[] = ["track", "stop", "stand", "plain"];
const kindOf = (v: unknown): PlaceKind | null => (typeof v === "string" && (KINDS as readonly string[]).includes(v) ? (v as PlaceKind) : null);

/** The `BoardWindow.choices` of a board's answer; null when it holds none or a part is not of its shape. */
export function boardChoicesOf(data: unknown): BoardChoices | null {
  const c = isObj(data) && isObj(data["window"]) ? data["window"]["choices"] : null;
  if (!isObj(c)) return null;
  const total = count(c["total"]);
  const issues = count(c["issues"]);
  const stepFree = c["stepFree"] === null ? null : count(c["stepFree"]);
  if (total === null || issues === null || (stepFree === null && c["stepFree"] !== null)) return null;
  const list = (k: string): readonly Record<string, unknown>[] | null => (Array.isArray(c[k]) ? (c[k] as unknown[]).filter(isObj) : null);
  const travel = list("travel");
  const places = list("places");
  const destinations = list("destinations");
  const names = Array.isArray(c["names"]) ? (c["names"] as unknown[]).flatMap((x) => (nonBlank(x) === null ? [] : [x as string])) : null;
  if (travel === null || places === null || destinations === null || names === null) return null;
  const d = c["dropped"];
  return {
    total,
    issues,
    stepFree,
    names,
    travel: travel.flatMap((x) => {
      const n = count(x["n"]);
      return typeof x["mode"] === "string" && (BOARD_TRAVEL as readonly string[]).includes(x["mode"]) && n !== null && n > 0 ? [{ mode: x["mode"] as BoardTravel, n }] : [];
    }),
    places: places.flatMap((x) => {
      const n = count(x["n"]);
      const value = nonBlank(x["value"]);
      const kind = kindOf(x["kind"]);
      const key = nonBlank(x["key"]);
      return value === null || kind === null || key === null || n === null || n === 0 ? [] : [{ value, kind, key, n }];
    }),
    destinations: destinations.flatMap((x) => {
      const n = count(x["n"]);
      const name = nonBlank(x["name"]);
      return name === null || n === null || n === 0 ? [] : [{ name, n }];
    }),
    dropped: isObj(d) && nonBlank(d["value"]) !== null ? { value: d["value"] as string, kind: kindOf(d["kind"]), key: nonBlank(d["key"]) } : null,
  };
}
