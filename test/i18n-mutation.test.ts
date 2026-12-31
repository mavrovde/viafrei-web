// The catalogue parity mutants (scripts/web-i18n-mutation.sh, mutation-nightly.yml): the list holds five for every catalogue
// but the German one, a new catalogue's included, and a bad argument is refused before any mutant or control runs.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "./helpers.js";

const SCRIPT = join(REPO, "scripts/web-i18n-mutation.sh");
const run = (langs: string, ...args: string[]) => spawnSync("bash", [SCRIPT, ...args], { cwd: REPO, encoding: "utf8", env: { ...process.env, WEB_I18N_MUTATION_LANGS: langs } });
const listed = (langs = ""): string[] => {
  const r = run(langs, "--list");
  expect(r.status, r.stdout + r.stderr).toBe(0);
  return r.stdout.split("\n").filter((l) => l !== "");
};
const langs = readdirSync(join(REPO, "packages/web/src/i18n")).filter((f) => f.endsWith(".json") && f !== "de.json").map((f) => f.replace(/\.json$/u, "")).sort();

describe("the catalogue parity mutants", () => {
  it("list the five mutants for every catalogue but the German one", () => {
    expect(langs.length).toBeGreaterThan(0);
    expect(listed()).toEqual(langs.flatMap((l) => ["deleted", "added", "emptied", "removed", "german"].map((k) => `${l} ${k}`)));
  });

  it("sort a given WEB_I18N_MUTATION_LANGS with LC_ALL=C, so its order changes nothing", () => {
    const [a, b] = [langs[0]!, langs[1]!];
    expect(listed(`${b} ${a}`)).toEqual(listed(`${a} ${b}`));
  });

  it("refuse an unknown argument and a catalogue that is not there with exit 2", () => {
    for (const bad of [["--shard", "1/4"], ["--list", "x"], ["x"]]) expect(run("", ...bad).status, bad.join(" ")).toBe(2);
    expect(run("xx", "--list").status).toBe(2);
  });
});
