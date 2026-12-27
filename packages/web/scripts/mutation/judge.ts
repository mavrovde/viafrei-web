/**
 * One judge process of the mutation check: a vitest that stays up, with one worker thread, whose modules carry the
 * mutants of the files judged (`switched`). Nothing is written into the source: the changed text exists only in this
 * process. `main.ts` starts a few of these and gives each one test file after another.
 *
 * The scripts a page carries as text are joined from modules by the build (`inline-min.ts`). Their tests run the text,
 * so it is joined here from the same changed modules, and a mutant of a module is one of the shipped script as well.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createVitest, type TestSpecification, type Vitest } from "vitest/node";
import { asFunction, joining, MODULE_SCRIPTS } from "../inline-min.js";
import { FACTS_FILE, JOB_FILE, type Job } from "./job.js";
import { mutantsOf, switched } from "./mutants.js";

export type ToJudge =
  | { readonly say: "start"; readonly root: string; readonly files: readonly { readonly file: string; readonly first: number }[]; readonly jobFile: string; readonly factsFile: string }
  | { readonly say: "run"; readonly test: string; readonly job: Job };
export type FromJudge =
  /** The test files whose modules reach a judged file, from the repository root. */
  | { readonly say: "ready"; readonly tests: readonly string[] }
  /** The file's run is over; `ok` when every test of it passed and it loaded. */
  | { readonly say: "done"; readonly ok: boolean; readonly errors: readonly string[] };

const INLINE = "/src/generated/inline-scripts.json";
const say = (m: FromJudge): void => void process.send?.(m);

async function vitestOver(root: string, texts: ReadonlyMap<string, string>): Promise<Vitest> {
  const plugin = {
    name: "mutation",
    enforce: "pre" as const,
    async transform(code: string, id: string): Promise<string | undefined> {
      const path = id.split("?")[0] ?? "";
      if (path.endsWith(INLINE)) return withModules(code, texts);
      // a module read as text (`?raw`: the styles look for the classes it writes) stays the text it is
      return /[?&]raw\b/.test(id) ? undefined : texts.get(path);
    },
  };
  return createVitest(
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
    { plugins: [plugin] },
  );
}

/** The generated scripts, those with a judged module in them joined anew from the changed texts. */
async function withModules(json: string, texts: ReadonlyMap<string, string>): Promise<string> {
  const scripts = JSON.parse(json) as Record<string, string>;
  for (const script of Object.keys(MODULE_SCRIPTS) as (keyof typeof MODULE_SCRIPTS)[]) {
    let touched = false;
    const changed = {
      name: "mutation",
      setup(b: { onLoad(o: { filter: RegExp }, f: (a: { path: string }) => { contents: string; loader: "ts" } | undefined): void }): void {
        b.onLoad({ filter: /\.ts$/ }, ({ path }) => {
          const contents = texts.get(path);
          if (contents === undefined) return undefined;
          touched = true;
          return { contents, loader: "ts" };
        });
      },
    };
    const { outputFiles } = await build({ ...joining(script), plugins: [changed] });
    if (touched) scripts[script] = asFunction(script, outputFiles?.[0]?.text ?? "");
  }
  return JSON.stringify(scripts);
}

let vitest: Vitest | undefined;
let specs: ReadonlyMap<string, TestSpecification> = new Map();
let jobFile = "";

async function heard(m: ToJudge): Promise<void> {
  if (m.say === "start") {
    process.env[JOB_FILE] = jobFile = m.jobFile;
    process.env[FACTS_FILE] = m.factsFile;
    const texts = new Map(
      m.files.map(({ file, first }) => {
        const text = readFileSync(join(m.root, file), "utf8");
        return [join(m.root, file), switched(text, mutantsOf(file, text), first)] as const;
      }),
    );
    vitest = await vitestOver(m.root, texts);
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
