/** The readers of a JSON answer's values (`shared/json.ts`): each meaning, and that no other file writes one again. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as json from "../src/shared/json.js";

const VALUES = [undefined, null, 0, 1.5, Number.NaN, Infinity, "", "  ", " a  b\n", "a", true, [], [1], {}, { a: 1 }] as const;
const kept = (read: (v: unknown) => unknown): unknown[] => VALUES.map(read).filter((x) => x !== null);

describe("the readers", () => {
  it("texts: trimmed, as written, not empty, any, on one line", () => {
    expect(kept(json.str)).toEqual(["a  b", "a"]);
    expect(kept(json.nonBlank)).toEqual([" a  b\n", "a"]);
    expect(kept(json.nonEmpty)).toEqual(["  ", " a  b\n", "a"]);
    expect(kept(json.anyText)).toEqual(["", "  ", " a  b\n", "a"]);
    expect(kept(json.oneLine)).toEqual(["a b", "a"]);
  });
  it("numbers are finite, whole or counts; an object is no list and not null", () => {
    expect(kept(json.num)).toEqual([0, 1.5]);
    expect([0, 1.5, -1, "1", Number.NaN].map((v) => [json.isNum(v), json.int(v), json.isCount(v), json.count(v)])).toEqual([
      [true, 0, true, 0], [true, null, false, null], [true, -1, false, null], [false, null, false, null], [false, null, false, null],
    ]);
    expect(["2026-12-25T09:00:00Z", "soon", 5].map(json.isInstant)).toEqual([true, false, false]);
    expect(VALUES.filter(json.isObj)).toEqual([{}, { a: 1 }]);
    expect(kept(json.objOf)).toEqual([{}, { a: 1 }]);
  });
  it("lists: empty for anything else, and their objects or strings alone", () => {
    expect(json.arr("ab")).toEqual([]);
    expect(json.arr(VALUES)).toHaveLength(VALUES.length);
    expect(json.objs(VALUES)).toEqual([{}, { a: 1 }]);
    expect(json.strs(VALUES)).toEqual(["  ", " a  b\n", "a"]);
    expect([json.objs(null), json.strs({})]).toEqual([[], []]);
  });
});

/** A function of one unknown value that is one of the readers: the object test, a text, a number or a list, each or nothing. */
const READER = /^(?:export )?const \w+ = \(\w+: unknown\)[^\n]* => \(?(?:typeof (\w+) === "object" && \1 !== null && !Array\.isArray\(\1\)(?: \?[^;]*)?\)?;|typeof (\w+) === "string"(?: && \2(?:\.trim\(\))? !== "")? \? \2(?:\.trim\(\))? : null\);|typeof (\w+) === "number" && Number\.is(?:Finite|Integer)\(\3\)(?: && \3 >= 0)?(?:;| \? \3 : null\);)|Array\.isArray\((\w+)\) \? \4 : \[\]\);)$/mu;

it("no other module writes such a reader again", () => {
  const src = join(import.meta.dirname, "..", "src");
  const again = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(?:ts|astro)$/u.test(f) && f !== join("shared", "json.ts"))
    .filter((f) => READER.test(readFileSync(join(src, f), "utf8")));
  expect(again).toEqual([]);
});
