/**
 * Runs `place-heap-load.ts` as the production server runs: one plain bundle under node, with the production heap
 * flags. Under `tsx` the process also holds tsx's own transformed sources and their source maps — about 26 MiB on
 * 2026-12-07, more than the gap to the bound — which the built server never holds; that is the harness's heap, not the
 * site's, so the load is bundled first (esbuild, the bundler tsx itself runs on) and measured without it.
 *
 * The bundle's heap before any store is filled (`baselineMiB`, the modules, copy and API mock) was 16.3 MiB on
 * 2026-12-07. The built server (`astro build`, `dist/server/entry.mjs` under the same flags, full collection) held
 * 11.8 MiB at boot with no request, and 35.4 MiB once one request each had loaded ten routes' chunks (home de/en,
 * place, search, state, news, fuel, charging, motorway, station): with the stores' 0.40 of a 96 MiB old space, 38.4 MiB,
 * that is 73.8 MiB, within the 76.8 MiB bound (those figures were taken under a 96 MiB old space; the flags are now
 * 128 MiB, where the stores' share is 51.2 MiB and the bound 102.4 MiB).
 *
 *   node packages/web/scripts/place-heap-load-run.mjs [pages]
 *
 * Each module's `import.meta.url` but the entry's is kept as its source file's own (the API mock reads its fixtures
 * beside it); the entry's stays the bundle's, so it runs as the main script.
 * Exit status: the load's (0 within the bound, 1 over it); 2 when the bundle cannot be built.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

/** The production server's heap flags (the web Deployment's NODE_OPTIONS), and a full collection to read the live heap. */
export const PROD_HEAP_FLAGS = ["--max-old-space-size=128", "--max-semi-space-size=8", "--expose-gc"];

const entry = fileURLToPath(new URL("./place-heap-load.ts", import.meta.url));
// the real path: node names its main module by it, and the bundle compares that with argv[1]
const dir = realpathSync(mkdtempSync(join(tmpdir(), "place-heap-load-")));
const out = join(dir, "place-heap-load.mjs");
try {
  await build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    logLevel: "warning",
    banner: { js: "import { createRequire as __vfCreateRequire } from 'node:module'; const require = __vfCreateRequire(import.meta.url);" },
    plugins: [
      {
        name: "source-import-meta-url",
        setup(b) {
          // esbuild filters are Go regular expressions: no flags
          b.onLoad({ filter: /\.[cm]?ts$/ }, (a) => a.path === entry ? undefined : ({
            contents: readFileSync(a.path, "utf8").replaceAll("import.meta.url", JSON.stringify(pathToFileURL(a.path).href)),
            loader: "ts",
          }));
        },
      },
    ],
  });
} catch (err) {
  console.error("place heap load: the bundle could not be built", err);
  rmSync(dir, { recursive: true, force: true });
  process.exit(2);
}
const r = spawnSync(process.execPath, [...PROD_HEAP_FLAGS, out, ...process.argv.slice(2)], { stdio: "inherit" });
rmSync(dir, { recursive: true, force: true });
process.exit(r.status ?? 1);
