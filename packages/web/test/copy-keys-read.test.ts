/**
 * Every text of the language files is printed somewhere. A text nobody prints is translated 22 times for nothing.
 * The site's own words (`i18n`, the home's tiles, the news) are read by a key: the code holds the whole key, or a
 * template whose fixed parts and holes make it. The blocks' words are read as properties, so the compiler says which:
 * a property of the German file that is accessed, or a group handed on whole (looked up by a code, or taken by a
 * function that names the properties it reads).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const WEB = join(import.meta.dirname, "..");
const SRC = join(WEB, "src");
const BLOCKS = "blocks/copy/de.json";
/** The home's groups that are not tiles, and how the code reads them. */
const NOT_TILES: Readonly<Record<string, string>> = { cityNames: "by the city's key", motorwayBadge: "as a property" };

const json = (file: string): object => JSON.parse(readFileSync(join(SRC, file), "utf8")) as object;
const leaves = (o: object, at = ""): string[] => Object.entries(o).flatMap(([k, v]: [string, unknown]) => (typeof v === "object" && v !== null && !Array.isArray(v) ? leaves(v, `${at}${k}.`) : [`${at}${k}`]));
const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:ts|astro)$/u.test(f)).map((f) => ({ file: f, code: readFileSync(join(SRC, f), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, "") }));

describe("a text that is read by its key", () => {
  const code = sources.map((s) => s.code).join("\n");
  const whole = new Set([...code.matchAll(/["'`]([\w-]+(?:\.[\w-]+)*)["'`]/gu)].map((m) => m[1] ?? ""));
  /** `bizPage.u${n}t`: the fixed parts as written, one piece of a key for each hole. It has to name its first group. */
  const built = [...code.matchAll(/`(\w+\.[\w.-]*(?:\$\{[^`{}]*\}[\w.-]*)+)`/gu)].map((m) => {
    const fixed = (m[1] ?? "").split(/\$\{[^}]*\}/u).map((s) => s.replaceAll(".", String.raw`\.`));
    return new RegExp(`^${fixed.join(String.raw`[\w-]+`)}$`, "u");
  });
  const unread = (o: object): string[] => leaves(o).filter((k) => !whole.has(k) && !built.some((r) => r.test(k)));

  it("of the site's words", () => {
    expect(unread(json("i18n/de.json")), "delete the text in all languages").toEqual([]);
  });
  it("of the home's words", () => {
    const { tiles, ...others } = json("home/copy/de.json") as { tiles: object } & Record<string, unknown>;
    expect(unread(tiles), "delete the text in all languages").toEqual([]);
    expect(Object.keys(others).filter((g) => others[g] !== null).sort((a, b) => a.localeCompare(b))).toEqual(Object.keys(NOT_TILES));
  });
  it("of the news: every id is an entry's", () => {
    expect(Object.keys(json("news/i18n/de.json")).filter((id) => !whole.has(id)), "delete the entry's texts").toEqual([]);
  });
});

/** The keys of the blocks' German file the code reads, by the compiler. */
function blocksKeysRead(): Set<string> {
  const config = ts.getParsedCommandLineOfConfigFile(join(WEB, "tsconfig.json"), { noEmit: true }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined });
  const program = ts.createProgram(ts.sys.readDirectory(SRC, [".ts"]), { ...config?.options, noEmit: true });
  const checker = program.getTypeChecker();
  const read = new Set<string>();
  const isJson = (d: ts.Declaration): boolean => d.getSourceFile().fileName.endsWith(".json");
  const mark = (s: ts.Symbol | undefined): void => {
    for (const d of s?.declarations ?? []) {
      if (!d.getSourceFile().fileName.endsWith(BLOCKS)) continue;
      const path: string[] = [];
      for (let n: ts.Node = d; !ts.isSourceFile(n); n = n.parent) if (ts.isPropertyAssignment(n)) path.unshift((n.name as ts.StringLiteral).text);
      read.add(path.join("."));
    }
  };
  const markAll = (t: ts.Type): void => {
    t.getProperties().forEach(mark);
  };
  /** Taken as `object` or as a table of names: any of the group's words may be read. */
  const anyName = (t: ts.Type): boolean => (t.flags & ts.TypeFlags.NonPrimitive) !== 0 || t.getStringIndexType() !== undefined;
  /** A group handed on: the taker's own type names what it reads. */
  const handedOn = (n: ts.Expression): void => {
    const asked = checker.getContextualType(n);
    if (asked === undefined) return;
    const taker = checker.getNonNullableType(asked);
    const given = checker.getTypeAtLocation(n);
    if (anyName(taker)) markAll(given);
    else for (const q of taker.getProperties()) if (!(q.declarations ?? []).some(isJson)) mark(checker.getPropertyOfType(given, q.name));
  };
  const looked = (n: ts.ElementAccessExpression): void => {
    const group = checker.getTypeAtLocation(n.expression);
    const name = checker.getTypeAtLocation(n.argumentExpression);
    const names = name.isUnion() ? name.types : [name];
    if (names.every((x) => x.isStringLiteral())) for (const x of names) mark(checker.getPropertyOfType(group, x.value));
    else markAll(group);
  };
  const visit = (n: ts.Node): void => {
    if (ts.isPropertyAccessExpression(n)) mark(checker.getSymbolAtLocation(n.name));
    if (ts.isElementAccessExpression(n)) looked(n);
    if (ts.isBindingElement(n) && ts.isObjectBindingPattern(n.parent)) mark(checker.getTypeAtLocation(n.parent).getProperty((n.propertyName ?? n.name).getText()));
    if (ts.isCallExpression(n) && /^Object\.(?:entries|values|keys)$/u.test(n.expression.getText()) && n.arguments[0] !== undefined) markAll(checker.getTypeAtLocation(n.arguments[0]));
    if (ts.isAsExpression(n) && anyName(checker.getTypeAtLocation(n))) markAll(checker.getTypeAtLocation(n.expression));
    if (ts.isPropertyAccessExpression(n) || ts.isIdentifier(n) || ts.isElementAccessExpression(n)) handedOn(n);
    ts.forEachChild(n, visit);
  };
  for (const f of program.getSourceFiles()) if (f.fileName.startsWith(SRC) && !f.fileName.endsWith(".json")) visit(f);
  return read;
}

describe("a text that is read as a property", () => {
  it("of the blocks' words", () => {
    const read = blocksKeysRead();
    // the compiler's program holds no `.astro` file; such a file names the whole path
    for (const s of sources) if (s.file.endsWith(".astro")) for (const m of s.code.matchAll(/BLOCKS_COPY\[lang\]\.([\w.]+)/gu)) read.add(m[1] ?? "");
    const form = /\.(?:zero|one|two|few|many|other)$/u;
    const unread = leaves(json(BLOCKS)).filter((k) => !read.has(k) && !(form.test(k) && read.has(k.replace(form, ""))));
    expect(unread, "delete the text in all languages").toEqual([]);
  }, 60_000);
});
