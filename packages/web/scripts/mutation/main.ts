/**
 * The mutation check: do the tests notice a wrong decision? Every mutant (`mutants.ts`) of the modules that decide what
 * is shown (`scope.ts`) must make a test fail. One that lives is named with its file, line and change, and the run is
 * red: it wants a test of the behaviour, or its reason in `equivalent.json` when no test could tell it from the source.
 *
 *   npm run mutation                              every module of the scope
 *   npm run mutation -- src/api/cache/rule.ts …   these modules (also ones the scope does not hold yet)
 *   npm run mutation -- --since=<commit>          the scope's modules changed since then (a pull request)
 *   npm run mutation -- --shard=2/6               one of six parts of it (the night)
 *   npm run mutation -- src/api/trim.ts --tests=cache,trim
 *                                                 while tests are written: asks only the test files whose names hold one of
 *                                                 the words, so a mutant it names may be killed by another
 *
 * MUTATION_WORKERS (1 to 32, else the processors less one): the test files judged at a time.
 * Exit 0: every mutant was killed. 1: one lived, or an entry of `equivalent.json` fits nothing. 2: could not judge.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { shardArg } from "../shard-arg.js";
import { toolPath } from "../tool-path.js";
import { asWhole } from "./equivalent.js";
import { Judges } from "./judges.js";
import { mutantsOf, type Mutant } from "./mutants.js";
import { inScope, isAsked, NOT_HELD, readsSourceText, shareOf } from "./scope.js";
import { RedTests, verdictsOf } from "./verdicts.js";

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url)).replace(/\/$/, "");
const git = (...args: readonly string[]): string[] => execFileSync(toolPath("git"), args, { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const say = (line: string): void => void process.stdout.write(`${line}\n`);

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
  return tracked.filter((f) => inScope(f) && (changed === null || changed.has(f)));
}

/** The words of `--tests=`; null when every test is asked. */
export const testWords = (argv: readonly string[]): readonly string[] | null => argv.find((a) => a.startsWith("--tests="))?.slice("--tests=".length).split(",") ?? null;

/** Per module, the test files that name it: its own tests, which are asked first about its mutants. */
export function ownTests(modules: readonly string[], tests: readonly { readonly file: string; readonly text: string }[]): ReadonlySet<string>[] {
  return modules.map((m) => {
    const named = `${m.replace(/^packages\/web\/src/, "").replace(/\.ts$/, "")}.`;
    return new Set(tests.filter((t) => t.text.includes(named)).map((t) => t.file));
  });
}

/** A mutant as the report names it. */
const nameOf = (m: Mutant): string => {
  const short = (s: string): string => s.replace(/\s+/g, " ").slice(0, 160);
  return `${m.file}:${String(m.line)}  ${short(m.was)}  →  ${short(m.now)}`;
};

async function main(argv: readonly string[]): Promise<number> {
  const started = Date.now();
  const tracked = git("ls-files", "--cached", "--others", "--exclude-standard", "packages/web/src/*.ts");
  const files = filesFor(argv, tracked, (commit) => git("diff", "--name-only", "--diff-filter=d", `${commit}...HEAD`, "--", "packages/web/src"));
  const made = files.map((file) => ({ file, text: readFileSync(join(ROOT, file), "utf8") })).map(({ file, text }) => ({ file, text, mutants: mutantsOf(file, text) }));
  const mine = shareOf(made, shardArg(argv), (m) => m.mutants.length);
  if (mine.length === 0) {
    say("mutation: no module that decides what is shown is touched");
    return 0;
  }
  const all = mine.flatMap((m) => m.mutants);
  const { equivalent, stale } = asWhole(mine);
  say(`mutation: ${String(all.length)} mutants of ${String(mine.length)} modules, ${String(equivalent.size)} of them equal to the source`);
  if (!argv.some((a) => !a.startsWith("--"))) say(`  not held yet: ${NOT_HELD}`);
  let first = 0;
  const numbered = mine.map((m) => ({ file: m.file, first: (first += m.mutants.length) - m.mutants.length }));
  const atOnce = workersFrom(process.env["MUTATION_WORKERS"], availableParallelism());
  const words = testWords(argv);
  const judges = new Judges(atOnce, ROOT, numbered);
  try {
    const tests = (await judges.tests()).filter((t) => isAsked(t) && (words === null || words.some((w) => t.includes(w))));
    const own = ownTests(mine.map((m) => m.file), tests.map((file) => ({ file, text: readFileSync(join(ROOT, file), "utf8") })));
    const moduleOf = mine.flatMap((m, i) => m.mutants.map(() => i));
    const verdicts = await verdictsOf({ count: all.length, leave: equivalent, tests, isOwn: (file, m) => own[moduleOf[m] ?? -1]?.has(file) === true, loads: true, ask: judges.ask, atOnce, redAllowed: readsSourceText, tell: (l) => say(`  ${l} (${String(Math.round((Date.now() - started) / 1000))} s)`) });
    const lived = verdicts.filter((v) => !v.killed);
    for (const v of lived) {
      const m = all[v.mutant] as Mutant;
      say(`${process.env["GITHUB_ACTIONS"] === "true" ? `::error file=${m.file},line=${String(m.line)}::` : "✗ "}${nameOf(m)}  (${v.tests === 0 ? "no test comes by" : `${String(v.tests)} tests come by`}${v.unasked === 0 ? "" : `; ${String(v.unasked)} files were not loaded for it`})`);
    }
    for (const s of stale) say(`✗ equivalent.json: ${s.file} has no mutant "${s.was}" → "${s.now}" on a line "${s.line}"`);
    say(`mutation: ${String(verdicts.length - lived.length)} killed, ${String(lived.length)} lived`);
    return lived.length + stale.length > 0 ? 1 : 0;
  } catch (e) {
    if (!(e instanceof RedTests)) throw e;
    say(e.message);
    return 2;
  } finally {
    judges.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: unknown) => {
      say(e instanceof Error ? (e.stack ?? e.message) : String(e));
      process.exit(2);
    },
  );
}
