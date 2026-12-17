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

const stripComments = (t: string): string => t.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, "");
const functionBody = (t: string, name: string): string | undefined => new RegExp(`function ${name}\\([\\s\\S]*?\\n\\}\\n`, "u").exec(t)?.[0];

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

if (process.argv[1]?.endsWith("record-app-facts.ts") === true) {
  const [root, version] = process.argv.slice(2);
  if (root === undefined || version === undefined || !/^\d+\.\d+\.\d+$/u.test(version)) {
    console.error("usage: record-app-facts.ts <extracted app root> <app version X.Y.Z>");
    process.exit(64);
  }
  const spec = JSON.parse(readFileSync(FIXTURE, "utf8")) as AppFactsFile;
  const { out, misses } = record(root, `viafrei-app ${version}`, new Date().toISOString().slice(0, 10), spec);
  if (misses.length > 0) {
    for (const m of misses) console.error(m);
    process.exit(1);
  }
  writeFileSync(FIXTURE, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`recorded ${Object.keys(out.files).length} modules of ${out.app}`);
}
