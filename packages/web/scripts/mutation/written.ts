/**
 * Which mutants change only how a decided thing is written, and so are not judged. The check is for the code that
 * decides what is shown: which row, how many, in what order, whether something is shown, hidden or called old, whose
 * credit stands. What says the same in another class or with another comma has its own tests (the markup, the contrast,
 * the formats), and a thousand mutants of it would hide the few that matter.
 *
 * The rule looks at the place in the syntax tree, never at the file's name. Some it knows (`writtenAs`): a condition that
 * puts an element, a word, a sign, a link, `hidden` or `open` on the page stays a mutant, in a template too. Of others it
 * only asks (`mayBeType`): a question of a value's shape may be the type checker's, or a decision between two sources. The
 * type checker answers (`refused.ts`): only what it would not let through is left out, for nobody can write that bug.
 */
import ts from "typescript";

/** Why a mutant is left out, as the run counts it. */
export type Written = "a class, a style or a drawing's measure" | "a separator" | "a format's yes or no" | "texts put together" | "refused by the type checker: no text for an absent one" | "refused by the type checker: a question of a value's shape" | "another mutant tells it already";

/** Attributes that say how a thing looks. `hidden`, `open`, `href`, `id` (a link's target), `aria-…` and `data-…` say what it is. */
const LOOKS: ReadonlySet<string> = new Set(["class", "style", "d", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "width", "height", "points", "transform", "viewBox", "fill", "stroke"]);
const isLooks = (attribute: string): boolean => LOOKS.has(attribute) || /^stroke-[a-z]+$/.test(attribute);
/** A variable that may hold such an attribute's value; its uses tell (`onlyLooks`). */
const LOOKS_NAME = /^(?:cls|class|className|style)$/;
const FORMATS = /^(?:numberFormat|dateFormat|dateTimeFormat|pluralRules|(?:new )?Intl\.\w+|\w+\.toLocale(?:Date|Time)?String)$/;
const SHAPE_CALL = /^(?:isObj|Array\.isArray)$/;

const inner = (n: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(n) ? inner(n.expression) : n);
const outer = (n: ts.Node): ts.Node => (ts.isParenthesizedExpression(n.parent) ? outer(n.parent) : n);
const isNot = (n: ts.Expression): n is ts.PrefixUnaryExpression => ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken;
const isLogic = (n: ts.Node): n is ts.BinaryExpression => ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || n.operatorToken.kind === ts.SyntaxKind.BarBarToken);

/** The attribute a hole of a template stands in: its name, or null for a hole between tags or for a whole attribute. */
function attributeOf(span: ts.TemplateSpan): string | null {
  const { head, templateSpans } = span.parent;
  let before = head.text;
  for (const s of templateSpans) {
    if (s === span) break;
    before += `\u0000${s.literal.text}`;
  }
  const opens = before.lastIndexOf("<");
  const closes = before.lastIndexOf(">");
  // after a whole tag the hole stands between tags; without any sign of one the text is a piece of an open tag
  if (closes > opens) return null;
  return /(?:^|\s)([\w-]+)="[^"]*$/.exec(before.slice(Math.max(opens, 0)))?.[1] ?? null;
}

const standsInLooks = (n: ts.Node): boolean => ts.isTemplateSpan(n.parent) && isLooks(attributeOf(n.parent) ?? "");

/** Whether a variable is written into such attributes and read nowhere else: `cls` may be a word of a sentence as well. */
function onlyLooks(d: ts.VariableDeclaration): boolean {
  if (!ts.isIdentifier(d.name) || !LOOKS_NAME.test(d.name.text)) return false;
  const name = d.name.text;
  const uses: ts.Node[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && n.text === name && n !== d.name) uses.push(n);
    ts.forEachChild(n, visit);
  };
  // the block it is declared in: the declaration, its list, its statement, the block
  visit(d.parent.parent.parent);
  return uses.length > 0 && uses.every(standsInLooks);
}

/** Text that says nothing: blanks, commas, dots, colons. An arrow, a dash or a `?` says something. */
function saysNothing(n: ts.Expression): boolean {
  const x = inner(n);
  return ts.isStringLiteralLike(x) && /^[\s,.\u00B7:]*$/u.test(x.text);
}

/** Why the change of `n` is one of writing, whatever its type; null: it is none. */
export function writtenAs(n: ts.Node): Written | null {
  if ((n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword) && ts.isPropertyAssignment(n.parent) && (ts.isCallExpression(n.parent.parent.parent) || ts.isNewExpression(n.parent.parent.parent)) && FORMATS.test(n.parent.parent.parent.expression.getText())) return "a format's yes or no";
  for (let x: ts.Node = n; !ts.isSourceFile(x); x = x.parent) {
    // a function made here is called elsewhere: its inside is not the attribute's
    if (ts.isFunctionLike(x) || ts.isStatement(x)) return null;
    const p = x.parent;
    if (standsInLooks(x) || (ts.isVariableDeclaration(p) && p.initializer === x && onlyLooks(p))) return "a class, a style or a drawing's measure";
    if (ts.isConditionalExpression(p) && p.condition === x && saysNothing(p.whenTrue) && saysNothing(p.whenFalse)) return "a separator";
  }
  return null;
}

/** Whether a value is only asked for its shape: `typeof v === "string"`, `isObj(v)`, or whether it is there (`v !== null`). */
function asksShape(n: ts.Expression): boolean {
  const x = inner(n);
  if (isNot(x)) return asksShape(x.operand);
  if (ts.isCallExpression(x)) return SHAPE_CALL.test(x.expression.getText());
  if (!ts.isBinaryExpression(x)) return false;
  const op = x.operatorToken.getText();
  return (/^[!=]==?$/.test(op) && ts.isTypeOfExpression(x.left)) || (/^!==?$/.test(op) && /^(?:null|undefined)$/.test(x.right.getText()));
}

const sidesOf = (n: ts.Expression): ts.Expression[] => {
  const x = inner(n);
  return isLogic(x) ? [...sidesOf(x.left), ...sidesOf(x.right)] : [x];
};
/** Whether a question of the shape is one that turns the wrong shape away: `!isObj(v)`, `typeof v !== "string"`. */
const turnsAway = (n: ts.Expression): boolean => isNot(n) || (ts.isBinaryExpression(n) && n.operatorToken.getText().startsWith("!"));

/** A fallback that is compared, or written into a template, is read as the value it stands for: `(x ?? "") === ""`. */
function isReadAsIs(n: ts.Expression): boolean {
  const p = outer(n).parent;
  return ts.isTemplateSpan(p) || (ts.isBinaryExpression(p) && /^(?:[!=]==?|[<>]=?)$/.test(p.operatorToken.getText()));
}

/** What the change of `n` to `now` would be if the type checker refuses it; null: it is judged without a question. */
export function mayBeType(n: ts.Node, now: string): Written | null {
  if (!ts.isExpression(n)) return null;
  if ((now === "true" || now === "false") && sidesOf(n).every((s) => asksShape(s) && !/(?:null|undefined)$/.test(s.getText()) && turnsAway(s) === (now === "false"))) return "refused by the type checker: a question of a value's shape";
  if (!ts.isBinaryExpression(n)) return null;
  const op = n.operatorToken.getText();
  if (op === "+" || op === "+=") return "texts put together";
  if (op === "??") return /^(?:""|null|undefined)$/.test(n.right.getText()) && !isReadAsIs(n) ? "refused by the type checker: no text for an absent one" : null;
  // a side left out; "always" and "never" were asked above
  if (!isLogic(n) || now === "true" || now === "false") return null;
  const dropped = now === n.left.getText() ? n.right : n.left;
  return sidesOf(dropped).every(asksShape) ? "refused by the type checker: a question of a value's shape" : null;
}
