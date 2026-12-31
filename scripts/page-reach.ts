/**
 * Which page files a change of the site's source reaches, read from the files themselves: who imports whom, which file
 * says a text of the catalogue, which one asks a fragment. `changed-pages.ts` turns the answer into the browser tests and
 * the pictures of a release. It runs on Node alone, before anything is installed.
 *
 * An edge goes from a file to what it is made of:
 *   - every module it imports or exports from, statically or on demand, `.astro`, `.svelte`, `.css` and `.json` too, by a
 *     path of its own or through the exports of @viafrei/design;
 *   - every file a pattern of `import.meta.glob` takes;
 *   - the stylesheets a stylesheet imports;
 *   - the endpoint under `src/pages/fragment` whose address it names, for a page asks it once it stands.
 * What only stands in a type (`import type`) is no part of a page and is left out. More than the truth is no harm, for it
 * only runs a test more: an import counts whole, whichever of its names is used.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, matchesGlob, normalize } from "node:path";

const SOURCE = "packages/web/src";
const DESIGN = "packages/design";
export const PAGES_DIR = `${SOURCE}/pages/[lang]/`;
const FRAGMENTS = `${SOURCE}/pages/fragment/`;

/** The files of a folder, by their path from the repository root. */
function walk(root: string, dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .map((f) => `${dir}/${f}`)
    .filter((f) => !f.includes("/node_modules/") && !f.includes("/dist/") && statSync(join(root, f)).isFile());
}

/**
 * Where every page's own words and styles meet: each page takes only its own from them, so a change behind one of them
 * is no change of every page. A change of the file itself is.
 */
const MEETING = new Map([
  [`${SOURCE}/site/meta.ts`, "the titles and descriptions of all pages"],
  [`${SOURCE}/styles/first-screen.ts`, "the first styles of all kinds of pages"],
  [`${SOURCE}/lib/page-preload.ts`, "loads the module of every page when the server starts"],
]);
const IMPORT = /(?:^|[\s;}>])(?:import|export)\s+(?!type\b)(?:[^"'`;]*?\sfrom\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)|@import\s+(?:url\()?["']([^"']+)["']/gu;
/** A string, kept, or a comment, left out: a pattern such as "./x/*.ts" opens none. */
const COMMENT = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gmu;
const GLOB = /import\.meta\.glob\s*(?:<[^()]*>)?\(\s*(\[[^\]]*\]|["'`][^"'`]+["'`])/gu;

export type Graph = {
  /** Every file of the site's source and of the design package. */
  readonly files: ReadonlySet<string>;
  /** The files that are made of a file, directly. */
  readonly usedBy: ReadonlyMap<string, ReadonlySet<string>>;
  readonly text: (file: string) => string;
};

/** The modules @viafrei/design offers, by the name they are imported by. */
function designExports(root: string): ReadonlyMap<string, string> {
  const pkg = JSON.parse(readFileSync(join(root, DESIGN, "package.json"), "utf8")) as { readonly name: string; readonly exports: Readonly<Record<string, string | Readonly<Record<string, string>>>> };
  return new Map(
    Object.entries(pkg.exports).map(([name, target]) => {
      const file = typeof target === "string" ? target : (target["default"] ?? "");
      return [normalize(join(pkg.name, name)), normalize(join(DESIGN, file))];
    }),
  );
}

/** The graph of the site as it stands under `root`. An import of a file that is not there is an error: the map would be blind behind it. */
export function readGraph(root: string): Graph {
  const files = new Set([...walk(root, SOURCE), ...walk(root, DESIGN)]);
  const design = designExports(root);
  const texts = new Map<string, string>();
  const text = (file: string): string => {
    const known = texts.get(file);
    if (known !== undefined) return known;
    const read = readFileSync(join(root, file), "utf8");
    texts.set(file, read);
    return read;
  };
  const fragments = [...files].filter((f) => f.startsWith(FRAGMENTS));
  const usedBy = new Map<string, Set<string>>();
  const link = (part: string, whole: string): void => {
    if (MEETING.has(whole)) return;
    const by = usedBy.get(part);
    if (by === undefined) usedBy.set(part, new Set([whole]));
    else by.add(whole);
  };
  /** The file a name stands for; null when it is a package's. */
  const resolve = (from: string, name: string): string | null => {
    const bare = name.replace(/[?#].*$/u, "");
    let at: string;
    if (bare.startsWith(".")) at = normalize(join(dirname(from), bare));
    else if (bare.startsWith("@viafrei/design")) at = design.get(bare) ?? normalize(join(DESIGN, bare.slice("@viafrei/design".length)));
    else return null;
    const found = [at, at.replace(/\.js$/u, ".ts"), at.replace(/\.js$/u, ".tsx"), `${at}.ts`, `${at}/index.ts`].find((f) => files.has(f));
    if (found !== undefined) return found;
    // a file outside the two folders (the package's own package.json) is named by the change itself
    if (existsSync(join(root, at))) return null;
    throw new Error(`${from} imports '${name}', and no such file is there`);
  };
  for (const file of files) {
    if (!/\.(?:ts|astro|svelte|css|mjs|js)$/u.test(file)) continue;
    const source = text(file).replace(COMMENT, "$1");
    for (const m of source.matchAll(IMPORT)) {
      const part = resolve(file, m[1] ?? m[2] ?? m[3] ?? "");
      if (part !== null) link(part, file);
    }
    const globs = [...source.matchAll(GLOB)];
    if (globs.length !== source.split("import.meta.glob").length - 1) throw new Error(`${file}: a pattern of import.meta.glob that cannot be read`);
    for (const m of globs) {
      const names = [...(m[1] ?? "").matchAll(/["'`]([^"'`]+)["'`]/gu)].map((n) => n[1] ?? "");
      const at = (name: string): string => normalize(join(dirname(file), name));
      const [out, taken] = [names.filter((n) => n.startsWith("!")).map((n) => at(n.slice(1))), names.filter((n) => !n.startsWith("!")).map(at)];
      const parts = [...files].filter((f) => f !== file && taken.some((g) => matchesGlob(f, g)) && !out.some((g) => matchesGlob(f, g)));
      if (parts.length === 0) throw new Error(`${file}: import.meta.glob(${names.join(", ")}) takes no file`);
      for (const f of parts) link(f, file);
    }
    for (const f of fragments) {
      const address = f.slice(FRAGMENTS.length).replace(/\.ts$/u, "");
      if (f !== file && new RegExp(`(?<!pages)/fragment/${address.replace(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)}(?![\\w.-])`, "u").test(source)) link(f, file);
    }
  }
  return { files, usedBy, text };
}

/** Every file that is made of `file`, itself among them. */
export function reach(graph: Graph, file: string): ReadonlySet<string> {
  const seen = new Set([file]);
  const todo = [file];
  for (let f = todo.pop(); f !== undefined; f = todo.pop())
    for (const by of graph.usedBy.get(f) ?? []) {
      if (seen.has(by)) continue;
      seen.add(by);
      todo.push(by);
    }
  return seen;
}

const madeOf = new WeakMap<Graph, ReadonlySet<string>>();

/**
 * The files among these that are part of no page and no endpoint: the middleware, the server's own start, what only they
 * use. What ends in one of them can change any page, whichever pages it reaches beside it.
 */
export function outside(graph: Graph, files: Iterable<string>): string[] {
  let inside = madeOf.get(graph);
  if (inside === undefined) {
    const parts = new Map<string, string[]>();
    for (const [part, by] of graph.usedBy) for (const whole of by) parts.set(whole, [...(parts.get(whole) ?? []), part]);
    const seen = new Set([...graph.files].filter((f) => f.startsWith(`${SOURCE}/pages/`)));
    const todo = [...seen];
    for (let f = todo.pop(); f !== undefined; f = todo.pop())
      for (const p of parts.get(f) ?? []) {
        if (seen.has(p)) continue;
        seen.add(p);
        todo.push(p);
      }
    inside = seen;
    madeOf.set(graph, inside);
  }
  return [...files].filter((f) => !inside.has(f));
}

/** A catalogue's texts by their dotted key. */
export function flat(tree: unknown, prefix = "", out = new Map<string, string>()): ReadonlyMap<string, string> {
  if (typeof tree === "object" && tree !== null) for (const [k, v] of Object.entries(tree)) flat(v, prefix === "" ? k : `${prefix}.${k}`, out);
  else out.set(prefix, String(tree));
  return out;
}

/** A file of the texts that are asked for by their key (`t(lang, "place.choose")`). */
export const CATALOGUE = /^packages\/web\/src\/i18n\/[a-z]{2}\.json$/u;

/** What a file says of the catalogue: the keys it names whole, and the beginnings it adds a rest to (`tile.${kind}`). */
function said(text: string): { readonly whole: ReadonlySet<string>; readonly begun: readonly string[] } {
  const all = (re: RegExp): string[] => [...text.matchAll(re)].map((m) => m[1] ?? "");
  const dotted = (re: RegExp): string[] => all(re).filter((k) => k.includes("."));
  return { whole: new Set(all(/["'`]([\w.-]+)["'`]/gu)), begun: dotted(/`([\w.-]+)\$\{/gu).concat(dotted(/["']([\w.-]+\.)["']\s*\+/gu)) };
}

/** Asks which files say the text of a key. None: nobody can be named. */
export function sayers(graph: Graph): (key: string) => readonly string[] {
  const all = [...graph.files].filter((f) => /\.(?:ts|astro|svelte)$/u.test(f)).map((f) => [f, said(graph.text(f))] as const);
  return (key) => all.filter(([, s]) => s.whole.has(key) || s.begun.some((b) => key.startsWith(b))).map(([f]) => f);
}
