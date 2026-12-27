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

/** `<` and its like move by one, equality turns round: the bugs a missing boundary test lets through. */
const COMPARED: Readonly<Record<string, string>> = { "<": "<=", "<=": "<", ">": ">=", ">=": ">", "===": "!==", "!==": "===", "==": "!=", "!=": "==" };
const RECKONED: Readonly<Record<string, string>> = { "+": "-", "-": "+", "*": "/", "/": "*", "%": "*" };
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

/** The mutants of one node, as the texts put in the place of a node. */
function changesOf(n: ts.Node, source: ts.SourceFile): (readonly [ts.Node, string])[] {
  const say = (x: ts.Node): string => x.getText(source);
  /** A condition that always holds, and one that never does; a loop that never ends would tell only the time limit. */
  const condition = (x: ts.Expression, loop = false): (readonly [ts.Node, string])[] =>
    x.kind === ts.SyntaxKind.TrueKeyword || x.kind === ts.SyntaxKind.FalseKeyword ? [] : loop ? [[x, "false"]] : [[x, "true"], [x, "false"]];
  if (ts.isIfStatement(n)) return condition(n.expression);
  if (ts.isConditionalExpression(n)) return condition(n.condition);
  if (ts.isWhileStatement(n) || ts.isDoStatement(n)) return condition(n.expression, true);
  if (ts.isForStatement(n)) return n.condition === undefined ? [] : condition(n.condition, true);
  if (n.kind === ts.SyntaxKind.TrueKeyword) return [[n, "false"]];
  if (n.kind === ts.SyntaxKind.FalseKeyword) return [[n, "true"]];
  if (isNot(n)) return onlyChooses(n) ? [] : [[n, say(n.operand)]];
  if (ts.isBinaryExpression(n)) {
    const [left, right, op] = [say(n.left), say(n.right), say(n.operatorToken)];
    // the side left out, whichever it is: a rule of two reasons needs a case for each of them
    if (op === "&&" || op === "||") return [[n, left], [n, right]];
    // `m[1] ?? ""` is the type checker's question about a match, not a decision
    if (op === "??") return ts.isElementAccessExpression(n.left) && ts.isNumericLiteral(n.left.argumentExpression) && /^(?:""|null|0)$/.test(right) ? [] : [[n, left]];
    if (op === "+=" || op === "-=") return isText(n.right) ? [] : [[n, `${left} ${op === "+=" ? "-=" : "+="} ${right}`]];
    if (/^[!=]==?$/u.test(op) && onlyChooses(n)) return [];
    const other = COMPARED[op] ?? (isText(n) ? undefined : RECKONED[op]);
    return other === undefined ? [] : [[n, `${left} ${other} ${right}`]];
  }
  if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && !inChain(n)) {
    const { name, expression: receiver, questionDotToken } = n.expression;
    const twin = TWINS.get(name.text);
    if (STEPS.has(name.text)) return [[n, say(receiver)]];
    return twin === undefined ? [] : [[n, `${say(receiver)}${questionDotToken ? "?." : "."}${twin}(${n.arguments.map(say).join(", ")})`]];
  }
  if (ts.isExpressionStatement(n)) {
    const e = ts.isVoidExpression(n.expression) || ts.isAwaitExpression(n.expression) ? n.expression.expression : n.expression;
    const called = ts.isCallExpression(e) && e.expression.kind !== ts.SyntaxKind.SuperKeyword && !LOGGED.test(say(e.expression));
    const set = ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken;
    return called || set || ts.isDeleteExpression(e) ? [[n.expression, "void 0"]] : [];
  }
  return [];
}

/** Every mutant of the file, in the order of its text, the outer one before the inner. */
export function mutantsOf(file: string, text: string): Mutant[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out = new Map<string, Mutant>(); // two rules that say the same make one mutant
  const visit = (n: ts.Node): void => {
    if (isSilent(n, source)) return;
    for (const [at, now] of changesOf(n, source)) {
      const [start, end] = [at.getStart(source), at.getEnd()];
      const was = text.slice(start, end);
      if (was !== now) out.set(`${String(start)}:${String(end)}:${now}`, { file, start, end, line: source.getLineAndCharacterOfPosition(start).line + 1, was, now });
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
  return [...out.values()].sort((a, b) => a.start - b.start || b.end - a.end);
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
