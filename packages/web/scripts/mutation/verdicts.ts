/**
 * From the mutants to their verdicts: which test file is loaded next, for which mutants, and what its answer means.
 * Knows nothing of processes: `ask` loads a file (`judges.ts`), a test gives an own one.
 *
 * 1. Every test file that reaches a judged module runs once: which mutants does each test come by, how long is it.
 * 2. The quick tests are asked first, a file at a time, about every mutant they come by that is still alive.
 * 3. What is left is judged from the first import on, once per mutant: a rule read while the module loads, or an answer
 *    a module remembers, does not change in the middle of a loaded file.
 */
import type { Fact, Job } from "./job.js";
import type { Ask, Run } from "./judges.js";

export type Verdict = { readonly mutant: number; readonly killed: boolean; /** How many tests come by it; 0 is a decision no test reads. */ readonly tests: number };

type Test = { readonly id: string; readonly name: string; readonly file: string; readonly ms: number; readonly ok: boolean; readonly by: readonly number[]; steady: boolean };

/** The tests asked, by their length: each step the slower ones, and fewer of them for one mutant. */
const STEPS = [
  { upToMs: 5, tests: 300 },
  { upToMs: 50, tests: 15 },
  { upToMs: 500, tests: 5 },
  { upToMs: Number.POSITIVE_INFINITY, tests: 3 },
] as const;
/** The last judgement of one mutant: at most this many test files, and no more of them once their tests take this long. */
const LOADS = { files: 12, ms: 10_000 } as const;
/** A test gets this long, or ten times what it takes where that is more. */
const PATIENCE_MS = 2_000;
/** Its process is stopped this much later: a loop without an end lets nobody else speak. */
const QUIET_MS = 8_000;
/** The first run of a file, whose times nobody knows yet. */
const FIRST_MS = 200_000;

const job = (j: Partial<Job> & Pick<Job, "mode">): Job => ({ mutants: {}, on: null, leaveOut: [], patienceMs: PATIENCE_MS, ...j });

export class RedTests extends Error {}

/** One loading for one mutant: the tests of a file it leaves out, the time of the others, and its rank: the mutants its narrowest test comes by, or, for one met while loading, those the file loads by the time it takes. */
type Case = { readonly rank: number; readonly file: string; readonly leaveOut: readonly string[]; readonly ms: number; readonly longest: number };

const sumOf = (tests: readonly Test[]): number => tests.reduce((sum, t) => sum + t.ms, 0);

/** What the first run says: the tests, and the files that come by a mutant while they load. */
type Reach = { readonly tests: readonly Test[]; readonly loads: ReadonlyMap<string, ReadonlySet<number>> };

async function reachOf(files: readonly string[], ask: Ask, atOnce: number, redAllowed: (test: string) => boolean): Promise<Reach> {
  const tests: Test[] = [];
  const loads = new Map<string, ReadonlySet<number>>();
  const red: string[] = [];
  const queue = [...files];
  const one = async (): Promise<void> => {
    for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
      const run = await ask(file, job({ mode: "reach" }), FIRST_MS);
      if (run.hung || run.errors.length > 0) red.push(`${file}: ${run.errors[0] ?? "does not end"}`);
      for (const f of run.facts) {
        if (f.is === "loaded") loads.set(file, new Set(f.by));
        if (f.is !== "test") continue;
        tests.push({ id: f.id, name: f.name, file, ms: f.ms, ok: f.ok, by: f.by, steady: true });
        if (!f.ok && !redAllowed(f.name)) red.push(`${file}: ${f.name}`);
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, one));
  if (red.length > 0) throw new RedTests(`mutation: red with no mutant on, so nothing can be judged:\n  ${red.sort().join("\n  ")}`);
  return { tests, loads };
}

/** Runs `next()`'s work `atOnce` at a time until there is none; null while others are at work means: ask again after them. */
async function workOff(atOnce: number, next: () => (() => Promise<void>) | null): Promise<void> {
  const busy = new Set<Promise<void>>();
  for (;;) {
    const work = busy.size < atOnce ? next() : null;
    if (work !== null) {
      const p: Promise<void> = work().finally(() => busy.delete(p));
      busy.add(p);
    } else if (busy.size === 0) return;
    else await Promise.race(busy);
  }
}

/** The turn that was on when the process had to be stopped: that mutant never ends. */
function endless(run: Run): number | null {
  const last = run.facts.at(-1);
  return run.hung && last?.is === "turn" ? last.mutant : null;
}

class Court {
  readonly alive: Set<number>;
  private readonly atWork = new Set<number>();
  /** Per test, the mutants it has yet to say something of. */
  private readonly open: Map<Test, number[]>;

  constructor(
    mutants: readonly number[],
    private readonly reach: Reach,
    private readonly ask: Ask,
    private readonly atOnce: number,
  ) {
    this.alive = new Set(mutants);
    this.open = new Map(reach.tests.filter((t) => t.ok).map((t) => [t, []]));
    this.deal();
  }

  /**
   * Each mutant's tests, as many of each length as `STEPS` allows: of those, the ones that come by the fewest mutants,
   * for a test of one rule says more about it than a page that has a thousand of them.
   */
  private deal(): void {
    const asked = new Map<number, number[]>();
    for (const t of [...this.open.keys()].sort((a, b) => a.by.length - b.by.length)) {
      const step = STEPS.findIndex((s) => t.ms <= s.upToMs);
      for (const m of t.by) {
        if (!this.alive.has(m)) continue;
        const counts = asked.get(m) ?? STEPS.map(() => 0);
        asked.set(m, counts);
        if ((counts[step] ?? 0) >= (STEPS[step]?.tests ?? 0)) continue;
        counts[step] = (counts[step] ?? 0) + 1;
        this.open.get(t)?.push(m);
      }
    }
  }

  async tries(tell: (line: string) => void): Promise<void> {
    for (const [i, step] of STEPS.entries()) {
      const from = STEPS[i - 1]?.upToMs ?? -1;
      const files = new Map<string, Test[]>();
      for (const t of this.open.keys()) if (t.ms > from && t.ms <= step.upToMs) files.set(t.file, [...(files.get(t.file) ?? []), t]);
      await workOff(this.atOnce, () => this.nextFile(files));
      tell(`${String(this.alive.size)} alive after the tests of up to ${String(step.upToMs)} ms`);
    }
  }

  private nextFile(files: Map<string, Test[]>): (() => Promise<void>) | null {
    for (const [file, tests] of files) {
      let left = false;
      const mutants: Record<string, number[]> = {};
      for (const t of tests) {
        const open = t.steady ? (this.open.get(t) ?? []).filter((m) => this.alive.has(m)) : [];
        this.open.set(t, open);
        left ||= open.length > 0;
        const now = open.filter((m) => !this.atWork.has(m));
        if (now.length > 0) mutants[t.id] = now;
      }
      if (!left) files.delete(file);
      else if (Object.keys(mutants).length > 0) return () => this.tryFile(file, tests, mutants);
    }
    return null;
  }

  private async tryFile(file: string, tests: readonly Test[], mutants: Record<string, number[]>): Promise<void> {
    const mine = new Set(Object.values(mutants).flat());
    for (const m of mine) this.atWork.add(m);
    try {
      const run = await this.ask(file, job({ mode: "try", mutants }), QUIET_MS + 10 * Math.max(...tests.map((t) => t.ms)));
      const byId = new Map(tests.map((t) => [t.id, t]));
      const stuck = endless(run);
      if (stuck !== null) this.alive.delete(stuck);
      let heard = stuck !== null;
      for (const f of run.facts) {
        heard ||= f.is === "killed" || f.is === "lived" || f.is === "unsteady";
        this.hear(f, byId);
      }
      // a file that says nothing (it does not load alone, or its tests need the ones left out) is not asked again
      if (!heard) for (const t of tests) t.steady = false;
    } finally {
      for (const m of mine) this.atWork.delete(m);
    }
  }

  private hear(f: Fact, byId: ReadonlyMap<string, Test>): void {
    if (f.is === "killed") this.alive.delete(f.mutant);
    else if (f.is === "lived") {
      const t = byId.get(f.test);
      if (t !== undefined) this.open.set(t, (this.open.get(t) ?? []).filter((m) => m !== f.mutant));
    } else if (f.is === "unsteady") {
      const t = byId.get(f.test);
      if (t !== undefined) t.steady = false;
    }
  }

  /** The mutants still alive, each switched on before anything is loaded. */
  async loads(): Promise<void> {
    const files = new Map<string, Test[]>();
    for (const t of this.reach.tests) files.set(t.file, [...(files.get(t.file) ?? []), t]);
    const queue = [...this.alive].map((m) => ({ m, cases: [...files].flatMap(([file, tests]) => this.caseOf(m, file, tests)).sort((a, b) => a.rank - b.rank || a.ms - b.ms).slice(0, LOADS.files) }));
    const sound = new Map<string, Promise<boolean>>();
    const kills = async (c: Case, m: number): Promise<boolean> => {
      if (await this.passes(c, m)) return false;
      // believed only when the same loading passes with no mutant on
      const key = JSON.stringify([c.file, c.leaveOut]);
      const known = sound.get(key) ?? this.passes(c, null);
      sound.set(key, known);
      return known;
    };
    await workOff(this.atOnce, () => {
      const next = queue.shift();
      if (next === undefined) return null;
      return async () => {
        let spent = 0;
        for (const c of next.cases) {
          if (spent > LOADS.ms) return;
          spent += c.ms;
          if (await kills(c, next.m)) return void this.alive.delete(next.m);
        }
      };
    });
  }

  /** What a file is asked of one mutant: every test when the loading comes by it, else the tests that do. */
  private caseOf(m: number, file: string, tests: readonly Test[]): Case[] {
    const loaded = this.reach.loads.get(file)?.has(m) === true;
    const asked = tests.filter((t) => t.ok && (loaded || t.by.includes(m)));
    if (asked.length === 0) return [];
    const mine = new Set(asked);
    return [{ rank: loaded ? (this.reach.loads.get(file)?.size ?? 0) * (100 + sumOf(asked)) : Math.min(...asked.map((t) => t.by.length)), file, leaveOut: tests.filter((t) => !mine.has(t)).map((t) => t.id), ms: sumOf(asked), longest: Math.max(...asked.map((t) => t.ms)) }];
  }

  private async passes(c: Case, on: number | null): Promise<boolean> {
    const run = await this.ask(c.file, job({ mode: "load", on, leaveOut: c.leaveOut, patienceMs: PATIENCE_MS + 10 * c.longest }), QUIET_MS + 10 * c.longest);
    return run.ok && !run.facts.some((f) => f.is === "killed");
  }
}

/** The verdict on each mutant 0 to `count` - 1. Throws `RedTests` when the tests do not pass as they are. */
export async function verdictsOf(o: { readonly count: number; /** Not judged: equal to the source. */ readonly leave: ReadonlySet<number>; readonly tests: readonly string[]; readonly ask: Ask; readonly atOnce: number; /** Whether what lives is judged from a loading of its own. */ readonly loads: boolean; readonly redAllowed: (test: string) => boolean; readonly tell: (line: string) => void }): Promise<Verdict[]> {
  const reach = await reachOf(o.tests, o.ask, o.atOnce, o.redAllowed);
  const all = Array.from({ length: o.count }, (_, i) => i);
  const met = new Map<number, number>();
  for (const t of reach.tests) if (t.ok) for (const m of t.by) met.set(m, (met.get(m) ?? 0) + 1);
  for (const by of reach.loads.values()) for (const m of by) met.set(m, (met.get(m) ?? 0) + 1);
  const court = new Court(all.filter((m) => met.has(m) && !o.leave.has(m)), reach, o.ask, o.atOnce);
  o.tell(`${String(reach.tests.length)} tests of ${String(o.tests.length)} files come by ${String(met.size)} of ${String(o.count)} mutants`);
  await court.tries(o.tell);
  if (o.loads) await court.loads();
  o.tell(`${String(court.alive.size)} alive after a loading of their own`);
  return all.filter((m) => !o.leave.has(m)).map((mutant) => ({ mutant, killed: met.has(mutant) && !court.alive.has(mutant), tests: met.get(mutant) ?? 0 }));
}
