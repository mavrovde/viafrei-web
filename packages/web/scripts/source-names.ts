/**
 * The site's product code knows no source by name: what a source is (its publisher, its licence, its notes, what its
 * rows state) comes with the API's answer, so a new source is shown and credited with no release of the site.
 *
 *   npx tsx packages/web/scripts/source-names.ts          # exit 1 on a source's name outside the exceptions, 2 when it cannot judge
 *   npx tsx packages/web/scripts/source-names.ts --list   # every name found, excepted or not
 *
 * A name is a source id the repository holds anywhere (the register's generated copies, the API's contract and its
 * recorded answers) in a string, a template or a regular expression of `src/`, comments left out. A single word that is
 * also an ordinary word (`osm`, `dwd`, `autobahn`) counts only as a whole string. The exceptions are
 * `source-names.allow.json`: per file its ids and the reason; an entry no longer needed fails too.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), "..");
export const ALLOW_PATH = join(PACKAGE, "scripts", "source-names.allow.json");
/** Files that hold data, not product code: generated copies and recorded facts, and the published news (history). */
const NOT_PRODUCT = [/^src\/generated\//u, /^src\/recorded\//u, /^src\/news\/(?:before\.ts|facts\/[^/]+\.ts)$/u];
/** Fewer ids or files than these: the check read the wrong tree and may not pass. */
const LEAST_IDS = 300;
const LEAST_FILES = 200;

export type Found = { readonly file: string; readonly line: number; readonly id: string };
export type Allowed = Readonly<Record<string, { readonly ids: readonly string[]; readonly why: string }>>;

const filesUnder = (dir: string, ext: RegExp): string[] => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && ext.test(e.name)).map((e) => join(e.parentPath, e.name));

/** Every source id the repository's data names. */
function knownIds(root = PACKAGE): Set<string> {
  const ids = new Set<string>();
  const add = (v: unknown): void => {
    if (typeof v !== "string" || !/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/u.test(v)) return;
    ids.add(v);
    // the register names a family's Mobilithek feed with this prefix, the API without it
    if (v.startsWith("mobilithek_")) ids.add(v.slice("mobilithek_".length));
  };
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (typeof v !== "object" || v === null) return;
    for (const [k, x] of Object.entries(v)) {
      if (k === "family" || k === "sourceFamily") add(x);
      // an answer's map, not the contract's schema of it (`{ type, description, additionalProperties }`)
      if (k === "notesByFamily" && typeof x === "object" && x !== null && !("additionalProperties" in x) && !("$ref" in x)) Object.keys(x).forEach(add);
      walk(x);
    }
  };
  const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8")) as unknown;
  for (const c of (read("src/generated/catalogue.json") as { credits: { id: string }[] }).credits) add(c.id);
  Object.keys((read("src/generated/register.json") as { sources: object }).sources).forEach(add);
  walk(read("test/fixtures/api-openapi.json"));
  for (const f of filesUnder(join(root, "test/fixtures/api-snapshots"), /\.json$/u)) walk(JSON.parse(readFileSync(f, "utf8")));
  return ids;
}

/** The strings of a source file with their lines, comments left out: literals, template parts, regular expressions, JSX-like text. */
export function stringsOf(file: string, text: string): { readonly text: string; readonly line: number; readonly regex: boolean }[] {
  const out: { text: string; line: number; regex: boolean }[] = [];
  const scripts: { code: string; at: number }[] = [];
  if (file.endsWith(".astro")) {
    const m = /^---\n([\s\S]*?)\n---/u.exec(text);
    const front = m === null ? "" : m[1]!;
    scripts.push({ code: front, at: 1 });
    const body = text.slice(m?.[0].length ?? 0);
    const at = text.slice(0, m?.[0].length ?? 0).split("\n").length - 1;
    // the template: its attributes, texts and expressions, line by line, without its comments
    const bare = body.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//gu, (c) => c.replace(/[^\n]/gu, " ")).replace(/(^|\s)\/\/.*$/gmu, "$1");
    bare.split("\n").forEach((l, i) => {
      const quoted = [...l.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/gu)].map((q) => q[1] ?? q[2] ?? q[3] ?? "");
      for (const q of quoted) out.push({ text: q, line: at + i + 1, regex: false });
    });
  } else scripts.push({ code: text, at: 0 });
  for (const s of scripts) {
    const tree = ts.createSourceFile(file, s.code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const visit = (n: ts.Node): void => {
      const line = (): number => s.at + tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1;
      const key = ts.isIdentifier(n) && ts.isPropertyAssignment(n.parent) && n.parent.name === n;
      if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || key) out.push({ text: n.text, line: line(), regex: false });
      else if (n.kind === ts.SyntaxKind.RegularExpressionLiteral) out.push({ text: n.getText(tree), line: line(), regex: true });
      ts.forEachChild(n, visit);
    };
    visit(tree);
  }
  return out;
}

/** The source names in a file's strings. */
export function namesIn(file: string, text: string, ids: ReadonlySet<string>): Found[] {
  const seen = new Map<string, Found>();
  for (const s of stringsOf(file, text)) {
    const words = s.text.match(/[a-z0-9]+(?:[_-][a-z0-9]+)*/gu) ?? [];
    for (const w of words) {
      const hit = ids.has(w) && (/[_-]/u.test(w) ? true : s.text === w);
      if (hit && !seen.has(w)) seen.set(w, { file, line: s.line, id: w });
    }
    // a stem in a pattern or a prefix test ("dwd_", "afir_") names its sources as well
    for (const stem of s.text.match(/(?<![a-z0-9_])[a-z0-9]+_(?![a-z0-9])/gu) ?? []) {
      if ([...ids].some((i) => i.startsWith(stem)) && !seen.has(stem)) seen.set(stem, { file, line: s.line, id: stem });
    }
  }
  return [...seen.values()];
}

/** Every source name in the product code of `root`. */
export function scan(root = PACKAGE): { readonly found: readonly Found[]; readonly files: number; readonly ids: number } {
  const ids = knownIds(root);
  const files = filesUnder(join(root, "src"), /\.(?:ts|astro|mjs)$/u).map((f) => relative(root, f)).filter((f) => !NOT_PRODUCT.some((r) => r.test(f))).sort((a, b) => Number(a > b) - Number(a < b));
  return { found: files.flatMap((f) => namesIn(f, readFileSync(join(root, f), "utf8"), ids)), files: files.length, ids: ids.size };
}

/** What is wrong: a name no exception covers, an exception nothing uses, one with no reason. */
export function judge(found: readonly Found[], allowed: Allowed): string[] {
  const out = found.filter((f) => !(allowed[f.file]?.ids.includes(f.id) ?? false)).map((f) => `${f.file}:${String(f.line)} names the source '${f.id}': take what the page needs from the API's answer`);
  for (const [file, a] of Object.entries(allowed)) {
    if (a.why.trim().length < 20) out.push(`${file}: its exception gives no reason`);
    for (const id of a.ids) if (!found.some((f) => f.file === file && f.id === id)) out.push(`${file}: the exception '${id}' is no longer used: remove it`);
  }
  return out;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const s = scan();
  if (process.argv.includes("--list")) for (const f of s.found) process.stdout.write(`${f.file}:${String(f.line)} ${f.id}\n`);
  if (s.ids < LEAST_IDS || s.files < LEAST_FILES) {
    process.stderr.write(`source-names: read ${String(s.ids)} ids and ${String(s.files)} files, too few to judge\n`);
    process.exit(2);
  }
  const wrong = judge(s.found, JSON.parse(readFileSync(ALLOW_PATH, "utf8")) as Allowed);
  for (const w of wrong) process.stderr.write(`source-names: ${w}\n`);
  process.stdout.write(`source-names: ${String(s.files)} files, ${String(s.ids)} ids, ${String(s.found.length)} names excepted\n`);
  process.exit(wrong.length === 0 ? 0 : 1);
}
