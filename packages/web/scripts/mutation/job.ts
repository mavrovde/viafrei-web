/**
 * What the three programs of the mutation check say to each other: the command (`main.ts`) gives a judge process
 * (`judge.ts`) a job, the runner inside its test worker (`runner.ts`) reads it from a file and writes what it saw, a
 * line for each fact. Files and not messages: a mutant that never ends stops the worker, and what it wrote stays.
 */
import type { Mutant } from "./mutants.js";

/** A module that is judged, its mutants, and the number of the first of them. */
export type Judged = { readonly file: string; readonly first: number; readonly mutants: readonly Mutant[] };

/**
 * One loading of one test file.
 * - `reach`: every test once, as the source has it, telling which mutants it comes by.
 * - `try`: each test again and again, with one mutant after another switched on.
 * - `load`: every test once with the mutant `on` switched on from the first import, for what is decided while loading.
 */
export type Job = {
  readonly mode: "reach" | "try" | "load";
  /** `try`: the mutants for each test, by the test's id. */
  readonly mutants: Readonly<Record<string, readonly number[]>>;
  /** `load`: the one switched on. */
  readonly on: number | null;
  /** Tests that fail with no mutant on (they read the source's own text): never asked. */
  readonly leaveOut: readonly string[];
  /** The least time a test gets before it counts as one that never ends. */
  readonly patienceMs: number;
};

export type Fact =
  /** `reach`: a test, its time, whether it passed, and the mutants it comes by. */
  | { readonly is: "test"; readonly id: string; readonly name: string; readonly ms: number; readonly ok: boolean; /** Why it failed: the message and what differs. */ readonly error?: string; readonly by: readonly number[] }
  /** `reach`: the mutants met outside every test, while the file is loaded or a suite set up. */
  | { readonly is: "loaded"; readonly by: readonly number[] }
  /** A mutant's turn begins. */
  | { readonly is: "turn"; readonly mutant: number }
  | { readonly is: "killed"; readonly mutant: number; readonly test: string }
  | { readonly is: "lived"; readonly mutant: number; readonly test: string }
  /** `try`: the test does not pass twice in a row, so nothing it says of a mutant counts. */
  | { readonly is: "unsteady"; readonly test: string }
  /** `try`: a mutant left something behind; the file is loaded again for the rest. */
  | { readonly is: "spoilt" };

/** The environment names a judge process hands to its test worker. */
export const JOB_FILE = "VF_MUTATION_JOB";
export const FACTS_FILE = "VF_MUTATION_FACTS";

/** A value the judge process handed on; without it the worker was started by somebody else. */
export function named(env: Readonly<Record<string, string | undefined>>, name: string): string {
  const v = env[name];
  if (v === undefined || v === "") throw new Error(`mutation: the worker has no ${name}`);
  return v;
}

/** The facts of a file, whole lines only: the last may be cut where the worker was stopped. */
export function factsIn(text: string): Fact[] {
  const lines = text.split("\n");
  lines.pop();
  return lines.map((l) => JSON.parse(l) as Fact);
}
