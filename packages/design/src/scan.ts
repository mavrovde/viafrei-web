/**
 * The fragment scans that used to be regular expressions, as single passes (CodeQL js/polynomial-redos, viafrei-web
 * PR #15). Each regex here could restart at every position of an input with no closing delimiter and rescan to its
 * end — quadratic in the input — and a fragment carries provider text. Each function below is the SAME match as the
 * expression it names (the same spans, the same output on every input, `scan.test.ts` compares them over planted and
 * random inputs), found with `indexOf` from strictly advancing positions, so it is linear by construction.
 */

/**
 * `s.replace(/O[^C]*C/g, "")` for the single characters `open` and `close` (`<`/`>`: a tag; `[`/`]`: a selector's
 * attribute part): each `open` up to the first `close` after it is dropped, and an `open` with no `close` after it is
 * kept with everything after it.
 */
export function dropDelimited(s: string, open: string, close: string): string {
  let out = "";
  let i = 0;
  for (;;) {
    const a = s.indexOf(open, i);
    const b = a < 0 ? -1 : s.indexOf(close, a + 1);
    if (b < 0) return out + s.slice(i);
    out += s.slice(i, a);
    i = b + 1;
  }
}
