/**
 * `s.replace("{x}", value)` with a string replacement expands `$&`, `` $` ``, `$'` and `$n` in `value`: a name from
 * the data that holds `$&` comes out garbled. A replacement that is not a constant is therefore always a replacer
 * function (`() => value`), which is written as given. This sweep holds the rule over every package's sources
 * (each package's `src`, its `.ts`, `.astro` and `.mjs` files, the inline scripts' text included): a `.replace(` or `.replaceAll(`
 * whose first argument is a string literal (quotes or a template literal) passes only when its second argument is a
 * string, a number, a template literal without `${`, or an arrow or `function` expression. A regex first argument is
 * not this rule's (its replacement is a constant or a function everywhere it is used). Each offender is named by
 * file:line. The scanner is proven on fixture strings first, so a scanner that sees nothing cannot pass.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");
const WS = /\s/u;

/** The index just past the quoted string opened at `i`. */
function skipQuoted(s: string, i: number): number {
  const q = s[i];
  let j = i + 1;
  while (j < s.length && s[j] !== q) j += s[j] === "\\" ? 2 : 1;
  return j + 1;
}

/** The index just past the template literal opened at `i`, and whether it holds a `${…}` hole. */
function skipTemplate(s: string, i: number): { readonly end: number; readonly holes: boolean } {
  let j = i + 1;
  let holes = false;
  while (j < s.length && s[j] !== "`") {
    if (s[j] === "\\") {
      j += 2;
    } else if (s[j] === "$" && s[j + 1] === "{") {
      holes = true;
      let depth = 1;
      j += 2;
      while (j < s.length && depth > 0) {
        const c = s[j];
        if (c === "`") {
          j = skipTemplate(s, j).end;
        } else if (c === '"' || c === "'") {
          j = skipQuoted(s, j);
        } else {
          if (c === "{") depth++;
          else if (c === "}") depth--;
          j++;
        }
      }
    } else {
      j++;
    }
  }
  return { end: j + 1, holes };
}

const skipWs = (s: string, i: number): number => {
  let j = i;
  while (j < s.length && WS.test(s[j] ?? "")) j++;
  return j;
};

/** True when the replacement starting at `i` is a constant or a replacer function. */
function safeReplacement(s: string, i: number): boolean {
  const c = s[i];
  if (c === '"' || c === "'") return true;
  if (c === "`") return !skipTemplate(s, i).holes;
  const rest = s.slice(i, i + 400);
  return (
    /^-?\d/u.test(rest) ||
    /^(?:async\s+)?function\b/u.test(rest) ||
    /^(?:async\s+)?[\w$]+\s*=>/u.test(rest) ||
    /^(?:async\s*)?\([^()]*\)\s*(?::\s*[\w$<>[\]| ]+)?\s*=>/u.test(rest)
  );
}

/** The 1-based lines of `src` holding a string-pattern replace whose replacement is neither a constant nor a function. */
function replaceOffenders(src: string): readonly number[] {
  const out: number[] = [];
  const re = /\.replace(?:All)?\(/gu;
  for (let m = re.exec(src); m !== null; m = re.exec(src)) {
    let i = skipWs(src, m.index + m[0].length);
    const c = src[i];
    if (c === '"' || c === "'") i = skipQuoted(src, i);
    else if (c === "`") i = skipTemplate(src, i).end;
    else continue;
    i = skipWs(src, i);
    if (src[i] !== ",") continue;
    if (!safeReplacement(src, skipWs(src, i + 1))) out.push(src.slice(0, m.index).split("\n").length);
  }
  return out;
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(?:ts|astro|mjs)$/u.test(n) ? [p] : [];
  });

const sourceFiles = (): string[] =>
  readdirSync(join(ROOT, "packages")).flatMap((pkg) => {
    const src = join(ROOT, "packages", pkg, "src");
    try {
      return statSync(src).isDirectory() ? walk(src) : [];
    } catch {
      return [];
    }
  });

describe("every string-pattern replace takes a constant or a function, never a value that could hold $&", () => {
  it("the scanner flags a value replacement and passes constants and functions (fixtures)", () => {
    const bad = [
      'x.replace("{n}", name)',
      "x.replaceAll('{n}', a.b)",
      'x.replace(`\\u0000${String(i)}\\u0000`, slots[k] ?? "")',
      'x.replace("{t}", `<time>${t}</time>`)',
      'x.replace("{n}", String(n))',
      'x.replace(\n  "{n}",\n  name,\n)',
      'C.more.replace("{n}", n) + C.named.replace("{x}", function () { return n; })',
    ];
    for (const s of bad) expect(replaceOffenders(s), s).toEqual([1]);
    expect(replaceOffenders('a\nb\nx.replace("{n}", n)')).toEqual([3]);
    const good = [
      'x.replace("{n}", "")',
      "x.replace('.', '-')",
      'x.replace("{n}", 0)',
      "x.replace(\"{n}\", `plain`)",
      'x.replace("{n}", () => name)',
      'x.replace("{n}", (m) => m + name)',
      'x.replace("{n}", (m: string): string => m)',
      'x.replace("{n}", async () => name)',
      'x.replace("{n}", m => m + name)',
      'x.replace("{n}", function () { return name; })',
      "x.replace(`\\u0000${String(i)}\\u0000`, () => slots[k] ?? \"\")",
      'x.replace(/&/gu, "&amp;")',
      "x.replace(/<main[^>]*>/, m => m + line)",
      "x.replace(re, name)",
    ];
    for (const s of good) expect(replaceOffenders(s), s).toEqual([]);
  });

  it("no source under packages/*/src carries one (file:line)", () => {
    const files = sourceFiles();
    expect(files.length).toBeGreaterThan(100);
    const found = files.flatMap((f) => replaceOffenders(readFileSync(f, "utf8")).map((line) => `${relative(ROOT, f)}:${String(line)}`));
    expect(found).toEqual([]);
  });
});
