/**
 * Finds a second writing of a shared helper by what it does, not by how it is spelled: every function of a file that
 * needs nothing but its parameters, shared helpers and constants of its own file is run over the samples of each shared
 * function, and one that answers all of them alike is a copy. The object test is found by its three parts, in any order.
 *
 * Not seen: a function with a `for` or `while` loop, its own or in a constant it needs (a sample could run it for ever),
 * one with a further parameter that has a default, an async one, and one that needs more of its file than its constants.
 */
import { inspect } from "node:util";
import { runInThisContext } from "node:vm";
import { esc } from "@viafrei/design";
import ts from "typescript";
import * as attributes from "../src/shared/attributes.js";
import * as geo from "../src/shared/geo.js";
import * as html from "../src/shared/html.js";
import * as json from "../src/shared/json.js";
import * as text from "../src/shared/text.js";

type Fn = (...args: unknown[]) => unknown;
type Samples = readonly (readonly unknown[])[];

/** Values of every kind, some of which a function of a page treats apart (a long date, a private person, a court's name): it is no copy then. */
const VALUES: Samples = [undefined, null, 0, 1.5, -1, 7, Number.NaN, Infinity, "", "  ", " a  b\n", "a", "2026-12-25T09:00:00Z", "Fri Dec 25 2026 09:00:00 GMT+0100 (Central European Standard Time)", true, [], [1, "", " x ", null, { a: 1 }, []], {}, { a: 1 }, { publisher: "Privatperson", text: "t" }].map((v) => [v]);
const TEXTS: Samples = ["", "a", ` a & b < c > "d" 'e' `, "&amp;lt; &quot;x&quot; &#39;y&#39; &gt;", "18. 12..", "18. 12...", "{a} b", "OLG Karlsruhe"].map((v) => [v]);
const POINTS: Samples = [[{ lat: 50.94, lon: 6.96 }, { lat: 53.55, lon: 10 }], [{ lat: 48, lon: 11 }, { lat: 48, lon: 11.001 }]];
const TAGS: Samples = [[' a="x &amp; y" b="2"', "a"], [' a="1"', "c"], ["", "a"]];
const HOLES: Samples = [["{a} & {b}", { a: "<1>", b: 2 }], ["{a}", {}], ["x", {}]];
const SLOTS: Samples = [["{a} & {b}", { a: "<i>" }, { b: "<2>" }], ["x", {}, {}]];
/** What each shared function is asked. */
const ASKED: Readonly<Record<string, Samples>> = { oneSpaced: [...TEXTS, [" a  b\n\tc "], [5]], metresBetween: POINTS, compassEighth: POINTS, attributeOf: TAGS, fill: HOLES, fillHtml: SLOTS, shownValue: [["a", 5, null], ["abcdef", 5, null], ["<b>", 9, null], [null, 9, null], ["ab", 9, "x"]] };
const functionsOf = (m: object): [string, Fn][] => Object.entries(m).flatMap(([k, v]) => (typeof v === "function" ? [[k, v as Fn] as [string, Fn]] : []));
const SHARED: readonly (readonly [string, Fn, Samples])[] = [
  ...functionsOf(json).map(([k, f]) => [k, f, VALUES] as const),
  ...functionsOf({ ...html, ...text, ...geo, ...attributes, esc }).map(([k, f]) => [k, f, ASKED[k] ?? TEXTS] as const),
];
const PROVIDED = new Map(SHARED.map(([k, f]) => [k, f]));
const GLOBALS: ReadonlySet<string> = new Set(["Array", "Date", "Infinity", "JSON", "Math", "NaN", "Number", "Object", "RegExp", "Set", "Map", "String", "Boolean", "parseFloat", "parseInt", "isNaN", "undefined"]);

const answer = (f: Fn, args: readonly unknown[]): string => {
  try {
    return inspect(f(...args) ?? null, { depth: 5 });
  } catch {
    return "throws";
  }
};
const shared = SHARED.map(([name, f, asked]) => ({ name, asked, params: asked[0]?.length ?? 1, said: asked.map((a) => answer(f, a)) }));

type FunctionNode = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration | ts.MethodDeclaration;
const isFunction = (n: ts.Node): n is FunctionNode => (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) || (ts.isMethodDeclaration(n) && ts.isObjectLiteralExpression(n.parent) && ts.isIdentifier(n.name))) && n.body !== undefined;
const parse = (code: string): ts.SourceFile => ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true);
/** An `.astro` file's own code: its frontmatter. */
const codeOf = (file: string, source: string): string => (file.endsWith(".astro") ? (/^---\n([\s\S]*?)\n---/u.exec(source)?.[1] ?? "") : source);
const each = (n: ts.Node, visit: (n: ts.Node) => void, skip: (n: ts.Node) => boolean = () => false): void => {
  if (skip(n)) return;
  visit(n);
  n.forEachChild((c) => each(c, visit, skip));
};
const isType = (n: ts.Node): boolean => ts.isTypeNode(n) || ts.isTypeParameterDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n);

/** The names a piece of code reads that it does not declare itself; what stands in its types is not read. */
function freeNames(code: ts.Node): ReadonlySet<string> {
  const declared = new Set<string>();
  const read = new Set<string>();
  each(code, (n) => {
    if ((ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n) || ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n)) && n.name !== undefined && ts.isIdentifier(n.name)) declared.add(n.name.text);
    if (!ts.isIdentifier(n)) return;
    const p = n.parent;
    if ((ts.isPropertyAccessExpression(p) && p.name === n) || ((ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) && p.name === n)) return;
    read.add(n.text);
  }, isType);
  return new Set([...read].filter((x) => !declared.has(x)));
}
const jsOf = (code: string): string => ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } }).outputText.replace(/^"use strict";/u, "").trim().replace(/;$/u, "");

/** The code of a name, written when it is first asked for: most constants of a file are needed by none of its functions. */
const once = (write: () => string): (() => string) => {
  let code: string | undefined;
  return () => (code ??= write());
};

/** A file's own constants and functions, as code; and the shared names it imports, by the name it gives them. */
function namesOf(file: ts.SourceFile): { readonly own: ReadonlyMap<string, () => string>; readonly imported: ReadonlyMap<string, Fn> } {
  const own = new Map<string, () => string>();
  const imported = new Map<string, Fn>();
  for (const s of file.statements) {
    if (ts.isFunctionDeclaration(s) && s.name !== undefined) own.set(s.name.text, once(() => `(${jsOf(s.getText().replace(/^(?:export |default )+/u, ""))})`));
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) {
      const value = d.initializer;
      if (ts.isIdentifier(d.name) && value !== undefined) own.set(d.name.text, once(() => jsOf(`(${value.getText()})`)));
    }
    if (!ts.isImportDeclaration(s) || s.importClause?.namedBindings === undefined || !ts.isNamedImports(s.importClause.namedBindings)) continue;
    for (const e of s.importClause.namedBindings.elements) {
      const f = PROVIDED.get((e.propertyName ?? e.name).text);
      if (f !== undefined) imported.set(e.name.text, f);
    }
  }
  return { own, imported };
}

/** Code that could run for ever on a sample. */
const loops = (code: string): boolean => /\b(?:while|for)\b/u.test(code);

/** The function as one to call; null when it loops, or needs something of its surroundings that is no constant of the file. */
function runnable(js: string, names: ReturnType<typeof namesOf>): Fn | null {
  const code: string[] = [];
  const given = new Map<string, Fn>();
  const done = new Set<string>();
  const need = (part: string): boolean =>
    [...freeNames(parse(part))].every((n) => {
      if (GLOBALS.has(n) || done.has(n)) return true;
      done.add(n);
      const f = names.imported.get(n);
      if (f !== undefined) return given.set(n, f) !== undefined;
      const own = names.own.get(n)?.();
      if (own === undefined || loops(own) || !need(own)) return false;
      code.push(`const ${n} = ${own};`);
      return true;
    });
  if (loops(js) || !need(js)) return null;
  try {
    return (runInThisContext(`((${[...given.keys()].join(", ")}) => { ${code.join("\n")}\nreturn (${js}); })`) as (...f: Fn[]) => Fn)(...given.values());
  } catch {
    return null;
  }
}

/** A function that only hands its parameters to another one gives it a name; it writes nothing twice. */
function onlyCalls(n: FunctionNode): boolean {
  let e: ts.Node | undefined = n.body;
  if (e !== undefined && ts.isBlock(e)) e = e.statements.length === 1 && ts.isReturnStatement(e.statements[0]!) ? e.statements[0].expression : undefined;
  while (e !== undefined && (ts.isParenthesizedExpression(e) || ts.isAsExpression(e))) e = e.expression;
  return e !== undefined && ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.arguments.every((a) => ts.isIdentifier(a));
}

/** The shared functions a file writes again, as `name of the file's function = shared name`. */
export function copiesIn(file: string, source: string): readonly string[] {
  const parsed = parse(codeOf(file, source));
  const names = namesOf(parsed);
  const out: string[] = [];
  each(parsed, (n) => {
    if (!isFunction(n) || onlyCalls(n) || n.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true) return;
    const alike = shared.filter((s) => s.params === n.parameters.length || (s.params > 1 && n.parameters.length > 1));
    if (alike.length === 0) return;
    // asked of the file as it is parsed: most functions need more than their file's constants, and their code is never written
    if ([...freeNames(n)].some((x) => x !== n.name?.getText() && !GLOBALS.has(x) && !names.imported.has(x) && !names.own.has(x))) return;
    const code = n.getText().replace(/^(?:export |default )+/u, "");
    const f = runnable(jsOf(ts.isMethodDeclaration(n) ? `({ ${code} }).${n.name.getText()}` : `(${code})`), names);
    if (f === null) return;
    const name = n.name?.getText() ?? (ts.isVariableDeclaration(n.parent) ? n.parent.name.getText() : "a function in place");
    out.push(...alike.filter((s) => s.asked.every((a, i) => answer(f, a) === s.said[i])).map((s) => `${name} = ${s.name}`));
  });
  return out;
}

const bare = (e: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e) ? bare(e.expression) : ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken ? bare(e.operand) : e);
const parts = (e: ts.Expression): readonly ts.Expression[] => {
  const x = bare(e);
  const joins = ts.isBinaryExpression(x) && (x.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || x.operatorToken.kind === ts.SyntaxKind.BarBarToken);
  return joins ? [...parts(x.left), ...parts(x.right)] : [x];
};
/** What one part of a condition says of a value: that it is an object, is something, is a list. */
function said(e: ts.Expression): { readonly of: string; readonly what: "object" | "something" | "list" } | null {
  if (ts.isCallExpression(e) && e.expression.getText() === "Array.isArray" && e.arguments[0] !== undefined) return { of: bare(e.arguments[0]).getText(), what: "list" };
  if (!ts.isBinaryExpression(e)) return { of: e.getText(), what: "something" };
  if (!/^[!=]==?$/u.test(e.operatorToken.getText())) return null;
  const sides = [bare(e.left), bare(e.right)] as const;
  const type = sides.find(ts.isTypeOfExpression);
  if (type !== undefined) return sides.some((x) => ts.isStringLiteral(x) && x.text === "object") ? { of: bare(type.expression).getText(), what: "object" } : null;
  const value = sides.find((x) => !/^(?:null|undefined)$/u.test(x.getText()));
  return value === undefined || sides.every((x) => x === value || !/^(?:null|undefined)$/u.test(x.getText())) ? null : { of: value.getText(), what: "something" };
}

/** The conditions of a file that are the object test (`isObj`): an object, not null, not a list, of one value. */
export function objectTestsIn(file: string, source: string): readonly string[] {
  const out: string[] = [];
  each(parse(codeOf(file, source)), (n) => {
    if (!ts.isBinaryExpression(n) || (ts.isBinaryExpression(n.parent) && parts(n.parent).length > 1)) return;
    const all = parts(n).flatMap((x) => said(x) ?? []);
    if (all.some((x) => x.what === "object" && (["something", "list"] as const).every((w) => all.some((y) => y.what === w && y.of === x.of)))) out.push(n.getText());
  });
  return out;
}
