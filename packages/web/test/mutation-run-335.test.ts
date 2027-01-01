/**
 * The mutation check as a whole on a small module of its own (`fixtures/mutation/`): a real judge process, a real vitest
 * in it, and one decision for each thing that can go wrong: read while loading, a loop without an end, a test that
 * passes only once, a clock left standing, a decision no test reads. Then its rules alone, on files that only talk.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import type { Fact, Job } from "../scripts/mutation/job.js";
import { Judges, type Run } from "../scripts/mutation/judges.js";
import { RedTests, verdictsOf } from "../scripts/mutation/verdicts.js";
import { mutantsOf } from "./fixtures/mutants-of.js";

const ROOT = fileURLToPath(new URL("./fixtures/mutation", import.meta.url));

describe("the check on a real module", () => {
  const mutants = mutantsOf("rule.ts", readFileSync(`${ROOT}/rule.ts`, "utf8"));
  const judges = new Judges(1, ROOT, [{ file: "rule.ts", first: 0, mutants }]);
  afterAll(() => judges.close());
  const livedOf = async (loads: boolean): Promise<string[]> => {
    const verdicts = await verdictsOf({ count: mutants.length, leave: new Set(), tests: await judges.tests(), ask: judges.ask, atOnce: 1, loads, nearness: () => 2, lives: () => undefined, redAllowed: () => false, tell: () => undefined });
    return verdicts.filter((v) => !v.killed).map((v) => `${mutants[v.mutant]?.was ?? ""} => ${mutants[v.mutant]?.now ?? ""} (${String(v.tests)})`);
  };

  it("kills what a test would notice, however it is reached, and names what none does", { timeout: 120_000 }, async () => {
    expect([...(await judges.tests())].sort()).toEqual(["first.test.ts", "rule.test.ts"]);
    expect(await livedOf(true)).toEqual(["name.length > 20 => name.length >= 20 (0)"]);
    expect(mutants.map((m) => `${m.was} => ${m.now}`)).toEqual(expect.arrayContaining(["Math.min(3, 5) => Math.max(3, 5)", "left -= 1 => left += 1", "asked.push(who) => void 0", "[...names].sort() => [...names]"]));
  });

  it("without the loadings, only what is read while loading or by the test that passes once is left besides", { timeout: 120_000 }, async () => {
    expect((await livedOf(false)).filter((m) => m.includes("open"))).toEqual([]);
  });
});

type Say = { readonly facts?: readonly Fact[]; readonly ok?: boolean; readonly hung?: boolean };

/** Files that answer the first run with these facts, and every other job as `say` tells. */
function court(count: number, files: Readonly<Record<string, readonly Fact[]>>, say: (file: string, job: Job) => Say, leave: ReadonlySet<number> = new Set(), nearness: (file: string) => number = () => 2) {
  const asked: { file: string; job: Job }[] = [];
  const told: number[] = [];
  const ask = (file: string, job: Job): Promise<Run> => {
    if (job.mode !== "reach") asked.push({ file, job });
    const s: Say = job.mode === "reach" ? { facts: files[file] ?? [] } : say(file, job);
    return Promise.resolve({ facts: s.facts ?? [], ok: s.ok ?? true, errors: [], hung: s.hung ?? false });
  };
  const verdicts = verdictsOf({ count, leave, tests: Object.keys(files), ask, atOnce: 1, loads: true, nearness, lives: (v) => void told.push(v.mutant), redAllowed: (t) => t === "text", tell: () => undefined });
  return { asked, told, verdicts: verdicts.then((v) => v.map((x) => x.killed)) };
}

describe("the verdicts, from what the files say", () => {
  const reach = (id: string, by: number[], ms = 1, ok = true): Fact => ({ is: "test", id, name: id, ms, ok, by });
  const killed = (mutant: number, test = "t"): Fact => ({ is: "killed", mutant, test });
  const lived = (mutant: number, test = "t"): Fact => ({ is: "lived", mutant, test });

  it("asks the quick test first, and the slow one only of what is still alive", async () => {
    const c = court(2, { "slow.ts": [reach("s", [0, 1], 40)], "quick.ts": [reach("q", [0, 1])] }, (file) => ({ facts: file === "quick.ts" ? [killed(0, "q"), lived(1, "q")] : [killed(1, "s")] }));
    expect(await c.verdicts).toEqual([true, true]);
    expect(c.asked.map((a) => [a.file, a.job.mutants])).toEqual([["quick.ts", { q: [0, 1] }], ["slow.ts", { s: [1] }]]);
  });

  // forty quick pages come by a mutant first, and the one test that tells it is the slowest and the last
  const crowd = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`page${String(i)}.ts`, [reach(`p${String(i)}`, [0, 1], 30)]]));
  const tellsOne = (_: string, job: Job): Say => ({ facts: Object.keys(job.mutants).flatMap((t) => (t === "r" ? [killed(0, t)] : [lived(0, t), lived(1, t)])) });

  it("calls none alive before every test that comes by it was asked, and asks each once", async () => {
    const c = court(2, { ...crowd, "rule.ts": [reach("r", [0], 40)] }, tellsOne);
    expect(await c.verdicts).toEqual([true, false]);
    const tried = c.asked.filter((a) => a.job.mode === "try").flatMap((a) => Object.entries(a.job.mutants).flatMap(([t, by]) => by.map((m) => `${t} ${String(m)}`)));
    expect(new Set(tried).size).toBe(tried.length);
    expect(tried.filter((t) => t.endsWith(" 1"))).toHaveLength(40);
  });

  it("asks the module's own tests before the quicker ones of others", async () => {
    const c = court(2, { ...crowd, "rule.ts": [reach("r", [0], 40)] }, tellsOne, new Set([1]), (file) => (file === "rule.ts" ? 0 : 1));
    expect(await c.verdicts).toEqual([true]);
    expect(c.asked.filter((a) => a.job.mode === "try").length).toBeLessThan(17);
  });

  it("loads many files for a mutant that no test comes by later, and says how many it left out", async () => {
    const pages = Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`page${String(i)}.ts`, [reach(`p${String(i)}`, [], i + 1), { is: "loaded", by: [0, 1] } satisfies Fact]]));
    const asked: string[] = [];
    const ask = (file: string, job: Job): Promise<Run> => {
      if (job.mode === "load" && job.on === 1) asked.push(file);
      return Promise.resolve({ facts: job.mode === "reach" ? (pages[file] ?? []) : [], ok: job.on !== 0 || file !== "page39.ts", errors: [], hung: false });
    };
    const verdicts = await verdictsOf({ count: 2, leave: new Set(), tests: Object.keys(pages), ask, atOnce: 1, loads: true, nearness: () => 2, lives: () => undefined, redAllowed: () => false, tell: () => undefined });
    expect(verdicts.map((v) => [v.killed, v.unasked])).toEqual([[true, 0], [false, 10]]);
    expect(asked).toHaveLength(60);
  });

  it("loads a spoilt file again for the mutants it said nothing of", async () => {
    let n = 0;
    const c = court(2, { "a.ts": [reach("t", [0, 1])] }, () => ({ facts: n++ === 0 ? [killed(0), { is: "spoilt" }] : [killed(1)] }));
    expect(await c.verdicts).toEqual([true, true]);
    expect(c.asked.map((a) => a.job.mutants)).toEqual([{ t: [0, 1] }, { t: [1] }]);
  });

  it("a mutant whose turn never ends is killed, the one before it is not", async () => {
    const c = court(2, { "a.ts": [reach("t", [0, 1])] }, (_, job) => (job.mode === "try" ? { facts: [{ is: "turn", mutant: 0 }, lived(0), { is: "turn", mutant: 1 }], hung: true, ok: false } : {}));
    expect(await c.verdicts).toEqual([false, true]);
  });

  it("judges the rest from a loading of its own, and believes a red one only when it is green without the mutant", async () => {
    const facts: Readonly<Record<string, readonly Fact[]>> = { "a.ts": [reach("t", [0, 1]), reach("u", [1]), reach("v", []), { is: "loaded", by: [0] }] };
    const answer = (green: boolean) => (_: string, job: Job): Say => (job.mode === "try" ? { facts: [lived(0), lived(1), lived(1, "u")] } : { ok: job.on === null ? green : false });
    const sure = court(2, facts, answer(true));
    expect(await sure.verdicts).toEqual([true, true]);
    // what is read while loading is asked of every test, the rest of the tests that come by
    expect(sure.asked.filter((a) => a.job.on !== null).map((a) => [a.job.on, a.job.leaveOut])).toEqual([[0, []], [1, ["v"]]]);
    expect(await court(2, facts, answer(false)).verdicts).toEqual([false, false]);
  });

  it("a test that passes only once judges nothing while its file stays loaded", async () => {
    const c = court(1, { "a.ts": [reach("t", [0])] }, (_, job) => (job.mode === "try" ? { facts: [{ is: "unsteady", test: "t" }] } : { ok: job.on === null }));
    expect(await c.verdicts).toEqual([true]);
    expect(c.asked.map((a) => a.job.mode)).toEqual(["try", "load", "load"]);
  });

  it("names each that lives once, as soon as it is sure", async () => {
    const c = court(3, { "a.ts": [reach("t", [0, 1])], "b.ts": [reach("u", [1])] }, (_, job) => ({ facts: job.mode === "try" ? Object.entries(job.mutants).flatMap(([t, by]) => by.map((m) => lived(m, t))) : [], ok: job.on !== 1 }));
    expect(await c.verdicts).toEqual([false, true, false]);
    // the one no test comes by before anything is asked
    expect(c.told).toEqual([2, 0]);
  });

  it("a first run that stands still is asked once more, and red only the second time", async () => {
    const told: string[] = [];
    const standing = (times: number): Promise<unknown> => {
      let n = 0;
      const ask = (_: string, job: Job): Promise<Run> => Promise.resolve(job.mode === "reach" ? { facts: [reach("t", [0])], ok: true, errors: [], hung: n++ < times } : { facts: [killed(0)], ok: true, errors: [], hung: false });
      return verdictsOf({ count: 1, leave: new Set(), tests: ["a.ts"], ask, atOnce: 1, loads: true, nearness: () => 2, lives: () => undefined, redAllowed: () => false, tell: (l) => told.push(l) });
    };
    await expect(standing(1)).resolves.toMatchObject([{ killed: true }]);
    expect(told[0]).toBe("a.ts stood still and is asked once more");
    await expect(standing(2)).rejects.toThrow("does not end");
  });

  it("a listed mutant is not asked for, one no test comes by lives without a question", async () => {
    const c = court(3, { "a.ts": [reach("t", [0, 1])] }, () => ({ facts: [killed(1)] }), new Set([0]));
    expect(await c.verdicts).toEqual([true, false]);
    expect(c.asked.map((a) => a.job.mutants)).toEqual([{ t: [1] }]);
  });

  it("says why a test is red with no mutant on: its message and the lines that differ, not its name alone", async () => {
    const red: Fact = { is: "test", id: "t", name: "puts files", ms: 1, ok: false, error: "expected [ …(1) ]\n+ tmp: ENOENT", by: [0] };
    await expect(court(1, { "a.ts": [red] }, () => ({})).verdicts).rejects.toThrow("a.ts: puts files\n    expected [ …(1) ]\n    + tmp: ENOENT");
  });

  it("judges nothing over red tests, but for one that reads the source's own text", async () => {
    await expect(court(1, { "a.ts": [reach("t", [0], 1, false)] }, () => ({})).verdicts).rejects.toThrow(RedTests);
    const c = court(1, { "a.ts": [reach("text", [0], 1, false), reach("t", [0])] }, () => ({ facts: [killed(0)] }));
    expect(await c.verdicts).toEqual([true]);
    expect(c.asked[0]?.job.mutants).toEqual({ t: [0] });
  });
});
