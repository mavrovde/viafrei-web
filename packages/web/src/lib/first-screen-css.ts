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
/** The class names a selector names (`.a .b:hover > .c--d` → a, b, c--d). */
export function selectorClasses(selector: string): string[] {
  return [...selector.replace(/"[^"]*"|'[^']*'|\[[^\]]*\]/g, "").matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]!);
}

/**
 * The element names a selector names (`ul.chips > li a:hover` → ul, li, a): each compound's leading type, `*` aside.
 */
export function selectorTypes(selector: string): string[] {
  const bare = selector.replace(/"[^"]*"|'[^']*'|\[[^\]]*\]|\([^)]*\)/g, "");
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
  return [...selector.replace(/"[^"]*"|'[^']*'|\[[^\]]*\]/g, "").matchAll(/#(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]!);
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
  return Object.fromEntries([...source.matchAll(/^\s*([A-Za-z_$][\w$]*):\s*"([^"]*)"/gm)].map((m) => [m[1]!, m[2]!]));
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

/** Comments out, outside strings. */
function uncomment(css: string): string {
  return css.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\/\*[\s\S]*?\*\//g, (_m, str: string | undefined) => str ?? "");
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
    const prelude = css.slice(i, open).trim();
    const body = css.slice(open + 1, close);
    i = close + 1;
    if (prelude.startsWith("@")) {
      if (!CONDITIONAL.test(prelude)) out += `${prelude}{${body}}`;
      else {
        const inner = prune(body, known, elements);
        if (inner.trim() !== "") out += `${prelude}{${inner}}`;
      }
      continue;
    }
    const sel = splitSelectors(prelude).filter((s) => firstScreenSelector(s, known, elements));
    if (sel.length > 0) out += `${sel.join(",")}{${body}}`;
  }
  return out;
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
  return css
    .replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\/\*[\s\S]*?\*\/|\s+/g, (m, str: string | undefined) => str ?? (m.startsWith("/*") ? "" : " "))
    .replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\s*([{};,>])\s*|(:)\s+/g, (m, str: string | undefined, p: string | undefined, colon: string | undefined) => str ?? p ?? colon ?? m)
    .replace(/;}/g, "}")
    .trim();
}

/** The rules of `css` the first screen's classes (`known`) need, folded (see the module comment). */
export function firstScreenCss(css: string, known: ReadonlySet<string>, elements?: ReadonlySet<string>): string {
  return foldCss(prune(uncomment(css), known, elements));
}
