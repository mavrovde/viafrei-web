/**
 * One loaded test file under one job (`job.ts`): which mutant is on, whose turn it is, and what may be believed of what
 * the tests then do. `runner.ts` asks it at each step of vitest's own runner.
 *
 * A verdict is only as good as the state it was given in. So every test passes twice with no mutant first, and after
 * every failure it runs without one again: a mutant counts as killed when the test passed directly before it or passes
 * directly after it. Where it does not, something was left behind, and the rest of the file waits for a new worker; so
 * it does where a test fails its first pass after another test's mutants.
 */
import type { Fact, Job } from "./job.js";

/** One test under `try`: whose turn it is, and what may be believed. */
type Turns = { readonly test: string; readonly queue: number[]; steady: number; checking: { readonly mutant: number; readonly sure: boolean } | null; clean: boolean; now: number | "control" | "idle"; ms: number };
/** What one run of a test came to. */
type Outcome = { readonly id: string; readonly name: string; readonly ms: number; /** It threw. */ readonly threw: boolean; /** It is meant to throw (`it.fails`). */ readonly fails: boolean; readonly error: string | undefined };

export class Session {
  private on: number | null;
  /** The mutants met outside every test, and those met since the last test began. */
  private readonly loaded = new Set<number>();
  private reached = this.loaded;
  private turns: Turns | null = null;
  /** Nothing more is asked of this file: spoilt (`try`), or its verdict is there (`load`). */
  private over = false;
  /** A mutant was on since the file was loaded: what is wrong from here on may be what it left behind. */
  private touched = false;
  /** Killed by an earlier test of this file: the later ones need not ask again. */
  private readonly dead = new Set<number>();

  constructor(
    private readonly job: Job,
    private readonly tell: (f: Fact) => void,
  ) {
    this.on = job.mode === "load" ? job.on : null;
  }

  /** The switch every place of a mutant asks (`SWITCH`, mutants.ts). */
  readonly isOn = (mutant: number): boolean => {
    if (this.job.mode === "reach") this.reached.add(mutant);
    return this.job.mode !== "reach" && mutant === this.on;
  };

  /** How often a test is repeated after its first run; null: it is skipped. */
  begins(test: string): number | null {
    const queue = (this.job.mutants[test] ?? []).filter((m) => !this.dead.has(m));
    const isTry = this.job.mode === "try";
    if (this.job.leaveOut.includes(test) || this.over || (isTry && queue.length === 0)) return null;
    if (!isTry) return 0;
    this.turns = { test, queue, steady: 0, checking: null, clean: false, now: "control", ms: 0 };
    return 1 + 2 * queue.length; // two controls, then a mutant and a control each at most
  }

  /** Before each run of a test; false: there is nothing left to run it for. */
  next(): boolean {
    if (this.job.mode === "reach") this.reached = new Set();
    const t = this.turns;
    if (t === null) return true;
    if (this.over) t.now = "idle";
    else if (t.steady < 2 || t.checking !== null) t.now = "control";
    else t.now = t.queue.shift() ?? "idle";
    this.on = typeof t.now === "number" ? t.now : null;
    if (this.on !== null) {
      this.touched = true;
      this.tell({ is: "turn", mutant: this.on });
    }
    return t.now !== "idle";
  }

  /** The time a run gets, ms: ten times what it takes, and never under the patience (a slow machine is no bug of the mutant's); null: no limit. */
  limitMs(): number | null {
    return this.job.mode === "reach" ? null : Math.max(this.job.patienceMs, 10 * (this.turns?.ms ?? 0));
  }

  /** After each run of a test: whether it failed, and whether the file goes on as if it had passed, whatever a mutant did to it. */
  ended(o: Outcome): { readonly failed: boolean; readonly goesOn: boolean } {
    const failed = o.threw !== o.fails;
    this.heard(o, failed);
    return { failed, goesOn: this.job.mode === "try" };
  }

  private heard(o: Outcome, failed: boolean): void {
    if (this.job.mode === "reach") {
      this.tell({ is: "test", id: o.id, name: o.name, ms: Math.round(o.ms * 10) / 10, ok: !o.threw, ...(o.error === undefined ? {} : { error: o.error.split("\n")[0] ?? "" }), by: [...this.reached] });
      this.reached = this.loaded;
    } else if (this.job.mode === "try") {
      if (this.turns !== null) this.judged(this.turns, failed, o.ms);
      this.on = null;
    } else if (failed && this.job.on !== null) {
      this.tell({ is: "killed", mutant: this.job.on, test: o.id });
      this.over = true;
    }
  }

  /** The file is through: what it met while loading. */
  through(): void {
    if (this.job.mode === "reach") this.tell({ is: "loaded", by: [...this.loaded] });
  }

  private judged(t: Turns, failed: boolean, ms: number): void {
    if (t.now === "idle") return;
    if (typeof t.now === "number") {
      if (failed) t.checking = { mutant: t.now, sure: t.clean };
      else this.tell({ is: "lived", mutant: t.now, test: t.test });
      t.clean = false;
      return;
    }
    if (t.checking !== null) this.checked(t, t.checking, failed);
    else if (failed && this.touched) this.spoilt();
    else if (failed) {
      this.tell({ is: "unsteady", test: t.test });
      t.queue.splice(0);
      t.steady = 2;
    } else {
      t.steady++;
      t.ms = Math.max(t.ms, ms);
    }
    t.clean = !failed;
  }

  /** The run without a mutant directly after a failure. */
  private checked(t: Turns, { mutant, sure }: NonNullable<Turns["checking"]>, failed: boolean): void {
    if (!failed || sure) {
      this.tell({ is: "killed", mutant, test: t.test });
      this.dead.add(mutant);
    }
    t.checking = null;
    if (failed) this.spoilt();
  }

  private spoilt(): void {
    this.tell({ is: "spoilt" });
    this.over = true;
  }
}

/** The timers of the worker, taken before a test puts its own clock in their place. */
type Timers = { readonly set: (f: () => void, ms: number) => NodeJS.Timeout; readonly clear: (t: NodeJS.Timeout | undefined) => void };

/** `run()`, failed when it has not ended after `limit` ms. */
export async function within(limit: number, run: () => Promise<void>, timers: Timers): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, fail) => {
    timer = timers.set(() => fail(new Error("mutation: the test does not end")), limit);
  });
  try {
    await Promise.race([run(), late]);
  } finally {
    timers.clear(timer);
  }
}
