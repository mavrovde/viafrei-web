/**
 * An `export` is a promise to other files. This check keeps it honest: a name exported from the site's or the design
 * package's code is named by another file of the repository, else it loses the word `export` (used in its own file) or
 * goes (used nowhere). Names are compared as whole words, so a name another file uses for something of its own passes:
 * the check never refuses a used export, and it may miss an unused one.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");
const WEB = "packages/web";
/** The folders whose exports are judged, and those whose files may use them. */
const JUDGED = [`${WEB}/src`, `${WEB}/scripts`, "packages/design/src"];
const USERS = [...JUDGED, `${WEB}/test`, `${WEB}/e2e`, "packages/design/test", "scripts"];
const ROOT_USERS = [`${WEB}/astro.config.mjs`, `${WEB}/package.json`, "packages/design/package.json", "vitest.config.ts"];
/** The checks of the API's queries, which move to the API's own repository. */
const LEAVING = /^packages\/web\/scripts\/api-(?:plan-gate|statements)/u;
/** Names a framework calls by name: Astro's routes and middleware. */
const CALLED_BY_NAME = [/^packages\/web\/src\/pages\//u, /^packages\/web\/src\/middleware\.ts$/u];

const CODE = /\.(?:ts|mts|astro|js|mjs|sh|json)$/u;
const SKIP = /(?:^|\/)(?:fixtures|goldens|generated|api-snapshots|node_modules)\//u;
const filesOf = (dir: string): string[] => readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f}`).filter((f) => CODE.test(f) && !SKIP.test(f));
const EXPORTED = /^export (?:declare )?(?:async )?(?:abstract )?(?:const|let|function\*?|class|type|interface|enum) (\w+)/gmu;

/** Every exported name no other file names: `<file> <name>`. */
function unusedExports(): string[] {
  const text = new Map([...USERS.flatMap(filesOf), ...ROOT_USERS].map((f) => [f, readFileSync(join(ROOT, f), "utf8")]));
  const namedIn = new Map<string, Set<string>>();
  for (const [file, body] of text) {
    for (const word of new Set(body.match(/\w+/gu) ?? [])) {
      const files = namedIn.get(word);
      if (files === undefined) namedIn.set(word, new Set([file]));
      else files.add(file);
    }
  }
  return [...text]
    .filter(([file]) => JUDGED.some((d) => file.startsWith(`${d}/`)) && !LEAVING.test(file) && !CALLED_BY_NAME.some((p) => p.test(file)))
    .flatMap(([file, body]) => [...body.matchAll(EXPORTED)].map((m) => m[1] ?? "").filter((name) => (namedIn.get(name)?.size ?? 0) < 2).map((name) => `${file} ${name}`));
}

describe("exports", () => {
  it("every exported name is named by another file", () => {
    expect(unusedExports()).toEqual([]);
  });
});
