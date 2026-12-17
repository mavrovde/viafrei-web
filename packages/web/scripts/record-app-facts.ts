/**
 * viafrei-web#53: records `test/fixtures/app-facts.json` from the app release's compiled modules, once per app
 * version. Give it the root of an extracted app image (its `packages/digest/dist`, `packages/ingest/dist`). For each
 * module it checks every fact (an excerpt the module holds, an excerpt inside a named function, a pattern its code
 * does not match) and writes the module's compiled path and sha256. Any fact that does not hold fails the recording
 * and nothing is written.
 *
 *   npx tsx packages/web/scripts/record-app-facts.ts <extracted app root> <app version>
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AppFactsFile } from "../test/app-source.js";

const FIXTURE = new URL("../test/fixtures/app-facts.json", import.meta.url);

/** The compiled module of a source path: ingest compiles `src/` to `dist/`, digest to `dist/src/`. */
export function compiledOf(source: string): string {
  const m = /^packages\/(digest|ingest)\/src\/(.+)\.ts$/u.exec(source);
  if (m === null) throw new Error(`not an app source path: ${source}`);
  return m[1] === "ingest" ? `packages/ingest/dist/${m[2]!}.js` : `packages/digest/dist/src/${m[2]!}.js`;
}

/**
 * The text with its comments removed: a block comment from its opener to its closer, a line comment to its line's
 * end (a comment opener inside a string is removed too: the facts are excerpts, not a parse). One linear scan.
 */
export function stripComments(t: string): string {
  let out = "";
  let i = 0;
  while (i < t.length) {
    const block = t.indexOf("/*", i);
    const line = t.indexOf("//", i);
    const at = block === -1 ? line : line === -1 ? block : Math.min(block, line);
    if (at === -1) return out + t.slice(i);
    out += t.slice(i, at);
    if (at === block) {
      const end = t.indexOf("*/", at + 2);
      if (end === -1) return out + t.slice(at);
      i = end + 2;
    } else {
      const end = t.indexOf("\n", at + 2);
      if (end === -1) return out;
      i = end;
    }
  }
  return out;
}

/** A top-level function's text: from `function name(` to the first line that is only its closing brace. */
export function functionBody(t: string, name: string): string | undefined {
  const start = t.indexOf(`function ${name}(`);
  if (start === -1) return undefined;
  const end = t.indexOf("\n}\n", start);
  return end === -1 ? undefined : t.slice(start, end + 3);
}

export function record(root: string, app: string, recorded: string, spec: AppFactsFile): { readonly out: AppFactsFile; readonly misses: readonly string[] } {
  const misses: string[] = [];
  const files = Object.fromEntries(
    Object.entries(spec.files).map(([source, facts]) => {
      const compiled = compiledOf(source);
      const bytes = readFileSync(join(root, compiled));
      const text = bytes.toString("utf8");
      for (const c of facts.contains) if (!text.includes(c)) misses.push(`${source}: does not contain ${JSON.stringify(c)}`);
      for (const [fn, inner] of Object.entries(facts.within ?? {})) {
        const body = functionBody(text, fn);
        for (const c of inner) if (body?.includes(c) !== true) misses.push(`${source}: function ${fn} does not contain ${JSON.stringify(c)}`);
      }
      for (const a of facts.absent ?? []) if (new RegExp(a, "u").test(stripComments(text))) misses.push(`${source}: its code matches ${a}`);
      return [source, { ...facts, compiled, sha256: createHash("sha256").update(bytes).digest("hex") }];
    }),
  );
  return { out: { ...spec, app, recorded, files }, misses };
}

/** The CLI, every input injectable: the exit status, with what it printed. Writes the fixture only when every fact holds. */
export function main(args: readonly string[], fixture: URL | string, today: string): { readonly code: number; readonly out: readonly string[]; readonly err: readonly string[] } {
  const [root, version] = args;
  if (root === undefined || version === undefined || !/^\d+\.\d+\.\d+$/u.test(version)) return { code: 64, out: [], err: ["usage: record-app-facts.ts <extracted app root> <app version X.Y.Z>"] };
  const spec = JSON.parse(readFileSync(fixture, "utf8")) as AppFactsFile;
  const { out, misses } = record(root, `viafrei-app ${version}`, today, spec);
  if (misses.length > 0) return { code: 1, out: [], err: misses };
  writeFileSync(fixture, `${JSON.stringify(out, null, 2)}\n`);
  return { code: 0, out: [`recorded ${String(Object.keys(out.files).length)} modules of ${out.app}`], err: [] };
}

if (process.argv[1]?.endsWith("record-app-facts.ts") === true) {
  const r = main(process.argv.slice(2), FIXTURE, new Date().toISOString().slice(0, 10));
  for (const l of r.err) console.error(l);
  for (const l of r.out) console.log(l);
  process.exit(r.code);
}
