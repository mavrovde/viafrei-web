/** One call of the mutation check in process: what it asks, what it says and how it ends, over judges that only talk; and what a judge loads. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exitCodeOf, repository, type World } from "../scripts/mutation/check.js";
import type { Fact } from "../scripts/mutation/job.js";
import { loadedAs, textsOf } from "../scripts/mutation/loaded.js";
import { SWITCH } from "../scripts/mutation/mutants.js";
import { mutantsOf } from "./fixtures/mutants-of.js";
import { toolPath } from "../scripts/tool-path.js";

// no module of the site: the real list of equal mutants has nothing to say of it
const TRIM = "packages/web/src/api/long.ts";
const OWN = "packages/web/test/long.test.ts";
const ROOT = new URL("../../../", import.meta.url);

/** A repository of one held module (two mutants) and one test that kills those in `kills`. */
function world(kills: readonly number[], o: Partial<World> & { readonly red?: true } = {}) {
  const said: string[] = [];
  const did: string[] = [];
  const texts: Readonly<Record<string, string>> = { [TRIM]: "export const isLong = (n: number): boolean => n > 3 === true;\n", "packages/web/src/api/none.ts": "export {};\n", "packages/web/src/site/brand.ts": "export {};\n" };
  const w: World = {
    tracked: () => Object.keys(texts),
    changedSince: () => [],
    has: () => true,
    refused: () => new Set(),
    read: (file) => texts[file] ?? 'import { isLong } from "../src/api/long.js";',
    judges: (atOnce, files) => {
      did.push(`${String(atOnce)} over ${files.map((f) => `${f.file} from ${String(f.first)}`).join(", ")}`);
      return {
        tests: () => Promise.resolve([OWN, "packages/web/test/other.test.ts"]),
        ask: (test, job) => {
          did.push(`${job.mode} ${test}`);
          const by = [0, 1, 2];
          const facts: Fact[] = job.mode === "reach" ? [{ is: "test", id: "t", name: "t", ms: 1, ok: o.red !== true, by }] : (job.mutants["t"] ?? []).map((mutant): Fact => ({ is: kills.includes(mutant) ? "killed" : "lived", mutant, test: "t" }));
          return Promise.resolve({ facts, ok: true, errors: [], hung: false });
        },
        close: () => did.push("closed"),
      };
    },
    env: { MUTATION_WORKERS: "2" },
    processors: 8,
    say: (l) => said.push(l),
    ...o,
  };
  return { w, said, did };
}

describe("one call", () => {
  it("every mutant killed: 0, and it says what it does not judge", async () => {
    const t = world([0, 1, 2]);
    expect(await exitCodeOf(["--tests=/long"], t.w)).toBe(0);
    expect(t.did.filter((d) => !d.startsWith("try"))).toEqual([`2 over ${TRIM} from 0, packages/web/src/api/none.ts from 3`, `reach ${OWN}`, "closed"]);
    expect([t.said[1], t.said[2]]).toEqual([expect.stringContaining("left out"), expect.stringContaining("not held yet: ")]);
    expect(t.said.at(-1)).toBe("mutation: 3 killed, 0 lived");
  });

  it("one lives: 1, named with its place and its change, for GitHub as an annotation", async () => {
    const [here, there] = [world([0, 2]), world([0, 2], { env: { GITHUB_ACTIONS: "true" } })];
    expect([await exitCodeOf([TRIM], here.w), await exitCodeOf([TRIM], there.w)]).toEqual([1, 1]);
    expect(here.said.filter((l) => l.startsWith("✗"))).toEqual([`✗ ${TRIM}:1  n > 3  →  n >= 3  (2 tests come by)`]);
    expect(there.said.find((l) => l.startsWith("::error"))).toBe(`::error file=${TRIM},line=1::${TRIM}:1  n > 3  →  n >= 3  (2 tests come by)`);
    expect([here.said.some((l) => l.includes("not held yet")), there.did[0]?.startsWith("7 over")]).toEqual([false, true]);
  });

  it("red with no mutant on, or a call it does not know: 2, and the judges are stopped", async () => {
    const red = world([], { red: true });
    expect(await exitCodeOf([], red.w)).toBe(2);
    expect([red.said.at(-1)?.includes("red with no mutant on"), red.did.at(-1)]).toEqual([true, "closed"]);
    const wrong = world([]);
    expect(await exitCodeOf(["--all"], wrong.w)).toBe(2);
    expect([wrong.said.join("\n").includes("unknown --all"), wrong.did]).toEqual([true, []]);
  });

  it("a change that touches no held module: 0 without a judge, in this repository too", async () => {
    const none = world([]);
    expect([await exitCodeOf([`--since=${"a".repeat(40)}`], none.w), none.did]).toEqual([0, []]);
    const said: string[] = [];
    const head = execFileSync(toolPath("git"), ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
    const here = repository((l) => said.push(l));
    expect(await exitCodeOf([`--since=${head}`], here)).toBe(0);
    expect(said).toEqual(["mutation: no module that decides what is shown is touched"]);
    expect(here.read("packages/web/src/api/trim.ts")).toContain("export");
  });
});

describe("what a judge loads", () => {
  const RETRIES = "packages/web/src/location/island/run.ts";
  const root = ROOT.pathname.replace(/\/$/, "");
  const path = `${root}/${RETRIES}`;
  const read = (file: string): string => readFileSync(file, "utf8");
  const texts = textsOf(root, [{ file: RETRIES, first: 40, mutants: mutantsOf(RETRIES, read(path)) }], read);

  it("a judged module with its mutants, but its own text where it is read as text, and any other module as it is", () => {
    expect(loadedAs(path, "", texts)).toContain(`globalThis.${SWITCH}?.(40)`);
    expect([loadedAs(`${path}?raw`, "", texts), loadedAs(`${path}.other`, "", texts)]).toEqual([undefined, undefined]);
  });

  it("the page's scripts joined anew where a judged module is in them, the others as they were", async () => {
    const given = { island: "old", refresh: "old", evf: "old", pager: "old" };
    const now = JSON.parse((await loadedAs(`${root}/packages/web/src/generated/inline-scripts.json`, JSON.stringify(given), texts)) ?? "") as Record<string, string>;
    expect(now["island"]).toContain(`${SWITCH}?.(40)`);
    expect({ ...now, island: "old" }).toEqual(given);
  });
});
