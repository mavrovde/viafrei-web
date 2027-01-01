/**
 * The test runner of the mutation check, inside vitest's worker. Loading a test file costs a hundred times what one
 * small test does, so a file is loaded once and each of its tests is repeated with one mutant after another switched
 * on (`switched`, mutants.ts), its hooks included. Only vitest's hooks are here; what they decide is `session.ts`.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { stripVTControlCharacters } from "node:util";
import { TestRunner, vi, type RunnerTestCase, type SerializedConfig } from "vitest";
import { FACTS_FILE, JOB_FILE, named, type Job } from "./job.js";
import { SWITCH } from "./mutants.js";
import { Session, within } from "./session.js";

const facts = named(process.env, FACTS_FILE);
const session = new Session(JSON.parse(readFileSync(named(process.env, JOB_FILE), "utf8")) as Job, (f) => appendFileSync(facts, `${JSON.stringify(f)}\n`));
(globalThis as Record<string, unknown>)[SWITCH] = session.isOn;

// a test may put its own clock in the place of these
const clock = performance.now.bind(performance);
const timers = { set: setTimeout, clear: clearTimeout };

/** What is kept of a failure: its message, then the lines that differ (a comparison's message alone names no value). */
const REASON_MAX = 2000;
const reasonOf = (e: { readonly message?: string; readonly diff?: string } | undefined): string | undefined =>
  e === undefined ? undefined : stripVTControlCharacters([e.message, e.diff].filter((x) => x !== undefined).join("\n")).slice(0, REASON_MAX);

export default class MutationRunner extends TestRunner {
  private began = 0;
  private isAsked = true;

  constructor(config: SerializedConfig) {
    super(config);
  }

  override async onBeforeRunTask(test: RunnerTestCase): Promise<void> {
    await super.onBeforeRunTask(test);
    if (test.mode !== "run" && test.mode !== "queued") return;
    const repeats = session.begins(test.id);
    if (repeats === null) test.mode = "skip";
    else if (repeats > 0) test.repeats = repeats;
  }

  override onBeforeTryTask(test: RunnerTestCase, options: { retry: number; repeats: number }): void {
    super.onBeforeTryTask(test, options);
    this.isAsked = session.next();
    this.began = clock();
  }

  async runTask(test: RunnerTestCase): Promise<void> {
    if (!this.isAsked) return;
    const run = TestRunner.getTestFn(test) as () => Promise<void>;
    const limit = session.limitMs();
    await (limit === null ? run() : within(limit, run, timers));
  }

  override async onAfterRetryTask(test: RunnerTestCase, options: { retry: number; repeats: number }): Promise<void> {
    await super.onAfterRetryTask(test, options);
    const result = test.result;
    if (result === undefined) return;
    const threw = result.state === "fail";
    const ended = session.ended({ id: test.id, name: test.fullName, ms: clock() - this.began, threw, fails: test.fails === true, error: reasonOf(result.errors?.[0]) });
    if (!ended.goesOn) return;
    if (ended.failed) vi.useRealTimers(); // a test that stopped half way has not put the clock back
    result.state = "pass";
    delete result.errors;
    result.attempts?.splice(0);
  }

  override async onAfterRunSuite(suite: Parameters<TestRunner["onAfterRunSuite"]>[0]): Promise<void> {
    await super.onAfterRunSuite(suite);
    if ("filepath" in suite) session.through();
  }
}
