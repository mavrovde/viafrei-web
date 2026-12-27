/**
 * One judge process of the mutation check: a vitest that stays up, with one worker thread, whose modules carry the
 * mutants of the files judged (`loaded.ts`). Nothing is written into the source: the changed text exists only in this
 * process. `judges.ts` starts a few of these and gives each one test file after another.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createVitest, type TestSpecification, type Vitest } from "vitest/node";
import { FACTS_FILE, JOB_FILE, type Job } from "./job.js";
import { loadedAs, textsOf } from "./loaded.js";

export type ToJudge =
  | { readonly say: "start"; readonly root: string; readonly files: readonly { readonly file: string; readonly first: number }[]; readonly jobFile: string; readonly factsFile: string }
  | { readonly say: "run"; readonly test: string; readonly job: Job };
export type FromJudge =
  /** The test files whose modules reach a judged file, from the repository root. */
  | { readonly say: "ready"; readonly tests: readonly string[] }
  /** The file's run is over; `ok` when every test of it passed and it loaded. */
  | { readonly say: "done"; readonly ok: boolean; readonly errors: readonly string[] };

const say = (m: FromJudge): void => {
  process.send?.(m);
};

const vitestOver = (root: string, texts: ReadonlyMap<string, string>): Promise<Vitest> =>
  createVitest(
    "test",
    {
      root,
      watch: false,
      related: [...texts.keys()],
      pool: "threads",
      maxWorkers: 1,
      runner: fileURLToPath(new URL("./runner.ts", import.meta.url)),
      reporters: [{}],
      silent: true,
      // kept modules are known by their source, not by what this process makes of it
      fsModuleCache: false,
      update: "none",
      // each test's own limit is the runner's; a leftover of a stopped test is no verdict
      testTimeout: 0,
      hookTimeout: 0,
      dangerouslyIgnoreUnhandledErrors: true,
    },
    { plugins: [{ name: "mutation", enforce: "pre", transform: (code: string, id: string) => loadedAs(id, code, texts) }] },
  );

let vitest: Vitest | undefined;
let specs: ReadonlyMap<string, TestSpecification> = new Map();
let jobFile = "";

async function heard(m: ToJudge): Promise<void> {
  if (m.say === "start") {
    jobFile = m.jobFile;
    process.env[JOB_FILE] = m.jobFile;
    process.env[FACTS_FILE] = m.factsFile;
    vitest = await vitestOver(m.root, textsOf(m.root, m.files, (path) => readFileSync(path, "utf8")));
    specs = new Map((await vitest.getRelevantTestSpecifications()).map((s) => [s.moduleId.slice(m.root.length + 1), s]));
    say({ say: "ready", tests: [...specs.keys()] });
    return;
  }
  const spec = specs.get(m.test);
  if (vitest === undefined || spec === undefined) throw new Error(`mutation: no test file ${m.test}`);
  writeFileSync(jobFile, JSON.stringify(m.job));
  const { testModules } = await vitest.runTestSpecifications([spec]);
  // the files run before are in the answer too
  const mine = testModules.find((t) => t.moduleId === spec.moduleId);
  say({ say: "done", ok: mine?.ok() === true, errors: mine?.errors().map((e) => e.message) ?? [] });
}

process.on("message", (m: ToJudge) => {
  heard(m).catch((e: unknown) => {
    process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
    process.exit(2);
  });
});
// the command is gone (stopped, or out of time): nobody asks any more
process.on("disconnect", () => process.exit(0));
