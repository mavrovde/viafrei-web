/** What one loaded test file may say of its mutants (`scripts/mutation/session.ts`): whose turn it is, and what is believed. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { factsIn, named, type Fact, type Job } from "../scripts/mutation/job.js";
import { Session, within } from "../scripts/mutation/session.js";

const job = (j: Partial<Job>): Job => ({ mode: "try", mutants: {}, on: null, leaveOut: [], patienceMs: 100, ...j });
const outcome: { name: string; ms: number; threw: boolean; fails: boolean; error: string | undefined } = { name: "t", ms: 1, threw: false, fails: false, error: undefined };

/** Runs one test as vitest would, its repeats included; `throws` is asked with the mutant that is on. */
function run(s: Session, id: string, throws: (on: (m: number) => boolean) => boolean, o: Partial<typeof outcome> = {}): number | null {
  const repeats = s.begins(id);
  if (repeats === null) return null;
  let runs = 0;
  for (let i = 0; i <= repeats; i++) {
    if (!s.next()) continue;
    runs++;
    s.ended({ ...outcome, id, ...o, threw: throws(s.isOn) });
  }
  return runs;
}
function session(j: Partial<Job>) {
  const facts: Fact[] = [];
  return { facts, s: new Session(job(j), (f) => facts.push(f)), verdicts: () => facts.filter((f) => f.is !== "turn") };
}

describe("a test asked of one mutant after another", () => {
  it("passes twice first, then has each mutant's turn, and a control after each failure", () => {
    const { s, facts } = session({ mutants: { t: [4, 5] } });
    expect(run(s, "t", (on) => on(4))).toBe(5);
    expect(facts).toEqual([{ is: "turn", mutant: 4 }, { is: "killed", mutant: 4, test: "t" }, { is: "turn", mutant: 5 }, { is: "lived", mutant: 5, test: "t" }]);
  });

  it("a mutant one test killed is not asked of the next, and a test with none left is skipped", () => {
    const { s, verdicts } = session({ mutants: { t: [4], u: [4], v: [4, 5] } });
    run(s, "t", (on) => on(4));
    expect([run(s, "u", () => false), run(s, "none", () => false), run(s, "v", () => false)]).toEqual([null, null, 3]);
    expect(verdicts()).toEqual([{ is: "killed", mutant: 4, test: "t" }, { is: "lived", mutant: 5, test: "v" }]);
  });

  it("a mutant that leaves something behind is killed where the test passed directly before it, and the file is spoilt", () => {
    const { s, verdicts } = session({ mutants: { t: [4, 5], u: [5] } });
    let left = false;
    expect(run(s, "t", (on) => (left ||= on(4)))).toBe(4);
    expect(verdicts()).toEqual([{ is: "killed", mutant: 4, test: "t" }, { is: "spoilt" }]);
    expect(run(s, "u", () => false)).toBeNull();
  });

  it("what fails after a mutant that lived is not believed until a control passes", () => {
    const { s, verdicts } = session({ mutants: { t: [4, 5] } });
    let left = false;
    run(s, "t", (on) => {
      const before = left;
      left ||= on(4);
      return before;
    });
    // 5 failed for what 4 left, and so did the control: nothing is said of 5
    expect(verdicts()).toEqual([{ is: "lived", mutant: 4, test: "t" }, { is: "spoilt" }]);
  });

  it("a test red without a mutant is unsteady in a fresh file, and spoilt in one where a mutant was on", () => {
    const fresh = session({ mutants: { t: [4] } });
    expect(run(fresh.s, "t", () => true)).toBe(1);
    expect(fresh.facts).toEqual([{ is: "unsteady", test: "t" }]);
    const used = session({ mutants: { t: [4], u: [5] } });
    run(used.s, "t", () => false);
    run(used.s, "u", () => true);
    expect(used.verdicts()).toEqual([{ is: "lived", mutant: 4, test: "t" }, { is: "spoilt" }]);
  });

  it("one that is meant to throw fails when it does not", () => {
    const { s, verdicts } = session({ mutants: { t: [4] } });
    run(s, "t", (on) => !on(4), { fails: true });
    expect(verdicts()).toEqual([{ is: "killed", mutant: 4, test: "t" }]);
  });

  it("gets ten times what it takes, and never less than the patience", () => {
    const { s } = session({ mutants: { t: [4] } });
    s.begins("t");
    s.next();
    expect(s.limitMs()).toBe(100);
    expect(s.ended({ ...outcome, id: "t", ms: 30 })).toEqual({ failed: false, goesOn: true });
    expect([s.limitMs(), session({ mode: "reach" }).s.limitMs(), session({ mode: "load" }).s.limitMs()]).toEqual([300, null, 100]);
  });
});

describe("the two other jobs", () => {
  it("the first run tells what each test comes by, what loading does, and why one failed", () => {
    const { s, facts } = session({ mode: "reach", leaveOut: ["out"] });
    s.isOn(1);
    expect(run(s, "t", (on) => on(2) || on(3), { ms: 1.26 })).toBe(1);
    s.isOn(1);
    expect(run(s, "u", (on) => !on(3), { error: "no\nmore" })).toBe(1);
    expect(run(s, "out", () => false)).toBeNull();
    s.through();
    expect(facts).toEqual([
      { is: "test", id: "t", name: "t", ms: 1.3, ok: true, by: [2, 3] },
      { is: "test", id: "u", name: "t", ms: 1, ok: false, error: "no\nmore", by: [3] },
      { is: "loaded", by: [1] },
    ]);
  });

  it("a loading has its mutant on from the start, and is over with the first test that fails", () => {
    const { s, facts } = session({ mode: "load", on: 7 });
    expect([s.isOn(7), s.isOn(6)]).toEqual([true, false]);
    expect([run(s, "t", () => false), run(s, "u", (on) => on(7)), run(s, "v", () => false)]).toEqual([1, 1, null]);
    s.through();
    expect(facts).toEqual([{ is: "killed", mutant: 7, test: "u" }]);
    const without = session({ mode: "load" });
    expect(run(without.s, "t", () => true)).toBe(1);
    expect(without.facts).toEqual([]);
  });
});

describe("the time a run gets", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const timers = { set: (f: () => void, ms: number) => setTimeout(f, ms), clear: (t: NodeJS.Timeout | undefined) => clearTimeout(t) };

  it("ends a run that does not end, and leaves no timer behind one that does", async () => {
    const stands = expect(within(50, () => new Promise(() => undefined), timers)).rejects.toThrow("does not end");
    await vi.advanceTimersByTimeAsync(50);
    await stands;
    await within(50, () => Promise.resolve(), timers);
    await expect(within(50, () => Promise.reject(new Error("red")), timers)).rejects.toThrow("red");
    expect(vi.getTimerCount()).toBe(0);
  });
});

it("a worker without its job says so, and a line cut where it was stopped is no fact", () => {
  expect(named({ A: "x" }, "A")).toBe("x");
  for (const env of [{}, { A: "" }]) expect(() => named(env, "A")).toThrow("no A");
  expect(factsIn('{"is":"spoilt"}\n{"is":"tu')).toEqual([{ is: "spoilt" }]);
});
