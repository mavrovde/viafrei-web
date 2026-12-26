/** Texts with holes: the words come from the language files, the values from an answer. */

/** A string with its `{name}` holes filled; values go in raw and the caller escapes the result. A hole left unfilled throws. */
export function fill(text: string, vars: Readonly<Record<string, string | number>> = {}): string {
  return text.replace(/\{(\w+)\}/g, (_whole, name: string) => {
    const v = vars[name];
    if (v === undefined) throw new Error(`no value for {${name}} in "${text}"`);
    return String(v);
  });
}

/** A text on one line: every run of white space one space, none around it. */
export const oneSpaced = (t: string): string => t.replace(/\s+/gu, " ").trim();

/** A sentence closed once: a value put before its full stop may end in one itself ("18 ноября 2026 г."). */
export const closedOnce = (sentence: string): string => sentence.replace(/(?<!\.)\.\.$/u, ".");
