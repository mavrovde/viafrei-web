/** The judge processes of one run: started once, asked one test file at a time, and replaced when a mutant never ends. */
import { fork, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { factsIn, type Fact, type Job } from "./job.js";
import type { FromJudge, ToJudge } from "./judge.js";

export type Run = { readonly facts: readonly Fact[]; readonly ok: boolean; readonly errors: readonly string[]; /** Stopped by us: nothing was heard for too long. */ readonly hung: boolean };
export type Ask = (test: string, job: Job, quietMs: number) => Promise<Run>;

/** The time a process gets to load the modules of a test file before its first test says anything. */
const LOADING_MS = 90_000;

class Judge {
  private child: ChildProcess | null = null;
  private tests: readonly string[] = [];
  private readonly dir = mkdtempSync(join(tmpdir(), "mutation-"));
  private readonly facts = join(this.dir, "facts.jsonl");

  constructor(
    private readonly root: string,
    private readonly files: readonly { readonly file: string; readonly first: number }[],
  ) {}

  /** The process, started when there is none, and the test files that reach what is judged. */
  async ready(): Promise<readonly string[]> {
    if (this.child !== null) return this.tests;
    // what a test prints is of no use here, and a worker thread writes past vitest's own silence
    this.child = fork(fileURLToPath(new URL("./judge.ts", import.meta.url)), [], { cwd: this.root, stdio: ["ignore", "ignore", "pipe", "ipc"], execArgv: ["--import", "tsx"], env: { ...process.env, LOG_LEVEL: "silent" } });
    let last = "";
    this.child.stderr?.on("data", (b: Buffer) => (last = (last + b.toString()).slice(-4000)));
    const said = await this.say({ say: "start", root: this.root, files: this.files, jobFile: join(this.dir, "job.json"), factsFile: this.facts }, () => LOADING_MS);
    if (said?.say !== "ready") throw new Error(`mutation: a judge process did not start\n${last}`);
    this.tests = said.tests;
    return this.tests;
  }

  async run(test: string, job: Job, quietMs: number): Promise<Run> {
    await this.ready();
    writeFileSync(this.facts, "");
    const said = await this.say({ say: "run", test, job }, () => (readFileSync(this.facts, "utf8") === "" ? LOADING_MS : quietMs));
    const facts = factsIn(readFileSync(this.facts, "utf8"));
    return said?.say === "done" ? { facts, ok: said.ok, errors: said.errors, hung: false } : { facts, ok: false, errors: [], hung: true };
  }

  /** Sends, and waits for the answer; null when the process ended, or was ended for writing nothing for `quiet()`. */
  private say(m: ToJudge, quiet: () => number): Promise<FromJudge | null> {
    const child = this.child;
    if (child === null) return Promise.resolve(null);
    return new Promise((done) => {
      let size = 0;
      let since = Date.now();
      const watch = setInterval(() => {
        const now = m.say === "run" ? readFileSync(this.facts).length : 0;
        if (now !== size) [size, since] = [now, Date.now()];
        if (Date.now() - since > quiet()) child.kill("SIGKILL");
      }, 500);
      const end = (said: FromJudge | null): void => {
        clearInterval(watch);
        child.off("message", heard);
        child.off("exit", gone);
        if (said === null) this.child = null;
        done(said);
      };
      const heard = (said: FromJudge): void => end(said);
      const gone = (): void => end(null);
      child.once("message", heard);
      child.once("exit", gone);
      child.send(m);
    });
  }

  close(): void {
    this.child?.kill("SIGKILL");
    this.child = null;
    rmSync(this.dir, { recursive: true, force: true });
  }
}

export class Judges {
  private readonly all: readonly Judge[];
  private readonly free: Judge[];

  constructor(count: number, root: string, files: readonly { readonly file: string; readonly first: number }[]) {
    this.all = Array.from({ length: count }, () => new Judge(root, files));
    this.free = [...this.all];
  }

  /** The test files that reach what is judged. */
  tests(): Promise<readonly string[]> {
    return (this.all[0] as Judge).ready();
  }

  /** As many asks at a time as there are processes (`main.ts` never sends more). */
  readonly ask: Ask = async (test, job, quietMs) => {
    const judge = this.free.pop();
    if (judge === undefined) throw new Error("mutation: every judge process is at work");
    try {
      return await judge.run(test, job, quietMs);
    } finally {
      this.free.push(judge);
    }
  };

  close(): void {
    for (const j of this.all) j.close();
  }
}
