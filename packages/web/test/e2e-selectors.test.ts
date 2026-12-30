/**
 * The browser tests read a page's HTML with the design package's parser, which throws at a selector it does not know
 * (`>`, `~=`, `:not()`). They run on GitHub alone, so each selector they hand it is read here: the literals given to its
 * functions, and to a file's own helpers that pass a parameter on.
 */
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { all, first } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";

const E2E = new URL("../e2e/", import.meta.url);
const READERS: readonly string[] = [all.name, first.name];

type Found = { readonly selectors: readonly string[]; /** Arguments whose text stands nowhere in the file. */ readonly unread: readonly string[] };

const fileOf = (name: string): string => readFileSync(new URL(name, E2E), "utf8");
const parsed = (file: string, source: string): ts.SourceFile => ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
const constantIn = (statements: readonly ts.Statement[], name: string): ts.Expression | undefined =>
  statements.filter(ts.isVariableStatement).flatMap((s) => [...s.declarationList.declarations]).find((d) => d.name.getText() === name)?.initializer;
/** A constant that another file of the browser tests exports. */
function imported(tree: ts.SourceFile, name: string): ts.Expression | null {
  for (const s of tree.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || !s.moduleSpecifier.text.startsWith("./")) continue;
    const names = s.importClause?.namedBindings;
    const own = names !== undefined && ts.isNamedImports(names) ? names.elements.find((x) => x.name.text === name) : undefined;
    const from = s.moduleSpecifier.text.replace(/\.js$/u, ".ts");
    if (own !== undefined) return constantIn(parsed(from, fileOf(from)).statements, (own.propertyName ?? own.name).text) ?? null;
  }
  return null;
}
/** What a name stands for where it is used: the constant of the nearest block, the list a loop or a callback goes over, or what another file exports. */
function valueOf(name: ts.Identifier): ts.Expression | null {
  for (let n: ts.Node = name; !ts.isSourceFile(n); n = n.parent) {
    const around = n.parent;
    if (ts.isForOfStatement(around) && ts.isVariableDeclarationList(around.initializer) && around.initializer.declarations.some((d) => d.name.getText() === name.text)) return around.expression;
    if (ts.isArrowFunction(around) && around.parameters.some((p) => p.name.getText() === name.text)) {
      const over = ts.isCallExpression(around.parent) ? around.parent.expression : null;
      return over !== null && ts.isPropertyAccessExpression(over) && around.parameters[0]?.name.getText() === name.text ? over.expression : null;
    }
    const constant = ts.isBlock(around) || ts.isSourceFile(around) ? constantIn(around.statements, name.text) : undefined;
    if (constant !== undefined) return constant;
  }
  return imported(name.getSourceFile(), name.text);
}
/** The texts an expression can be, a slot of a template as a name; null where one of them stands nowhere in the file. */
function literal(e: ts.Expression): readonly string[] | null {
  if (ts.isStringLiteralLike(e)) return [e.text];
  if (ts.isTemplateExpression(e)) return [e.head.text + e.templateSpans.map((s) => `x${s.literal.text}`).join("")];
  if (ts.isAsExpression(e) || ts.isParenthesizedExpression(e)) return literal(e.expression);
  if (ts.isIdentifier(e)) {
    const value = valueOf(e);
    return value === null ? null : literal(value);
  }
  const several = ts.isConditionalExpression(e) ? [e.whenTrue, e.whenFalse] : ts.isArrayLiteralExpression(e) ? [...e.elements] : null;
  const texts = several?.map(literal) ?? [null];
  return texts.some((t) => t === null) ? null : texts.flatMap((t) => t ?? []);
}

function selectorsIn(file: string, source: string): Found {
  const tree = parsed(file, source);
  const each = (n: ts.Node, see: (n: ts.Node) => void): void => {
    see(n);
    ts.forEachChild(n, (c) => {
      each(c, see);
    });
  };
  /** Which argument of a function is the selector. */
  const readers = new Map<string, number>();
  const helpers: { readonly name: string; readonly fn: ts.FunctionLikeDeclaration }[] = [];
  each(tree, (n) => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && n.moduleSpecifier.text === "@viafrei/design/testing") {
      const names = n.importClause?.namedBindings;
      if (names !== undefined && ts.isNamedImports(names)) for (const x of names.elements) if (READERS.includes((x.propertyName ?? x.name).text)) readers.set(x.name.text, 1);
    }
    if (ts.isFunctionDeclaration(n) && n.name !== undefined) helpers.push({ name: n.name.text, fn: n });
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer !== undefined && ts.isArrowFunction(n.initializer)) helpers.push({ name: n.name.text, fn: n.initializer });
  });
  const selectors: string[] = [];
  const unread: string[] = [];
  const passedOn = new Set<ts.Node>();
  /** The calls of the readers known so far, with what stands in the selector's place. */
  const calls = (within: ts.Node, see: (arg: ts.Expression) => void): void => {
    each(within, (n) => {
      if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return;
      const at = readers.get(n.expression.text);
      const arg = at === undefined ? undefined : n.arguments[at];
      if (arg !== undefined) see(arg);
    });
  };
  if (readers.size === 0) return { selectors, unread };
  for (let known = -1; known !== readers.size; ) {
    known = readers.size;
    for (const { name, fn } of helpers) calls(fn, (arg) => {
      const at = fn.parameters.findIndex((p) => ts.isIdentifier(p.name) && ts.isIdentifier(arg) && p.name.text === arg.text);
      if (at < 0) return;
      passedOn.add(arg);
      readers.set(name, at);
    });
  }
  calls(tree, (arg) => {
    if (passedOn.has(arg)) return;
    const said = literal(arg);
    if (said === null) unread.push(`${file}: ${arg.getText()}`);
    else selectors.push(...said);
  });
  return { selectors, unread };
}

const refused = (selectors: readonly string[]): string[] => selectors.filter((s) => {
  try {
    all("<p></p>", s);
    return false;
  } catch {
    return true;
  }
});

describe("the selectors of the browser tests", () => {
  const files = readdirSync(E2E).filter((f) => f.endsWith(".ts"));
  const found = files.map((f) => ({ f, ...selectorsIn(f, fileOf(f)) }));
  it("are all known to the parser", () => {
    expect(found.flatMap((x) => x.selectors).length).toBeGreaterThan(100);
    expect(found.flatMap((x) => refused(x.selectors).map((s) => `${x.f}: ${s}`))).toEqual([]);
  });
  it("can all be read here", () => expect(found.flatMap((x) => x.unread)).toEqual([]));
  it("this test finds a refused one: at the call, behind another name, in a constant, a template, a helper, a list", () => {
    const source = (body: string): string => `import { all as els, first } from "@viafrei/design/testing";\n${body}`;
    for (const body of ['els(h, "a > b");', 'const S = "a > b"; first(h, S);', "els(h, `a[x~='${y}']`);", 'const q = (h: string, s: string) => els(h, s); q(h, "a > b");', 'els(h, z ? "p" : "a > b");', 'for (const s of ["p", "a > b"] as const) els(h, s);', '["p", "a > b"].flatMap((s) => els(h, s));']) expect(refused(selectorsIn("x.ts", source(body)).selectors), body).toHaveLength(1);
    expect(selectorsIn("x.ts", source("els(h, of(y));")).unread).toHaveLength(1);
    expect(selectorsIn("x.ts", 'page.locator("a > b"); all(h, "a > b");')).toEqual({ selectors: [], unread: [] });
  });
});
