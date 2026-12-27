/**
 * Which mutants change only how a decided thing is written, and so are not judged. The check is for the code that
 * decides what is shown: which row, how many, in what order, whether something is shown, hidden or called old, whose
 * credit stands. What says the same in another class, with another comma or a rounder number has its own tests (the
 * markup, the contrast, the formats), and a thousand mutants of it would hide the few that matter.
 *
 * The rule looks at the place in the syntax tree, never at the file's name, and it leaves out only what it knows: a
 * condition that puts an element, a word, a link, `hidden` or `open` on the page stays a mutant, in a template too.
 */
import ts from "typescript";

/** Why a mutant is left out, as the run counts it. */
export type Written = "a class, a style or a drawing's measure" | "a separator" | "a number's or a date's format" | "no text for an absent one" | "one question of the answer's shape";

/** Attributes that say how a thing looks. `hidden`, `open`, `href`, `aria-…` and `data-…` say what it is. */
const LOOKS = /^(?:class|style|id|d|x|y|x1|x2|y1|y2|cx|cy|r|width|height|points|transform|viewBox|fill|stroke|stroke-[a-z]+)$/;
/** A variable or a field that holds such an attribute's value. */
const LOOKS_NAME = /^(?:cls|class|className|style)$/;
const FORMATS = /^(?:numberFormat|dateFormat|dateTimeFormat|pluralRules|(?:new )?Intl\.\w+|\w+\.toLocale(?:Date|Time)?String)$/;
const SHAPE_CALL = /^(?:isObj|Array\.isArray)$/;
/** Asked of an answer's number beside its `typeof`, it is its shape; asked of a sum of our own, a decision. */
const NUMBER_CALL = /^Number\.is(?:Finite|Integer|NaN)$/;

const bare = (n: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(n) ? bare(n.expression) : ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken ? bare(n.operand) : n);

/** The attribute a hole of a template stands in: its name, or null for a hole between tags or for a whole attribute. */
function attributeOf(span: ts.TemplateSpan): string | null {
  const { head, templateSpans } = span.parent;
  let before = head.text;
  for (const s of templateSpans) {
    if (s === span) break;
    before += `\u0000${s.literal.text}`;
  }
  const tag = before.lastIndexOf("<") > before.lastIndexOf(">") ? before.slice(before.lastIndexOf("<")) : before.includes("<") || before.includes(">") ? "" : before;
  return /(?:^|\s)([\w-]+)="[^"]*$/.exec(tag)?.[1] ?? null;
}

const textOf = (n: ts.Expression): string | null => (ts.isParenthesizedExpression(n) ? textOf(n.expression) : ts.isStringLiteralLike(n) ? n.text : null);
/** Text that says nothing: blanks, commas, dots, a dash. */
const saysNothing = (n: ts.Expression): boolean => {
  const t = textOf(n);
  return t !== null && !/[\p{L}\p{N}<>=]/u.test(t);
};

const isLogic = (n: ts.Node): n is ts.BinaryExpression => ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || n.operatorToken.kind === ts.SyntaxKind.BarBarToken);
/** The whole condition an expression is a part of. */
const chainOf = (n: ts.Node): ts.Node => (ts.isParenthesizedExpression(n.parent) || ts.isPrefixUnaryExpression(n.parent) || isLogic(n.parent) ? chainOf(n.parent) : n);

/** What a value is asked, where it is only its shape: `typeof v === "string"`, `isObj(v)`; or that it is there (`v !== null`). */
function shapeOf(n: ts.Expression): "shape" | { readonly there: string } | null {
  const x = bare(n);
  if (ts.isCallExpression(x)) {
    const called = x.expression.getText();
    return SHAPE_CALL.test(called) || (NUMBER_CALL.test(called) && chainOf(x).getText().includes(`typeof ${x.arguments[0]?.getText() ?? ""} `)) ? "shape" : null;
  }
  if (!ts.isBinaryExpression(x) || !/^[!=]==?$/.test(x.operatorToken.getText())) return null;
  if (ts.isTypeOfExpression(x.left)) return "shape";
  return /^(?:null|undefined)$/.test(x.right.getText()) && x.operatorToken.getText().startsWith("!") && x === n ? { there: x.left.getText().replaceAll("?.", ".") } : null;
}

/** Whether a text reads something of the value: a field, an entry, its size, or a function that takes it. An equality reads nothing: a value that is not there may equal another that is not. */
function reads(text: string, value: string): boolean {
  const v = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w.$])(?:${v}(?:[.[]|\\s*[<>])|${v}(?=\\s*[,)])(?<=[(,]\\s*${v}))`, "u").test(text);
}

const sidesOf = (n: ts.Expression): ts.Expression[] => {
  const x = ts.isParenthesizedExpression(n) ? n.expression : n;
  return isLogic(x) ? [...sidesOf(x.left), ...sidesOf(x.right)] : [x];
};

/**
 * Whether the side of an `&&` or `||` that a mutant leaves out only asks for the shape of an answer's value, or, before an
 * `&&`, for a value to be there which the other side reads: the type checker asks for these, and the contract with the
 * API answers them. `v === null || …` is judged: it says what holds of a value nobody knows. The condition as a whole
 * keeps its mutants, so a check that decides something is still found.
 */
function dropsShape(n: ts.BinaryExpression, dropped: ts.Expression): boolean {
  const kept = (dropped === n.left ? n.right : n.left).getText().replaceAll("?.", ".");
  return sidesOf(dropped).every((s) => {
    const shape = shapeOf(s);
    return shape === "shape" || (shape !== null && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && reads(kept, shape.there));
  });
}

/** Whether a condition that asks for the shape alone would then take every shape; that it takes none is judged. */
function acceptsAnyShape(n: ts.Expression, now: string): boolean {
  const refuses = (x: ts.Expression): boolean => (ts.isParenthesizedExpression(x) ? refuses(x.expression) : ts.isPrefixUnaryExpression(x) || /^!==?$/.test(ts.isBinaryExpression(x) ? x.operatorToken.getText() : ""));
  const sides = sidesOf(n);
  return sides.every((s) => shapeOf(s) === "shape" && refuses(s) === (now === "false"));
}

/** Why the change of `n` to `now` is one of writing; null: it is a decision, and judged. */
export function writtenOnly(n: ts.Node, now: string): Written | null {
  if (ts.isBinaryExpression(n)) {
    if (n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken && (textOf(n.right) === "" || /^(?:null|undefined)$/.test(n.right.getText()))) return "no text for an absent one";
    const dropped = !isLogic(n) ? null : now === n.left.getText() ? n.right : now === n.right.getText() ? n.left : null;
    if (dropped !== null && dropsShape(n as ts.BinaryExpression, dropped)) return "one question of the answer's shape";
  }
  if ((now === "true" || now === "false") && ts.isExpression(n) && acceptsAnyShape(n, now)) return "one question of the answer's shape";
  for (let x: ts.Node = n; !ts.isSourceFile(x); x = x.parent) {
    const p = x.parent;
    // a function made here is called elsewhere: its inside is not the attribute's or the format's
    if (ts.isFunctionLike(x) || ts.isStatement(x)) return null;
    if (ts.isTemplateSpan(p) && LOOKS.test(attributeOf(p) ?? "")) return "a class, a style or a drawing's measure";
    if ((ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p)) && p.initializer === x && LOOKS_NAME.test(p.name.getText())) return "a class, a style or a drawing's measure";
    if (ts.isConditionalExpression(p) && p.condition === x && saysNothing(p.whenTrue) && saysNothing(p.whenFalse)) return "a separator";
    if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && p.expression !== x) {
      const called = p.expression.getText();
      if (FORMATS.test(called)) return "a number's or a date's format";
      if (called.endsWith(".join")) return "a separator";
    }
  }
  return null;
}
