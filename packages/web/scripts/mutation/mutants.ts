/**
 * The mutants of one source file: each is one small, plausible bug in a decision, made on TypeScript's own syntax
 * tree. A mutant replaces a range of the text (`switched` puts them all in, each behind its switch).
 *
 * What is changed, and why no more: the choices of the code (a condition, a boundary, `&&`/`||`, a fallback, a sign, a
 * yes or no) and its steps (a filter, a sort or a cut left out, a call or an assignment dropped). Words and markup are
 * no mutants: a test that pins a text says nothing about a decision. Neither are types, imports, what is logged and what
 * an error says.
 */
import ts from "typescript";
import { mayBeType, writtenAs, type Written } from "./written.js";

export type Mutant = {
  /** Path from the repository root. */
  readonly file: string;
  readonly start: number;
  readonly end: number;
  readonly line: number;
  /** What stands there, and what the mutant puts in its place. */
  readonly was: string;
  readonly now: string;
};
/** One that is not judged, and why (`written.ts`). */
export type LeftOut = Mutant & { readonly why: Written };
/** One as the syntax tree gives it, before it is known what counts (`settled`). */
export type Change = Mutant & {
  /** It is writing, whatever its types. */
  readonly why: Written | null;
  /** It is writing when the type checker refuses it. */
  readonly ifRefused: Written | null;
  /** The mutants (`keyOf`) of which each tells what this one would. */
  readonly toldBy: readonly string[];
};

/** `<` and its like move by one, equality turns round: the bugs a missing boundary test lets through. */
const COMPARED: Readonly<Record<string, string>> = { "<": "<=", "<=": "<", ">": ">=", ">=": ">", "===": "!==", "!==": "===", "==": "!=", "!=": "==" };
const RECKONED: Readonly<Record<string, string>> = { "+=": "-=", "-=": "+=", "+": "-", "-": "+", "*": "/", "/": "*", "%": "*" };
/** A step of a chain that chooses, orders or cuts: left out, its receiver goes on whole. */
const STEPS: ReadonlySet<string> = new Set(["filter", "sort", "toSorted", "reverse", "toReversed", "slice", "trim", "toLowerCase"]);
/** A call that has a twin with the other meaning. */
const TWINS: ReadonlyMap<string, string> = new Map([ ["some", "every"], ["every", "some"], ["min", "max"], ["max", "min"], ["floor", "ceil"], ["ceil", "floor"], ["startsWith", "endsWith"], ["endsWith", "startsWith"] ]);
/** What is told to the log, or measured for its lines (a read's mark, a page's notes of the API), is not shown to a visitor. */
const LOGGED = /^(?:(?:log|logger|console|lines|(?:a\.)?mark)\b|logLine$|noteApi(?:Most|Problem)$)/;

const isText = (n: ts.Expression): boolean =>
  ts.isStringLiteralLike(n) || ts.isTemplateExpression(n) || (ts.isParenthesizedExpression(n) && isText(n.expression)) || (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && (isText(n.left) || isText(n.right)));

/** Whether nothing below this node is judged: types, imports, the log, an error's words. */
function isSilent(n: ts.Node, source: ts.SourceFile): boolean {
  if (ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isThrowStatement(n)) return true;
  return ts.isCallExpression(n) && LOGGED.test(n.expression.getText(source));
}

const isNot = (n: ts.Node): n is ts.PrefixUnaryExpression => ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken;

/**
 * Whether the node's value only decides a branch. "Always" and "never" of that branch are mutants of their own, and a
 * test that kills both kills the turned-round comparison too, so that one is made only where the value itself goes on.
 */
function onlyChooses(n: ts.Node): boolean {
  const p = n.parent;
  if (ts.isParenthesizedExpression(p) || isNot(p)) return onlyChooses(p);
  if (ts.isBinaryExpression(p) && (p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || p.operatorToken.kind === ts.SyntaxKind.BarBarToken)) return onlyChooses(p);
  if (ts.isIfStatement(p) || ts.isWhileStatement(p) || ts.isDoStatement(p)) return p.expression === n;
  return (ts.isConditionalExpression(p) || ts.isForStatement(p)) && p.condition === n;
}

/** Whether `a?.b.c()` goes on after this call: replaced alone, the rest of the chain would no longer stop with it. */
const inChain = (n: ts.CallExpression): boolean => ts.isOptionalChain(n) && (ts.isPropertyAccessExpression(n.parent) || ts.isElementAccessExpression(n.parent) || ts.isCallExpression(n.parent)) && n.parent.expression === n;

/** A node, the text put in its place, and the changes of which each tells what this one would. */
type Planted = readonly [at: ts.Node, now: string, toldBy?: readonly Planted[]];

const textOf = (n: ts.Node): string => n.getText();
const isFixed = (n: ts.Node): boolean => n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword;

const isOf = (x: ts.Expression, op: "&&" | "||"): x is ts.BinaryExpression => ts.isBinaryExpression(x) && textOf(x.operatorToken) === op;
/** The two sides of a condition, each alone in its place. */
const alone = (x: ts.BinaryExpression): Planted[] => [[x, textOf(x.left)], [x, textOf(x.right)]];

/**
 * A condition that always holds, and one that never does. "Always" says nothing more than `a` alone does in the place of
 * `a && b`: the case that tells them apart, where `b` does not hold, tells it as well. So with "never" and `a || b`.
 */
const condition = (x: ts.Expression): Planted[] => (isFixed(x) ? [] : [[x, "true", isOf(x, "&&") ? alone(x) : []], [x, "false", isOf(x, "||") ? alone(x) : []]]);
/** A loop's: one that never ends would tell only the time limit. */
const loop = (x: ts.Expression | undefined): Planted[] => (x === undefined || isFixed(x) ? [] : [[x, "false"]]);

/** `m[1] ?? ""` is the type checker's question about a match, not a decision. */
const isOfMatch = (n: ts.BinaryExpression): boolean => ts.isElementAccessExpression(n.left) && ts.isNumericLiteral(n.left.argumentExpression) && /^(?:""|null|0)$/.test(textOf(n.right));

function binary(n: ts.BinaryExpression): Planted[] {
  const [left, right, op] = [textOf(n.left), textOf(n.right), textOf(n.operatorToken)];
  // the side left out, whichever it is: a rule of two reasons needs a case for each of them
  // (of `a && b && c` the last alone says nothing more than `a && c` and `b && c` do: what tells one of them tells it)
  if (op === "&&" || op === "||") return [[n, left], [n, right, isOf(n.left, op) ? alone(n.left) : []]];
  if (op === "??") return isOfMatch(n) ? [] : [[n, left]];
  if (/^[!=]==?$/u.test(op) && onlyChooses(n)) return [];
  const other = COMPARED[op] ?? RECKONED[op];
  return other === undefined ? [] : [[n, `${left} ${other} ${right}`]];
}

function call(n: ts.CallExpression): Planted[] {
  if (!ts.isPropertyAccessExpression(n.expression) || inChain(n)) return [];
  const { name, expression: receiver, questionDotToken } = n.expression;
  if (STEPS.has(name.text)) return [[n, textOf(receiver)]];
  const twin = TWINS.get(name.text);
  return twin === undefined ? [] : [[n, `${textOf(receiver)}${questionDotToken ? "?." : "."}${twin}(${n.arguments.map(textOf).join(", ")})`]];
}

/** A call, an assignment or a `delete` that stands alone, left out. */
function step(n: ts.ExpressionStatement): Planted[] {
  const e = ts.isVoidExpression(n.expression) || ts.isAwaitExpression(n.expression) ? n.expression.expression : n.expression;
  const called = ts.isCallExpression(e) && e.expression.kind !== ts.SyntaxKind.SuperKeyword && !LOGGED.test(textOf(e.expression));
  const set = ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken;
  return called || set || ts.isDeleteExpression(e) ? [[n.expression, "void 0"]] : [];
}

/** The mutants of one node, as the texts put in the place of a node. */
function changesOf(n: ts.Node): Planted[] {
  if (ts.isIfStatement(n)) return condition(n.expression);
  if (ts.isConditionalExpression(n)) return condition(n.condition);
  if (ts.isWhileStatement(n) || ts.isDoStatement(n)) return loop(n.expression);
  if (ts.isForStatement(n)) return loop(n.condition);
  if (isFixed(n)) return [[n, String(n.kind !== ts.SyntaxKind.TrueKeyword)]];
  if (isNot(n)) return onlyChooses(n) ? [] : [[n, textOf(n.operand)]];
  if (ts.isBinaryExpression(n)) return binary(n);
  if (ts.isCallExpression(n)) return call(n);
  return ts.isExpressionStatement(n) ? step(n) : [];
}

const keyOf = (start: number, end: number, now: string): string => `${String(start)}:${String(end)}:${now}`;
const isTextSum = (n: ts.Node): boolean => ts.isBinaryExpression(n) && /^\+=?$/.test(textOf(n.operatorToken)) && (isText(n) || isText(n.right));

/** Every change of the file, in the order of its text, the outer one before the inner. */
export function changesIn(file: string, text: string): Change[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out = new Map<string, Change>(); // two rules that say the same make one mutant
  const visit = (n: ts.Node): void => {
    if (isSilent(n, source)) return;
    for (const [at, now, toldBy = []] of changesOf(n)) {
      const [start, end] = [at.getStart(source), at.getEnd()];
      const was = text.slice(start, end);
      if (was === now) continue;
      const line = source.getLineAndCharacterOfPosition(start).line + 1;
      const why = isTextSum(at) ? "texts put together" : writtenAs(at);
      out.set(keyOf(start, end, now), { file, start, end, line, was, now, why, ifRefused: mayBeType(at, now), toldBy: toldBy.map(([x, instead]) => keyOf(x.getStart(source), x.getEnd(), instead)) });
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
  return [...out.values()].sort((a, b) => a.start - b.start || b.end - a.end);
}

/**
 * Which changes of one file are judged, and which are left out: `isRefused`, whether the type checker would not let it
 * through (`refused.ts`); `isListed`, whether it is known to be equal to the source, so that it tells nothing of another.
 */
export function settled(changes: readonly Change[], isRefused: (c: Change) => boolean, isListed: (m: Mutant) => boolean): { readonly judged: Mutant[]; readonly leftOut: LeftOut[] } {
  const why = new Map(changes.map((c) => [c, c.why ?? (c.ifRefused !== null && isRefused(c) ? c.ifRefused : null)]));
  const tells = new Set(changes.filter((c) => why.get(c) === null && !isListed(c)).map((c) => keyOf(c.start, c.end, c.now)));
  const judged: Mutant[] = [];
  const leftOut: LeftOut[] = [];
  for (const c of changes) {
    const { file, start, end, line, was, now } = c;
    const mutant = { file, start, end, line, was, now };
    const reason = why.get(c) ?? (c.toldBy.some((k) => tells.has(k)) ? "another mutant tells it already" : null);
    if (reason === null) judged.push(mutant);
    else leftOut.push({ ...mutant, why: reason });
  }
  return { judged, leftOut };
}

/** The global every place of a mutant asks: with a mutant's number, whether that mutant is the one switched on. */
export const SWITCH = "__vfMutantOn";

/**
 * The file's text with every mutant in it, each behind its switch: mutant i of the list has the number `first + i`.
 * With none switched on (or no switch at all) it does what the source does, so one loaded copy judges them all.
 */
export function switched(text: string, mutants: readonly Mutant[], first: number): string {
  const places = new Map<string, { readonly start: number; readonly end: number; open: string }>();
  mutants.forEach((m, i) => {
    if (text.slice(m.start, m.end) !== m.was) throw new Error(`mutation: ${m.file}:${String(m.line)} does not hold the text the mutant replaces`);
    const k = `${String(m.start)}:${String(m.end)}`;
    const p = places.get(k) ?? { start: m.start, end: m.end, open: "" };
    p.open += `globalThis.${SWITCH}?.(${String(first + i)})?(${m.now}):`;
    places.set(k, p);
  });
  const opens = new Map<number, string>();
  const closes = new Map<number, string>();
  // outermost first, so an inner place opens after the one around it and closes before it
  for (const p of [...places.values()].sort((a, b) => a.start - b.start || b.end - a.end)) {
    opens.set(p.start, `${opens.get(p.start) ?? ""}(${p.open}(`);
    closes.set(p.end, `))${closes.get(p.end) ?? ""}`);
  }
  let out = "";
  let from = 0;
  for (const i of [...new Set([...opens.keys(), ...closes.keys()])].sort((a, b) => a - b)) {
    out += text.slice(from, i) + (closes.get(i) ?? "") + (opens.get(i) ?? "");
    from = i;
  }
  return out + text.slice(from);
}
