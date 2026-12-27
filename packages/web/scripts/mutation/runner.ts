/**
 * The test runner of the mutation check, inside vitest's worker. Loading a test file costs a hundred times what one
 * small test does, so a file is loaded once and each of its tests is repeated with one mutant after another switched
 * on (`switched`, mutants.ts), its hooks included.
 *
 * A verdict is only as good as the state it was given in. So every test passes twice with no mutant first, and after
 * every failure it runs without one again: a mutant counts as killed when the test passed directly before it or passes
 * directly after it. Where it does not, something was left behind, and the rest of the file waits for a new worker; so
 * it does where a test fails its first pass after another test's mutants.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { TestRunner, vi, type RunnerTestCase, type SerializedConfig } from "vitest";
import { FACTS_FILE, JOB_FILE, type Fact, type Job } from "./job.js";
import { SWITCH } from "./mutants.js";

const named = (name: string): string => {
  const v = process.env[name];
  if (v === undefined || v === "") throw new Error(`mutation: the worker has no ${name}`);
  return v;
};
const JOB = JSON.parse(readFileSync(named(JOB_FILE), "utf8")) as Job;
const FACTS = named(FACTS_FILE);
const tell = (f: Fact): void => appendFileSync(FACTS, `${JSON.stringify(f)}\n`);

// a test may put its own clock in the place of these
const [clock, later, clearLater] = [performance.now.bind(performance), setTimeout, clearTimeout];

let on: number | null = JOB.mode === "load" ? JOB.on : null;
const loaded = new Set<number>();
let reached = loaded;
(globalThis as Record<string, unknown>)[SWITCH] =
  JOB.mode === "reach"
    ? (i: number): boolean => {
        reached.add(i);
        return false;
      }
    : (i: number): boolean => i === on;

/** One test under `try`: whose turn it is, and what may be believed. */
type Turns = { readonly queue: number[]; steady: number; checking: { mutant: number; sure: boolean } | null; clean: boolean; now: number | "control" | "idle"; ms: number };

export default class MutationRunner extends TestRunner {
  private turns: Turns | null = null;
  /** Nothing more is asked of this file: spoilt (`try`), or its verdict is there (`load`). */
  private over = false;
  /** A mutant was on since the file was loaded: what is wrong from here on may be what it left behind. */
  private touched = false;
  private began = 0;
  /** Killed by an earlier test of this file: the later ones need not ask again. */
  private readonly dead = new Set<number>();

  constructor(config: SerializedConfig) {
    super(config);
  }

  override async onBeforeRunTask(test: RunnerTestCase): Promise<void> {
    await super.onBeforeRunTask(test);
    if (test.mode !== "run" && test.mode !== "queued") return;
    const queue = (JOB.mutants[test.id] ?? []).filter((i) => !this.dead.has(i));
    if (JOB.leaveOut.includes(test.id) || this.over || (JOB.mode === "try" && queue.length === 0)) {
      test.mode = "skip";
      return;
    }
    if (JOB.mode !== "try") return;
    this.turns = { queue, steady: 0, checking: null, clean: false, now: "control", ms: 0 };
    test.repeats = 1 + 2 * queue.length; // two controls, then a mutant and a control each at most
  }

  override onBeforeTryTask(test: RunnerTestCase, options: { retry: number; repeats: number }): void {
    super.onBeforeTryTask(test, options);
    if (JOB.mode === "reach") reached = new Set();
    const t = this.turns;
    if (t !== null) {
      if (this.over) t.now = "idle";
      else if (t.steady < 2 || t.checking !== null) t.now = "control";
      else t.now = t.queue.shift() ?? "idle";
      on = typeof t.now === "number" ? t.now : null;
      if (on !== null) {
        this.touched = true;
        tell({ is: "turn", mutant: on });
      }
    }
    this.began = clock();
  }

  async runTask(test: RunnerTestCase): Promise<void> {
    if (this.turns?.now === "idle") return;
    const run = TestRunner.getTestFn(test) as () => Promise<void>;
    if (JOB.mode === "reach") return run();
    // ten times what it takes, and never under the patience: a slow machine is no bug of the mutant's
    const limit = Math.max(JOB.patienceMs, 10 * (this.turns?.ms ?? 0));
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([run(), new Promise((_, no) => (timer = later(() => no(new Error("mutation: the test does not end")), limit)))]);
    } finally {
      clearLater(timer);
    }
  }

  override async onAfterRetryTask(test: RunnerTestCase, options: { retry: number; repeats: number }): Promise<void> {
    await super.onAfterRetryTask(test, options);
    const result = test.result;
    if (result === undefined) return;
    const ms = clock() - this.began;
    const failed = (result.state === "fail") !== (test.fails === true);
    if (JOB.mode === "reach") {
      tell({ is: "test", id: test.id, name: test.fullName, ms: Math.round(ms * 10) / 10, ok: result.state !== "fail", ...(result.errors?.[0] === undefined ? {} : { error: result.errors[0].message.split("\n")[0] ?? "" }), by: [...reached] });
      reached = loaded;
      return;
    }
    if (JOB.mode === "load") {
      if (failed && JOB.on !== null) {
        tell({ is: "killed", mutant: JOB.on, test: test.id });
        this.over = true;
      }
      return;
    }
    this.judged(test, failed, ms);
    on = null;
    if (failed) vi.useRealTimers(); // a test that stopped half way has not put the clock back
    // the file goes on whatever a mutant did to this test
    result.state = "pass";
    delete result.errors;
    result.attempts?.splice(0);
  }

  private judged(test: RunnerTestCase, failed: boolean, ms: number): void {
    const t = this.turns;
    if (t === null || t.now === "idle") return;
    if (typeof t.now === "number") {
      if (failed) t.checking = { mutant: t.now, sure: t.clean };
      else tell({ is: "lived", mutant: t.now, test: test.id });
      t.clean = false;
      return;
    }
    if (t.checking !== null) {
      if (!failed || t.checking.sure) {
        tell({ is: "killed", mutant: t.checking.mutant, test: test.id });
        this.dead.add(t.checking.mutant);
      }
      t.checking = null;
      if (failed) {
        tell({ is: "spoilt" });
        this.over = true;
      }
    } else if (failed && this.touched) {
      tell({ is: "spoilt" });
      this.over = true;
    } else if (failed) {
      tell({ is: "unsteady", test: test.id });
      t.queue.splice(0);
      t.steady = 2;
    } else {
      t.steady++;
      t.ms = Math.max(t.ms, ms);
    }
    t.clean = !failed;
  }

  override async onAfterRunSuite(suite: Parameters<TestRunner["onAfterRunSuite"]>[0]): Promise<void> {
    await super.onAfterRunSuite(suite);
    if (JOB.mode === "reach" && "filepath" in suite) tell({ is: "loaded", by: [...loaded] });
  }
}
