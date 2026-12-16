/**
 * The first screen's stylesheet, inlined in every page's head, so the shell paints without waiting for the site's
 * one external stylesheet (146 KB, render-blocking until 0.12.8); the whole sheet then loads without blocking
 * (`Base.astro`). Nothing here is a hand-kept copy of a rule: the subset is EXTRACTED from the stylesheets themselves
 * (`firstScreenCss`), by the classes the first screen's own sources write (`FIRST_SCREEN_SOURCES`, `styles/first-screen.ts`):
 *
 *   - a rule is kept with those of its selectors whose every class and id is written by a first-screen source and
 *     whose every element is one a first-screen source writes (`<tag`; `html` and `body` always): `vf-consent`, a
 *     `table` or a `dialog` the shell never writes are left to the whole sheet;
 *   - an `@media`/`@supports` block keeps the rules kept inside it, and is dropped when none is;
 *   - `@keyframes` and every other at-rule are kept whole; comments go, runs of white space become one space.
 *
 * The rules keep their order, and the whole sheet loads after them, so the cascade a page ends with is the whole
 * sheet's: the subset decides only what the shell looks like before it arrives.
 */
/**
 * `selector` without its strings (`"…"`, `'…'`), its attribute tests (`[…]`) and, with `parens`, its arguments (`(…)`):
 * each from its opening character to the first closing one, an unclosed one kept as it is. A scan, one pass: the
 * selectors are the whole stylesheet's, so no pattern may backtrack over them.
 */
function bareSelector(selector: string, parens: boolean): string {
  const closer: Readonly<Record<string, string>> = parens ? { '"': '"', "'": "'", "[": "]", "(": ")" } : { '"': '"', "'": "'", "[": "]" };
  let out = "";
  let i = 0;
  while (i < selector.length) {
    const ch = selector[i]!;
    const close = closer[ch];
    const end = close === undefined ? -1 : selector.indexOf(close, i + 1);
    if (end < 0) {
      out += ch;
      i += 1;
    } else i = end + 1;
  }
  return out;
}

/** The class names a selector names (`.a .b:hover > .c--d` → a, b, c--d). */
export function selectorClasses(selector: string): string[] {
  return [...bareSelector(selector, false).matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]!);
}

/**
 * The element names a selector names (`ul.chips > li a:hover` → ul, li, a): each compound's leading type, `*` aside.
 */
export function selectorTypes(selector: string): string[] {
  const bare = bareSelector(selector, true);
  return [...bare.matchAll(/(?:^|[\s>+~])([a-zA-Z][\w-]*)/g)].map((m) => m[1]!.toLowerCase());
}

/** The elements a source writes (`<tag`), and the document's own (`html`, `body`) that every page has. */
export function sourceElements(sources: readonly string[]): Set<string> {
  const out = new Set<string>(["html", "body"]);
  for (const s of sources) for (const m of s.matchAll(/<([a-zA-Z][\w-]*)/g)) out.add(m[1]!.toLowerCase());
  return out;
}

/** The ids a selector names (`#desk-ask .x` → desk-ask). */
export function selectorIds(selector: string): string[] {
  return [...bareSelector(selector, false).matchAll(/#(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]!);
}

/** A source without its comments (`/* … *\/`, `// …` that is no `://`, `<!-- … -->`): their words write no class. */
export function codeOf(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(^|[^:"'`\\])\/\/[^\n]*/g, (_m, before: string | undefined) => before ?? "");
}

/**
 * Every word a source's code writes that could be a class (`codeOf`: its comments aside): a token of letters, digits,
 * `_` and `-`, so a class written in a template or a composed name's fixed part counts too (more rules inline, fewer late restyles of
 * what the first screen shows). A source that writes `C.<key>` of `@viafrei/design`'s class table (`classes`) writes
 * that key's class too.
 */
export function sourceClasses(sources: readonly string[], classes: Readonly<Record<string, string>> = {}): Set<string> {
  const out = new Set<string>();
  for (const s of sources.map(codeOf)) {
    for (const m of s.matchAll(/[_a-zA-Z][\w-]*/g)) out.add(m[0]);
    for (const m of s.matchAll(/\bC\.([A-Za-z_$][\w$]*)/g)) {
      const c = classes[m[1]!];
      if (c !== undefined) for (const w of c.split(/\s+/)) out.add(w);
    }
  }
  return out;
}

/** The class table of `@viafrei/design` (`classes.ts`, its `C`), read off its source: `key: "class"` pairs. */
export function classTable(source: string): Record<string, string> {
  // line by line, each from its first non-space character: no pattern runs over a line's end
  const pairs = source.split("\n").map((line) => /^([A-Za-z_$][\w$]*): *"([^"]*)"/.exec(line.trimStart()));
  return Object.fromEntries(pairs.filter((m) => m !== null).map((m) => [m[1]!, m[2]!]));
}

/** Splits a selector list at its top-level commas (not those inside `:is(…)`, `[…]` or a string). */
export function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    const ch = list[i]!;
    if (quote !== "") {
      if (ch === "\\") i++;
      else if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (ch === "," && depth === 0) {
      out.push(list.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(list.slice(from).trim());
  return out.filter((x) => x !== "");
}

/** The index of the `}` that closes the block opened at `open` (a `{`), skipping strings; -1 when it never closes. */
function blockEnd(css: string, open: number): number {
  let depth = 0;
  let quote = "";
  for (let i = open; i < css.length; i++) {
    const ch = css[i]!;
    if (quote !== "") {
      if (ch === "\\") i++;
      else if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i;
  }
  return -1;
}

/** One piece of a stylesheet's text (`cssTokens`): a string, a comment, a run of white space, or one other character. */
type CssToken = { readonly kind: "string" | "comment" | "space" | "char"; readonly text: string };

const isSpace = (ch: string): boolean => ch === " " || ch === "\n" || ch === "\t" || ch === "\r" || ch === "\f" || ch === "\v";

/** The end (after its closing quote) of the string opening at `from`, its escapes skipped; -1 when it never closes. */
function stringEnd(css: string, from: number): number {
  const quote = css[from];
  for (let i = from + 1; i < css.length; i++) {
    if (css[i] === "\\") i++;
    else if (css[i] === quote) return i + 1;
  }
  return -1;
}

/** The token starting at `i` (`cssTokens`). An unclosed string or comment is its first character alone. */
function cssTokenAt(css: string, i: number, comments: boolean): CssToken {
  const ch = css[i]!;
  if (ch === '"' || ch === "'") {
    const end = stringEnd(css, i);
    if (end > 0) return { kind: "string", text: css.slice(i, end) };
  } else if (comments && css.startsWith("/*", i)) {
    const end = css.indexOf("*/", i + 2);
    if (end > 0) return { kind: "comment", text: css.slice(i, end + 2) };
  } else if (isSpace(ch)) {
    let end = i + 1;
    while (end < css.length && isSpace(css[end]!)) end++;
    return { kind: "space", text: css.slice(i, end) };
  }
  return { kind: "char", text: ch };
}

/** A stylesheet's text as tokens, one pass (`comments`: `/* … *\/` is a token, else its characters are). */
function cssTokens(css: string, comments: boolean): CssToken[] {
  const out: CssToken[] = [];
  for (let i = 0; i < css.length; ) {
    const t = cssTokenAt(css, i, comments);
    out.push(t);
    i += t.text.length;
  }
  return out;
}

/** Comments out, outside strings. */
function uncomment(css: string): string {
  return cssTokens(css, true)
    .filter((t) => t.kind !== "comment")
    .map((t) => t.text)
    .join("");
}

const CONDITIONAL = /^@(?:media|supports|container|layer)\b/i;

/** The statements of `css` (comments out) that the first screen keeps (see the module comment). */
function prune(css: string, known: ReadonlySet<string>, elements: ReadonlySet<string> | undefined): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    const semi = css.indexOf(";", i);
    // a statement with no block (`@import …;`, `@charset …;`) is kept as it is
    if (semi >= 0 && (open < 0 || semi < open)) {
      out += css.slice(i, semi + 1);
      i = semi + 1;
      continue;
    }
    if (open < 0) break;
    const close = blockEnd(css, open);
    if (close < 0) throw new Error(`first-screen-css: a block opened at ${String(open)} never closes`);
    out += keptBlock(css.slice(i, open).trim(), css.slice(open + 1, close), known, elements);
    i = close + 1;
  }
  return out;
}

/** One block as the first screen keeps it: a conditional at-rule with what it keeps inside, any other whole, a rule with its kept selectors; "" for none. */
function keptBlock(prelude: string, body: string, known: ReadonlySet<string>, elements: ReadonlySet<string> | undefined): string {
  if (prelude.startsWith("@")) {
    if (!CONDITIONAL.test(prelude)) return `${prelude}{${body}}`;
    const inner = prune(body, known, elements);
    return inner.trim() === "" ? "" : `${prelude}{${inner}}`;
  }
  const sel = splitSelectors(prelude).filter((s) => firstScreenSelector(s, known, elements));
  return sel.length > 0 ? `${sel.join(",")}{${body}}` : "";
}

/**
 * A selector the first screen can match: every class and id it names is a word a first-screen source writes, and every
 * element it names is one a first-screen source writes (`elements`; undefined: any element).
 */
function firstScreenSelector(s: string, known: ReadonlySet<string>, elements: ReadonlySet<string> | undefined): boolean {
  if (!selectorClasses(s).every((c) => known.has(c)) || !selectorIds(s).every((i) => known.has(i))) return false;
  return elements === undefined || selectorTypes(s).every((t) => elements.has(t));
}

/**
 * Comments gone, white space folded, outside strings: around `{ } ; , >` none and none after a `:` (the space before one is a descendant's, `.a :hover`), a block's last `;` dropped. The subset is
 * inlined in every page, so its bytes count; a string (`content: "a: b"`) is kept as it is.
 */
export function foldCss(css: string): string {
  // comments out, each run of white space one space
  const spaced = cssTokens(css, true).map(foldedText).join("");
  // no space around `{ } ; , >`, none after a `:`
  const tokens = cssTokens(spaced, false);
  let out = "";
  for (const [k, t] of tokens.entries()) {
    if (t.kind !== "space") out += t.text;
    else if (!TIGHT.has(tokens[k + 1]?.text ?? "") && !TIGHT_AFTER.has(tokens[k - 1]?.kind === "char" ? tokens[k - 1]!.text : "")) out += t.text;
  }
  return out.replaceAll(";}", "}").trim();
}

/** A token as the folded subset writes it: a comment as nothing, a run of white space as one space. */
function foldedText(t: CssToken): string {
  if (t.kind === "comment") return "";
  return t.kind === "space" ? " " : t.text;
}

/** The characters no space stands around in the folded subset (`foldCss`); after these, and after a `:`, none follows. */
const TIGHT: ReadonlySet<string> = new Set(["{", "}", ";", ",", ">"]);
const TIGHT_AFTER: ReadonlySet<string> = new Set([...TIGHT, ":"]);

/** The rules of `css` the first screen's classes (`known`) need, folded (see the module comment). */
export function firstScreenCss(css: string, known: ReadonlySet<string>, elements?: ReadonlySet<string>): string {
  return foldCss(prune(uncomment(css), known, elements));
}
