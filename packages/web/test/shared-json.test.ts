/** The readers of a JSON answer's values (`shared/json.ts`): each meaning, and that no other file writes a shared helper again. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as json from "../src/shared/json.js";
import { copiesIn, objectTestsIn } from "./shared-copies.js";

const VALUES = [undefined, null, 0, 1.5, Number.NaN, Infinity, "", "  ", " a  b\n", "a", true, [], [1], {}, { a: 1 }] as const;
const kept = (read: (v: unknown) => unknown): unknown[] => VALUES.map(read).filter((x) => x !== null);

describe("the readers", () => {
  it("texts: trimmed, as written, not empty, any, on one line", () => {
    expect(kept(json.str)).toEqual(["a  b", "a"]);
    expect(kept(json.nonBlank)).toEqual([" a  b\n", "a"]);
    expect(kept(json.nonEmpty)).toEqual(["  ", " a  b\n", "a"]);
    expect(kept(json.anyText)).toEqual(["", "  ", " a  b\n", "a"]);
    expect(kept(json.oneLine)).toEqual(["a b", "a"]);
    expect(VALUES.map(json.textOnLine).filter((x) => x !== "")).toEqual(["a b", "a"]);
    expect([5, null, undefined, " "].map(json.textOnLine)).toEqual(["", "", "", ""]);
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

const src = join(import.meta.dirname, "..", "src");
const JSON_FILE = join("shared", "json.ts");
const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:ts|astro)$/u.test(f));
const SHARED = ["json", "html", "text", "geo", "attributes"].map((m) => join("shared", `${m}.ts`));

describe("a shared helper is written once", () => {
  it.each([
    ["isObj", "const isObj = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);"],
    ["isObj", "function isRec(x: any) { return !Array.isArray(x) && x !== null && typeof x === \"object\"; }"],
    ["objOf", "const obj = (v: unknown): Obj | null =>\n  (typeof v === \"object\" && v !== null && !Array.isArray(v) ? (v as Obj) : null);"],
    ["objOf", "const obj = (v: unknown) => (typeof v === \"object\" && v !== null && !Array.isArray(v) ? (v as Obj) : undefined);"],
    ["arr", "const listOf = (v: unknown): readonly unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);"],
    ["objs", "import { isObj } from \"../shared/json.js\";\nexport const rowsOf = (v: unknown): readonly Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);"],
    ["strs", "const texts = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === \"string\" && s.length > 0) : []);"],
    ["str", "function str(v: unknown): string | null {\n  return typeof v === \"string\" && v.trim().length > 0 ? v.trim() : null;\n}"],
    ["nonBlank", "const textOf = (v: unknown) => typeof v !== \"string\" || v.trim() === \"\" ? null : v;"],
    ["nonEmpty", "const s = (v: unknown) => (typeof v === \"string\" && v ? v : null);"],
    ["anyText", "const word = (v: unknown): string | null => (typeof v === \"string\" ? v : null);"],
    ["oneLine", "const str = (v: unknown): string | null => (typeof v === \"string\" && v.trim() !== \"\" ? v.replace(/\\s+/gu, \" \").trim() : null);"],
    ["num", "const num = (x: unknown): number | null => (Number.isFinite(x) ? (x as number) : null);"],
    ["isInstant", "const instant = (x: unknown): x is string => typeof x === \"string\" && !Number.isNaN(Date.parse(x));"],
    ["textOnLine", "const text = (v: unknown): string => (typeof v === \"string\" ? v.replace(/\\s+/gu, \" \").trim() : \"\");"],
    ["oneSpaced", "const tidy = (t: string) => t.trim().replace(/\\s+/g, \" \");"],
    ["nameHtml", "import { esc } from \"@viafrei/design\";\nconst name = (n: string): string => `<span translate=\"no\">${esc(n)}</span>`;"],
    ["esc", "const escapeAttr = (s: string) => s.replace(/&/g, \"&amp;\").replace(/\"/g, \"&quot;\").replace(/</g, \"&lt;\").replace(/>/g, \"&gt;\");"],
    ["unescapeAttr", "const u = (s: string) => s.replace(/&#39;/g, \"'\").replace(/&quot;/g, '\"').replace(/&lt;/g, \"<\").replace(/&gt;/g, \">\").replace(/&amp;/g, \"&\");"],
    ["anyText", "const read = { text(v: unknown): string | null { return typeof v === \"string\" ? v : null; } };"],
    ["nonBlank", "function a(v: unknown) { type T = string; return typeof v !== \"string\" || v.trim() === \"\" ? null : (v as T); }"],
    ["nonBlank", "function a(v: unknown) { interface T { readonly of: string } const t: T | null = typeof v !== \"string\" || v.trim() === \"\" ? null : { of: v }; return t === null ? null : t.of; }"],
    ["metresBetween", readFileSync(join(src, "shared", "geo.ts"), "utf8").replaceAll("metresBetween", "far")],
  ])("%s, in another spelling, is refused", (name, code) => {
    expect(copiesIn("x.ts", code).map((c) => c.split(" = ")[1])).toContain(name);
  });
  it("what differs in a value, needs its surroundings or only gives a helper a name passes", () => {
    for (const code of [
      "const isText = (v: unknown): v is string => typeof v === \"string\";",
      "const text = (v: unknown): string => (typeof v === \"string\" ? v.trim() : \"\");",
      "export const make = (o: { n: number }) => { const read = (v: unknown) => (o.n > 0 && typeof v === \"number\" ? v : null); return read; };",
      // a loop in a constant it needs: never run, a sample could keep it for ever
      "const spin = (v: unknown) => { while (v === null) continue; return v; };\nconst text = (v: unknown) => (typeof v === \"string\" ? spin(v) : null);",
      "import { nameHtml } from \"../shared/html.js\";\nconst name = (n: string): string => nameHtml(n);",
    ]) expect(copiesIn("x.ts", code), code).toEqual([]);
  });
  it("no module writes one again", () => {
    const again = files.filter((f) => !SHARED.includes(f)).flatMap((f) => copiesIn(f, readFileSync(join(src, f), "utf8")).map((c) => `${f}: ${c}`));
    expect(again).toEqual([]);
  }, 60_000);
});

describe("the object test is asked of `isObj`", () => {
  it.each([
    "if (typeof v !== \"object\" || v === null || Array.isArray(v)) return null;",
    "const x = o[\"a\"] !== null && !Array.isArray(o[\"a\"]) && typeof o[\"a\"] === \"object\" ? 1 : 2;",
    "const x = r === null || typeof r.data !== \"object\" || r.data === null || Array.isArray(r.data) ? null : r.data;",
    "const x = v && \"object\" === typeof v && !Array.isArray(v);",
  ])("refused in any order: %s", (code) => {
    expect(objectTestsIn("x.ts", code)).toHaveLength(1);
  });
  it("a test that lets a list through is another one", () => {
    expect(objectTestsIn("x.ts", "const x = typeof v === \"object\" && v !== null ? v : Array.isArray(w);")).toEqual([]);
  });
  it("no module writes it again", () => {
    expect(files.filter((f) => f !== JSON_FILE).flatMap((f) => objectTestsIn(f, readFileSync(join(src, f), "utf8")).map((c) => `${f}: ${c}`))).toEqual([]);
  });
});
