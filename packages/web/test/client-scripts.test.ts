/**
 * What the browser is sent: the scripts the build bundles for it (`<script>` with an import in a component) and the
 * modules they reach. The server's settings, with a note for each, and the process's environment stay on the server.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../src");
const DESIGN = join(import.meta.dirname, "../../design/src/index.ts");
/** What only the server reads. */
const SERVER_ONLY = ["lib/settings.ts", "lib/process-env.ts"] as const;

/** Whether an import or export takes a value: a type is gone after the build. */
function takesValue(n: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(n)) return !n.isTypeOnly && (n.exportClause === undefined || !ts.isNamedExports(n.exportClause) || n.exportClause.elements.some((e) => !e.isTypeOnly));
  const c = n.importClause;
  if (c === undefined) return true;
  if (c.phaseModifier === ts.SyntaxKind.TypeKeyword) return false;
  return c.name !== undefined || c.namedBindings === undefined || ts.isNamespaceImport(c.namedBindings) || c.namedBindings.elements.some((e) => !e.isTypeOnly);
}
/** The modules a file takes values from, `import()` with a written name included. */
function importsOf(file: string, code: string): string[] {
  const out: string[] = [];
  const take = (name: ts.Expression | undefined): void => {
    if (name === undefined || !ts.isStringLiteralLike(name)) return;
    if (name.text === "@viafrei/design") out.push(DESIGN);
    else if (name.text.startsWith(".")) out.push(resolve(dirname(file), name.text.replace(/\.js$/u, ".ts")));
  };
  const visit = (n: ts.Node): void => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && takesValue(n)) take(n.moduleSpecifier);
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) take(n.arguments[0]);
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile("m.ts", code, ts.ScriptTarget.Latest));
  return out;
}
/** Every module a client script reaches, with the one that takes it. */
function reached(start: readonly string[]): Map<string, string> {
  const by = new Map(start.map((f) => [f, "the page"]));
  for (const file of by.keys()) {
    if (!existsSync(file)) continue;
    for (const next of importsOf(file, readFileSync(file, "utf8"))) if (!by.has(next)) by.set(next, relative(SRC, file));
  }
  return by;
}
const starts = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".astro"))
  .flatMap((f) => {
    const page = join(SRC, f);
    const body = readFileSync(page, "utf8").replace(/^---[\s\S]*?\n---/u, "");
    return [...body.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gu)].flatMap((m) => importsOf(page, m[1] ?? ""));
  });

describe("the scripts the browser is sent", () => {
  it.each(SERVER_ONLY)("reach no %s", (server) => {
    const by = reached(starts);
    expect(starts.length).toBeGreaterThan(0);
    expect(by.size).toBeGreaterThan(5);
    expect([...by.keys()].filter((f) => !existsSync(f)), "a module that is not found is not followed").toEqual([]);
    expect(existsSync(join(SRC, server))).toBe(true);
    expect(by.get(join(SRC, server)), "takes the server's own into the browser's script").toBeUndefined();
  });

  it("follows every form of an import, and no type", () => {
    const code = `
      import x, { type T, y } from "./a.js";
      import z, { type U } from "./b.js";
      import * as all from "./c.js";
      import "./d.js";
      export { e } from "./e.js";
      export * from "./f.js";
      const g = () => import("./g.js");
      import type { V } from "./no-1.js";
      import { type W } from "./no-2.js";
      export type { X } from "./no-3.js";
    `;
    expect(importsOf("/m/x.ts", code)).toEqual(["a", "b", "c", "d", "e", "f", "g"].map((n) => `/m/${n}.ts`));
  });
});
