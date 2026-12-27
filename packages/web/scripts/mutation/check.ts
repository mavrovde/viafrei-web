/** The mutation check of one call (`main.ts` names its options): which modules, which tests, what is said and how it ends. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { shardArg } from "../shard-arg.js";
import { toolPath } from "../tool-path.js";
import { asWhole } from "./equivalent.js";
import { Judges, type Ask } from "./judges.js";
import { mutantsOf, type Mutant } from "./mutants.js";
import { inScope, isAsked, NOT_HELD, ownTests, readsSourceText, shareOf } from "./scope.js";
import { RedTests, verdictsOf, type Verdict } from "./verdicts.js";

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url)).replace(/\/$/, "");
const git = (...args: readonly string[]): string[] => execFileSync(toolPath("git"), args, { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);

/** The processes at work at a time. */
export function workersFrom(given: string | undefined, processors: number): number {
  if (given === undefined || given === "") return Math.max(1, processors - 1);
  const n = Number(given);
  if (!Number.isInteger(n) || n < 1 || n > 32) throw new Error(`MUTATION_WORKERS is a whole number from 1 to 32, not '${given}'`);
  return n;
}

/** The modules this call judges, in the order of their names. */
export function filesFor(argv: readonly string[], tracked: readonly string[], changedSince: (commit: string) => readonly string[]): string[] {
  const named = argv.filter((a) => !a.startsWith("--"));
  const unknown = argv.filter((a) => a.startsWith("--") && !/^--(?:since|shard|tests)=./.test(a));
  if (unknown.length > 0) throw new Error(`mutation: unknown ${unknown.join(" ")}`);
  if (named.length > 0) {
    return named.map((n) => {
      const file = tracked.find((f) => f === n || f === `packages/web/${n}`);
      if (file === undefined) throw new Error(`mutation: no module ${n}`);
      return file;
    });
  }
  const since = argv.find((a) => a.startsWith("--since="))?.slice("--since=".length);
  if (since !== undefined && !/^[0-9a-f]{40}$/.test(since)) throw new Error(`mutation: --since takes a full commit, not '${since}'`);
  const changed = since === undefined ? null : new Set(changedSince(since));
  const held = tracked.filter(inScope);
  // a renamed folder must not turn every night into an empty green one
  if (held.length === 0) throw new Error("mutation: the scope (scope.ts) holds no module of this tree");
  return held.filter((f) => changed === null || changed.has(f));
}

/** The words of `--tests=`; null when every test is asked. */
export const testWords = (argv: readonly string[]): readonly string[] | null => argv.find((a) => a.startsWith("--tests="))?.slice("--tests=".length).split(",") ?? null;

/** What the check has to do with outside itself; a test gives its own. */
export type World = {
  /** The site's sources, from the repository root, and those changed since a commit. */
  readonly tracked: () => readonly string[];
  readonly changedSince: (commit: string) => readonly string[];
  readonly read: (file: string) => string;
  readonly judges: (atOnce: number, files: readonly { readonly file: string; readonly first: number }[]) => { readonly tests: () => Promise<readonly string[]>; readonly ask: Ask; readonly close: () => void };
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly processors: number;
  readonly say: (line: string) => void;
};

export const repository = (say: (line: string) => void): World => ({
  tracked: () => git("ls-files", "--cached", "--others", "--exclude-standard", "packages/web/src/*.ts"),
  changedSince: (commit) => git("diff", "--name-only", "--diff-filter=d", `${commit}...HEAD`, "--", "packages/web/src"),
  read: (file) => readFileSync(join(ROOT, file), "utf8"),
  judges: (atOnce, files) => new Judges(atOnce, ROOT, files),
  env: process.env,
  processors: availableParallelism(),
  say,
});

const short = (s: string): string => s.replace(/\s+/g, " ").slice(0, 160);

/** A mutant that lives, as the report names it: its place, its change, and how many tests could have noticed. */
function livedLine(m: Mutant, v: Verdict, onGitHub: boolean): string {
  const line = String(m.line);
  const mark = onGitHub ? `::error file=${m.file},line=${line}::` : "✗ ";
  const by = v.tests === 0 ? "no test comes by" : `${String(v.tests)} tests come by`;
  const left = v.unasked === 0 ? "" : `; ${String(v.unasked)} files were not loaded for it`;
  return `${mark}${m.file}:${line}  ${short(m.was)}  →  ${short(m.now)}  (${by}${left})`;
}

type Module = { readonly file: string; readonly text: string; readonly mutants: readonly Mutant[] };

/** Each module with the number of its first mutant, counted through all of them. */
function numbered(modules: readonly Module[]): { readonly file: string; readonly first: number }[] {
  let next = 0;
  return modules.map((m) => {
    const first = next;
    next += m.mutants.length;
    return { file: m.file, first };
  });
}

/** Runs the check and answers its exit code. */
async function check(argv: readonly string[], w: World): Promise<0 | 1 | 2> {
  const started = Date.now();
  const made = filesFor(argv, w.tracked(), w.changedSince).map((file): Module => {
    const text = w.read(file);
    return { file, text, mutants: mutantsOf(file, text) };
  });
  const mine = shareOf(made, shardArg(argv), (m) => m.mutants.length);
  if (mine.length === 0) {
    w.say("mutation: no module that decides what is shown is touched");
    return 0;
  }
  const all = mine.flatMap((m) => m.mutants);
  const { equivalent, stale } = asWhole(mine);
  w.say(`mutation: ${String(all.length)} mutants of ${String(mine.length)} modules, ${String(equivalent.size)} of them equal to the source`);
  if (argv.every((a) => a.startsWith("--"))) w.say(`  not held yet: ${NOT_HELD}`);
  const atOnce = workersFrom(w.env["MUTATION_WORKERS"], w.processors);
  const words = testWords(argv);
  const judges = w.judges(atOnce, numbered(mine));
  try {
    const tests = (await judges.tests()).filter((t) => isAsked(t) && (words === null || words.some((x) => t.includes(x))));
    const own = ownTests(mine.map((m) => m.file), tests.map((file) => ({ file, text: w.read(file) })));
    const moduleOf = mine.flatMap((m, i) => m.mutants.map(() => i));
    const tell = (line: string): void => w.say(`  ${line} (${String(Math.round((Date.now() - started) / 1000))} s)`);
    const verdicts = await verdictsOf({ count: all.length, leave: equivalent, tests, isOwn: (file, m) => own[moduleOf[m] ?? -1]?.has(file) === true, loads: true, ask: judges.ask, atOnce, redAllowed: readsSourceText, tell });
    const lived = verdicts.filter((v) => !v.killed);
    for (const v of lived) w.say(livedLine(all[v.mutant] as Mutant, v, w.env["GITHUB_ACTIONS"] === "true"));
    for (const s of stale) w.say(`✗ equivalent.json: ${s.file} has ${String(s.found)} mutants "${s.was}" → "${s.now}" on a line "${s.line}", the entry says ${String(s.times ?? 1)}`);
    w.say(`mutation: ${String(verdicts.length - lived.length)} killed, ${String(lived.length)} lived`);
    return lived.length + stale.length > 0 ? 1 : 0;
  } catch (e) {
    if (!(e instanceof RedTests)) throw e;
    w.say(e.message);
    return 2;
  } finally {
    judges.close();
  }
}

/** The exit code of a call: 2 for one that could not be judged at all, with the reason. */
export async function exitCodeOf(argv: readonly string[], w: World): Promise<0 | 1 | 2> {
  try {
    return await check(argv, w);
  } catch (e) {
    w.say(e instanceof Error ? (e.stack ?? e.message) : String(e));
    return 2;
  }
}
