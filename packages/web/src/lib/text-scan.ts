/**
 * Plain string scans for the few places that once used a regular expression able to backtrack super-linearly
 * (a quantified run tried again from every start position). Each helper reads a character once, so a long
 * adversarial text costs linear time; each matches exactly what the expression it replaces matched.
 */

/** The order `Array.prototype.sort()` uses without a compare function: UTF-16 code units, not the locale's. */
export const codeUnitOrder = (a: string, b: string): number => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

const SPACE = /^\s$/u;
/** One UTF-16 code unit that `\s` matches (white space or a line terminator, the set `String.prototype.trim` drops). */
export const isSpace = (ch: string | undefined): boolean => ch !== undefined && SPACE.test(ch);

/** A line terminator: the characters `.` does not match without the `s` flag. */
export const isLineTerminator = (ch: string | undefined): boolean => ch === "\n" || ch === "\r" || ch === "\u2028" || ch === "\u2029";

/** Whether the text holds a line terminator. */
export const hasLineTerminator = (text: string): boolean => /[\n\r\u2028\u2029]/u.test(text);

/** An ASCII digit, what `\d` matches. */
export const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= "0" && ch <= "9";

/** A hyphen, en dash or em dash. */
export const isDash = (ch: string | undefined): boolean => ch === "-" || ch === "–" || ch === "—";

/** Where the run of characters `inRun` accepts that ends just before `end` starts, never before `floor`. */
export function runStart(text: string, end: number, inRun: (ch: string | undefined) => boolean, floor = 0): number {
  let i = end;
  while (i > floor && inRun(text[i - 1])) i--;
  return i;
}

/** Where the run of characters `inRun` accepts that starts at `start` ends. */
export function runEnd(text: string, start: number, inRun: (ch: string | undefined) => boolean): number {
  let i = start;
  while (i < text.length && inRun(text[i])) i++;
  return i;
}

/** The text without its trailing characters that `inRun` accepts (what `/[…]+$/` replaced by "" did). */
export const trimEndWhere = (text: string, inRun: (ch: string | undefined) => boolean): string => text.slice(0, runStart(text, text.length, inRun));
