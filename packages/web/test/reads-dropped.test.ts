/** Nobody drops a read by a time or a catch of his own: what is not waited for, or threw, is left out through `lib/failed-reads.ts`, which notes it. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { SRC } from "./blocks-program.js";

describe("nobody drops a read by himself", () => {
  /** Who may, and why nothing is lost unsaid there. */
  const OWN: Readonly<Record<string, string>> = {
    "lib/failed-reads.ts": "the one way to drop a read",
    "lib/place-first.ts": "the page says that its cards are on their way, and its line why",
    "lib/legacy-redirects.ts": "the answer is the 503 of an address nobody can tell now",
    "server/publish-assets.ts": "no API read",
    "server/shared-assets.ts": "no API read",
    "api/cache/call.ts": "the body of a refusal, which is noted by its status",
    "api/client.ts": "every way it ends without an answer is noted there",
    "lib/capped-body.ts": "a visitor's own body, no read",
    "lib/fragment-retry.ts": "in the browser",
    "lib/card-refresh/refresh.ts": "in the browser, where the card says that it was not refreshed",
    "location/island/cards.ts": "in the browser",
    "location/island/start.ts": "in the browser",
    "location/island/suggest.ts": "in the browser",
  };
  const within = (n: ts.Node, is: (x: ts.Node) => boolean, functions: boolean): boolean => is(n) || (functions || !ts.isFunctionLike(n) ? (ts.forEachChild(n, (x) => within(x, is, functions) || undefined) ?? false) : false);
  const nothing = (n: ts.Node): boolean => n.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(n) && n.text === "undefined") || (ts.isBlock(n) && n.statements.length === 0);
  /** `x.catch(() => null)` (or undefined, or nothing) whose value is used; a bare statement marks a promise as handled that is awaited elsewhere. */
  const caughtAway = (n: ts.Node): boolean => {
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== "catch" || ts.isExpressionStatement(n.parent)) return false;
    const f = n.arguments[0];
    return f !== undefined && (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) && nothing(f.body);
  };
  /** A `try` that waits for something, and a `catch` that neither throws nor looks at the error. */
  const triedAway = (n: ts.Node): boolean => {
    if (!ts.isTryStatement(n) || n.catchClause === undefined || !within(n.tryBlock, ts.isAwaitExpression, false)) return false;
    const { variableDeclaration: v, block } = n.catchClause;
    const err = v !== undefined && ts.isIdentifier(v.name) ? v.name.text : null;
    return !within(block, (x) => ts.isThrowStatement(x) || (ts.isIdentifier(x) && x.text === err), true);
  };
  const timed = (n: ts.Node): boolean => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "withDeadline";
  const drops = (code: string): boolean => within(ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true), (n) => timed(n) || caughtAway(n) || triedAway(n), true);

  it("by a time (`withDeadline`), a catch that answers nothing, or a `try` whose error nobody reads", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:ts|astro)$/u.test(f) && !f.endsWith(".d.ts"));
    // of a page's file its own code, between the fences
    const codeOf = (f: string): string => {
      const text = readFileSync(join(SRC, f), "utf8");
      return f.endsWith(".astro") ? (text.split(/^---$/mu)[1] ?? "") : text;
    };
    const own = files.filter((f) => drops(codeOf(f)));
    expect(own.filter((f) => !(f in OWN))).toEqual([]);
    expect(Object.keys(OWN).filter((f) => !own.includes(f)), "no longer one").toEqual([]);
  });
  it.each([
    ["await withDeadline(p, 5, null);", true],
    ["const r = await p.catch(() => null);", true],
    ["const r = await p.catch(() => undefined);", true],
    ["await p.catch(() => {});", true],
    ["p.catch(() => undefined);", false],
    ["async () => { try { await p; } catch {} };", true],
    ["async () => { try { return await p; } catch (err) { return null; } };", true],
    ["async () => { try { return await p; } catch (err) { log(err); return null; } };", false],
    ["async () => { try { return await p; } catch { throw new Error(); } };", false],
    ["try { decode(x); } catch { y = null; }", false],
  ])("%s: %s", (code, is) => {
    expect(drops(code)).toBe(is);
  });
});
