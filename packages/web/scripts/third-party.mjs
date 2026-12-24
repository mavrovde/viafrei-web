// @ts-check
/**
 * The licence texts of the npm packages whose code is in the built site. Both bundles, the server's and the browser's,
 * hold other people's code (the image ships no node_modules), and nearly every licence asks that its text and its
 * copyright line go with it. The build notes which packages it bundled, and writes each one's licence files to
 * `dist/third-party/`, which the image carries as `/licenses/third_party/`. A bundled package without a licence text
 * fails the build; the text of one that publishes none with its package stands in `scripts/third-party/`.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

/** The licences of packages that ship none: the project's own text, or the text of the project it is a fork of. */
const KEPT = new URL("./third-party/", import.meta.url);
const TEXT = /^(?:licen[cs]e|copying|notice)(?:[.-].*)?$/iu;

/** @type {(a: string, b: string) => number} */
const byName = (a, b) => a.localeCompare(b, "en");

/**
 * The folder of the npm package a bundled module comes from; null for our own code and for a module the bundler made.
 * @param {string} id
 */
export function packageRoot(id) {
  const m = /^\0?(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/?]+)[\\/]/u.exec(id);
  return m?.[1] ?? null;
}

/**
 * Copies the licence files of each package folder to `out/<name>@<version>/`; the packages written, sorted.
 * @param {Iterable<string>} roots
 * @param {string} out
 */
export function writeLicences(roots, out) {
  rmSync(out, { recursive: true, force: true });
  /** @type {string[]} */
  const done = [];
  /** @type {string[]} */
  const bare = [];
  for (const root of roots) {
    const pkg = /** @type {{ name: string, version: string }} */ (JSON.parse(readFileSync(join(root, "package.json"), "utf8")));
    const name = `${pkg.name}@${pkg.version}`;
    const files = readdirSync(root, { withFileTypes: true }).filter((f) => f.isFile() && TEXT.test(f.name));
    const own = files.some((f) => !/^notice/iu.test(f.name));
    const kept = new URL(`${pkg.name.replaceAll("/", "__")}.txt`, KEPT);
    if (!own && !existsSync(kept)) {
      bare.push(name);
      continue;
    }
    const dir = join(out, name.replaceAll("/", "__"));
    mkdirSync(dir, { recursive: true });
    if (!own) copyFileSync(kept, join(dir, "LICENSE"));
    for (const f of files) copyFileSync(join(root, f.name), join(dir, f.name));
    done.push(name);
  }
  if (bare.length > 0) throw new Error(`third-party: bundled without a licence text: ${bare.toSorted(byName).join(", ")}`);
  return [...new Set(done)].toSorted(byName);
}

/** The Astro integration: notes the packages of every bundle, and writes their licences once the build is done. */
export function thirdPartyLicences() {
  /** @type {Set<string>} */
  const roots = new Set();
  return {
    name: "viafrei:third-party-licences",
    hooks: {
      /** @param {{ updateConfig: (c: object) => unknown }} o */
      "astro:config:setup": ({ updateConfig }) => {
        updateConfig({
          vite: {
            plugins: [
              {
                name: "viafrei:bundled-packages",
                /**
                 * @param {unknown} _options
                 * @param {Record<string, { type: string, modules?: Record<string, { renderedLength: number }> }>} bundle
                 */
                generateBundle(_options, bundle) {
                  for (const part of Object.values(bundle)) {
                    for (const [id, m] of Object.entries(part.modules ?? {})) {
                      const root = m.renderedLength > 0 ? packageRoot(id) : null;
                      if (root !== null && existsSync(join(root, "package.json"))) roots.add(root);
                    }
                  }
                },
              },
            ],
          },
        });
      },
      /** @param {{ dir: URL, logger: { info: (m: string) => void } }} o */
      "astro:build:done": ({ dir, logger }) => {
        if (roots.size === 0) throw new Error("third-party: the build named no bundled package, so its licences cannot be written");
        const done = writeLicences(roots, new URL("../third-party", dir).pathname);
        logger.info(`licence texts of ${String(done.length)} bundled package(s): ${done.join(", ")}`);
      },
    },
  };
}
