/**
 * The mutants of the mutation check (`scripts/mutation/mutants.ts`): which bugs it plants, that a file with all of them
 * in it does what the source does until one is switched on, and how a mutant is listed or left out.
 */
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { asWhole, type Equivalent } from "../scripts/mutation/equivalent.js";
import entries from "../scripts/mutation/equivalent.json" with { type: "json" };
import { filesFor, testWords, workersFrom } from "../scripts/mutation/check.js";
import { switched, SWITCH } from "../scripts/mutation/mutants.js";
import { nearTests } from "../scripts/mutation/nearness.js";
import { inScope, isAsked, readsSourceText, shareOf } from "../scripts/mutation/scope.js";
import { mutantsOf } from "./fixtures/mutants-of.js";

const changes = (text: string): string[] => mutantsOf("a.ts", text).map((m) => `${m.was} => ${m.now}`);
const g = globalThis as Record<string, unknown>;
afterEach(() => void delete g[SWITCH]);

describe("which bugs are planted", () => {
  it("a branch always and never taken, its boundary moved, each of two reasons alone", () => {
    expect(changes("if (a < 3 && b) f();")).toEqual(["a < 3 && b => false", "a < 3 && b => a < 3", "a < 3 && b => b", "a < 3 => a <= 3", "f() => void 0"]);
  });

  it("a comparison is turned round where its value goes on, not where it only picks the branch", () => {
    expect(changes("const x = a === 1;")).toEqual(["a === 1 => a !== 1"]);
    expect(changes("const x = !(a === 1) ? p : q;")).toEqual(["!(a === 1) => true", "!(a === 1) => false"]);
    expect(changes("const x = !a;")).toEqual(["!a => a"]);
  });

  it("a fallback, a sign, a yes, a twin and a step of a chain", () => {
    expect(changes("const x = a ?? b;")).toEqual(["a ?? b => a"]);
    expect(changes("const x = a - 1;")).toEqual(["a - 1 => a + 1"]);
    expect(changes("n += 1;")).toEqual(["n += 1 => n -= 1"]);
    expect(changes("const x = true;")).toEqual(["true => false"]);
    expect(changes("const x = Math.min(a, b);")).toEqual(["Math.min(a, b) => Math.max(a, b)"]);
    expect(changes("const x = l.filter(f).slice(0, 5);")).toEqual(["l.filter(f).slice(0, 5) => l.filter(f)", "l.filter(f) => l"]);
  });

  it("an assignment, a deletion and a call for its effect are dropped, also behind await and void", () => {
    expect(changes("a.b = c; delete a.b; await f(); void h();")).toEqual(["a.b = c => void 0", "delete a.b => void 0", "await f() => void 0", "void h() => void 0"]);
  });

  it("a loop that would never end is no mutant", () => {
    expect(changes("while (more) next = 1;")).toEqual(["more => false", "next = 1 => void 0"]);
    expect(changes("while (true) break;")).toEqual(["true => false"]);
  });

  it("no words, markup, types, imports, log lines or errors, and no method of every object", () => {
    for (const quiet of ['const x = "a" + b;', 'x += "a";', "type T = true; interface I { a: false }", 'import a from "b";', 'log.warn("x", a ?? b);', "a.mark.queued(b - c);", "noteApiMost(d, b - c);", 'throw new Error(a ? "x" : "y");', "const x = u.toString();", 'const x = m[1] ?? "";', "class A extends B { constructor() { super(1); } }"]) expect(changes(quiet), quiet).toEqual([]);
  });

  it("a call in the middle of an optional chain stays, for the rest of the chain stops with it", () => {
    expect(changes("const x = a?.b.trim().length;")).toEqual([]);
    expect(changes("const x = a?.b.trim();")).toEqual(["a?.b.trim() => a?.b"]);
  });
});

describe("a file with every mutant in it", () => {
  const source = "export const pick = (l, max) => { const kept = l.filter((x) => x.ok && x.n < max); return kept.length === 0 ? null : kept.slice(0, 2).map((x) => x.n); };";
  const mutants = mutantsOf("a.ts", source);
  const pick = (0, eval)(ts.transpile(switched(source, mutants, 40).replace("export const pick =", ""), { target: ts.ScriptTarget.ESNext })) as (l: readonly { ok: boolean; n: number }[], max: number) => number[] | null;
  const list = [{ ok: true, n: 1 }, { ok: false, n: 2 }, { ok: true, n: 3 }, { ok: true, n: 2 }, { ok: true, n: 2.5 }];
  const under = (was: string, now: string): unknown => {
    const at = 40 + mutants.findIndex((m) => m.was === was && m.now === now);
    g[SWITCH] = (i: number) => i === at;
    return pick(list, 3);
  };

  it("does what the source does, with no switch and with none on", () => {
    expect(pick(list, 3)).toEqual([1, 2]);
    g[SWITCH] = () => false;
    expect(pick(list, 3)).toEqual([1, 2]);
  });

  it("does what the one mutant says that is on", () => {
    expect(under("x.ok && x.n < max", "x.n < max")).toEqual([1, 2]);
    expect(under("x.n < max", "x.n <= max")).toEqual([1, 3]);
    expect(under("kept.slice(0, 2)", "kept")).toEqual([1, 2, 2.5]);
    expect(under("kept.length === 0", "true")).toBeNull();
  });

  it("refuses a text the mutants are not of", () => expect(() => switched(` ${source}`, mutants, 0)).toThrow("a.ts:1 does not hold"));
});

describe("the mutants equal to the source", () => {
  const text = "const x = 1;\n  const y = a < b;\n";
  const module = { file: "m.ts", text, mutants: mutantsOf("m.ts", text) };
  const entry: Equivalent = { file: "m.ts", line: "const y = a < b;", was: "a < b", now: "a <= b", why: "a and b are never equal" };

  it("an entry names its mutant by its words, numbered through all modules", () => {
    expect(asWhole([{ ...module, file: "other.ts" }, module], [entry])).toEqual({ equivalent: new Set([1]), stale: [] });
  });

  it("an entry that fits nothing is told; one of a module that is not judged now is not", () => {
    for (const wrong of [{ ...entry, line: "const z = a < b;" }, { ...entry, now: "a > b" }]) expect(asWhole([module], [wrong]).stale).toEqual([{ ...wrong, found: 0 }]);
    expect(asWhole([module], [{ ...entry, file: "elsewhere.ts" }]).stale).toEqual([]);
  });

  it("an entry excuses as many mutants as it says: a second line of the same words is told, and none is excused", () => {
    const text = "function f() {\n  const x = a < b;\n}\nfunction g() {\n  const x = a < b;\n}\n";
    const twice = { file: "a.ts", text, mutants: mutantsOf("a.ts", text) };
    const same: Equivalent = { file: "a.ts", line: "const x = a < b;", was: "a < b", now: "a <= b", why: "a test of this test" };
    expect(asWhole([twice], [same])).toEqual({ equivalent: new Set(), stale: [{ ...same, found: 2 }] });
    expect(asWhole([twice], [{ ...same, times: 2 }]).equivalent.size).toBe(2);
    expect(asWhole([twice], [{ ...same, times: 3 }]).stale).toHaveLength(1);
  });

  it("every entry of the list has a reason and is of a module the check holds", () => {
    for (const e of entries as readonly Equivalent[]) {
      expect(e.why.length, `${e.file}: ${e.was}`).toBeGreaterThan(20);
      expect(inScope(e.file), e.file).toBe(true);
    }
  });
});

describe("which modules a call judges", () => {
  const tracked = ["packages/web/src/api/cache/rule.ts", "packages/web/src/api/trim.ts", "packages/web/src/site/brand.ts"];
  const SHA = "a".repeat(40);

  it("the scope, what changed of it since a commit, or the ones named", () => {
    expect(filesFor([], tracked, () => [])).toEqual(tracked.slice(0, 2));
    expect(filesFor([`--since=${SHA}`, "--shard=1/2"], tracked, (c) => (c === SHA ? ["packages/web/src/api/trim.ts", "packages/web/src/site/brand.ts"] : []))).toEqual([tracked[1]]);
    expect(filesFor(["src/site/brand.ts"], tracked, () => [])).toEqual([tracked[2]]);
  });

  it("a name or an option it does not know is refused, never an empty green run", () => {
    expect(() => filesFor(["src/nope.ts"], tracked, () => [])).toThrow("no module");
    expect(() => filesFor(["--all"], tracked, () => [])).toThrow("unknown --all");
    expect(() => filesFor(["--since=main"], tracked, () => [])).toThrow("full commit");
    for (const argv of [[], ["--shard=1/8"], [`--since=${SHA}`]]) expect(() => filesFor(argv, tracked.slice(2), () => [])).toThrow("holds no module");
    expect(filesFor([`--since=${SHA}`], tracked, () => [])).toEqual([]);
  });

  it("while tests are written, the test files asked are named by words", () => {
    expect([testWords(["src/api/trim.ts", "--tests=cache,trim"]), testWords([])]).toEqual([["cache", "trim"], null]);
    expect(() => filesFor(["--tests="], tracked, () => [])).toThrow("unknown --tests=");
  });

  it("the tests nearest to a module are those with the fewest imports between them, though none names it", () => {
    const texts: Readonly<Record<string, string>> = {
      "src/part.ts": "",
      "src/whole.ts": 'import { part } from "./part.js";',
      "src/page.ts": 'import { whole } from "./whole.js";',
      "src/site.ts": 'import { page } from "./page.js";',
      "test/whole.test.ts": 'import { whole } from "../src/whole.js";',
      "test/page.test.ts": 'import { page } from "../src/page.js";',
      "test/site.test.ts": 'import { site } from "../src/site.js";',
    };
    const tests = Object.keys(texts).filter((f) => f.startsWith("test/"));
    expect(nearTests(["src/part.ts", "src/site.ts", "src/alone.ts"], tests, (f) => texts[f] ?? null)).toEqual([new Map([["test/whole.test.ts", 0], ["test/page.test.ts", 1]]), new Map([["test/site.test.ts", 0]]), new Map()]);
  });

  it("the shards hold every module once and share the work", () => {
    const costs = [9, 1, 8, 2, 7, 3];
    const parts = [1, 2, 3].map((index) => shareOf(costs, { index, count: 3 }, (x) => x));
    expect(parts.flat().sort()).toEqual([...costs].sort());
    expect(parts.map((p) => p.reduce((a, b) => a + b, 0))).toEqual([10, 10, 10]);
  });

  it("the processes at work are a whole number from 1 to 32, else the processors less one", () => {
    expect([workersFrom(undefined, 4), workersFrom("", 1), workersFrom("32", 4)]).toEqual([3, 1, 32]);
    for (const bad of ["0", "33", "2.5", "many"]) expect(() => workersFrom(bad, 4), bad).toThrow("MUTATION_WORKERS");
  });

  it("a test file of more than ten seconds is not asked, one nobody has measured is", () => {
    expect([isAsked("a", { a: 10 }), isAsked("a", { a: 10.1 }), isAsked("new", {})]).toEqual([true, false, true]);
  });

  it("only a test of a source's own text may be red with the switches in it", () => {
    expect(readsSourceText("packages/web/test/location.test.ts > the island > stays inside the island budget with room")).toBe(true);
    expect(readsSourceText("packages/web/test/location.test.ts > the island > keeps the position on the device")).toBe(false);
  });
});
