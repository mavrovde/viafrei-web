/**
 * The selectors of the small document (`small-dom.ts`): tags, ids, classes, attributes, `:not()`, `:checked`, `:scope`,
 * the descendant and the child combinator, and lists of them. Anything else throws, so no test passes on a selector that
 * was not understood.
 */
export type Selectable = {
  readonly tag: string;
  readonly id: string;
  readonly checked: boolean;
  readonly parentElement: Selectable | null;
  readonly classList: { contains(name: string): boolean };
  getAttribute(name: string): string | null;
};
type Test = (e: Selectable, scope: Selectable) => boolean;
type Step = { readonly child: boolean; readonly test: Test };

/** The parts of a selector list, cut at its commas outside brackets. */
const listOf = (selector: string): string[] => selector.split(/,(?![^([]*[)\]])/u).map((s) => s.trim());

const RULES: readonly (readonly [RegExp, (m: RegExpExecArray) => Test])[] = [
  [/^\[([\w-]+)(?:=(?:"([^"]*)"|([^\]"]*)))?\]/u, ([, name = "", quoted, bare]) => (e) => ((want) => (want === undefined ? e.getAttribute(name) !== null : e.getAttribute(name) === want))(quoted ?? bare)],
  [/^#([\w-]+)/u, ([, id]) => (e) => e.id === id],
  [/^\.([\w-]+)/u, ([, name = ""]) => (e) => e.classList.contains(name)],
  [/^:not\(([^)]*)\)/u, ([, inner = ""]) => ((not) => (e, scope) => !not(e, scope))(compile(inner))],
  [/^:checked/u, () => (e) => e.checked],
  [/^:scope/u, () => (e, scope) => e === scope],
  [/^[a-z][\w-]*/iu, ([tag]) => (e) => e.tag === tag.toLowerCase()],
];

/** One compound (`a.pcard[data-card]`) as a test, and how much of the text it took. */
const compoundOf = (text: string, whole: string): readonly [Test, number] => {
  const tests: Test[] = [];
  let at = 0;
  while (at < text.length && !/[\s>]/u.test(text.charAt(at))) {
    const rest = text.slice(at);
    const found = RULES.map(([re, make]) => ((m) => (m === null ? null : ([make(m), m[0].length] as const)))(re.exec(rest))).find((x) => x !== null);
    if (!found) throw new Error(`small-dom: a selector it does not know: ${whole}`);
    tests.push(found[0]);
    at += found[1];
  }
  return [(e, scope) => tests.every((t) => t(e, scope)), at];
};

const stepsOf = (part: string): readonly Step[] => {
  const steps: Step[] = [];
  let rest = part;
  while (rest !== "") {
    const gap = /^[\s>]*/u.exec(rest)?.[0] ?? "";
    const [test, length] = compoundOf(rest.slice(gap.length), part);
    steps.push({ child: gap.includes(">"), test });
    rest = rest.slice(gap.length + length);
  }
  return steps;
};
const hits = (steps: readonly Step[], at: number, e: Selectable | null, scope: Selectable): boolean => {
  const step = steps[at];
  if (step === undefined || e === null || !step.test(e, scope)) return false;
  if (at === 0) return true;
  if (step.child) return hits(steps, at - 1, e.parentElement, scope);
  for (let up = e.parentElement; up !== null; up = up.parentElement) if (hits(steps, at - 1, up, scope)) return true;
  return false;
};

const known = new Map<string, Test>();
export function compile(selector: string): Test {
  let test = known.get(selector);
  if (test === undefined) {
    const parts = listOf(selector).map(stepsOf);
    test = (e, scope) => parts.some((steps) => hits(steps, steps.length - 1, e, scope));
    known.set(selector, test);
  }
  return test;
}
