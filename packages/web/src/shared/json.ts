/**
 * Reading the values of a JSON answer, whose types nobody vouches for. Each name is one meaning: a reader that needs a
 * published text as it is written takes `nonBlank`, one that compares or prints it takes `str`.
 */

/** An object, not a list and not null. */
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** The object, or null. */
export const objOf = (v: unknown): Record<string, unknown> | null => (isObj(v) ? v : null);
/** The list, empty for anything else. */
export const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
/** The objects of a list. */
export const objs = (v: unknown): readonly Record<string, unknown>[] => arr(v).filter(isObj);
/** The strings of a list that are not empty. */
export const strs = (v: unknown): readonly string[] => arr(v).filter((x): x is string => typeof x === "string" && x !== "");
/** A finite number, or null. */
export const num = (v: unknown): number | null => (isNum(v) ? v : null);
/** Whether it is a finite number. */
export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** A whole number, or null. */
export const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
/** Whether it is a count: a whole number from 0. */
export const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
/** A count, or null. */
export const count = (v: unknown): number | null => (isCount(v) ? v : null);
/** A text without the spaces around it; null when nothing is left. */
export const str = (v: unknown): string | null => nonBlank(v)?.trim() ?? null;
/** A text as written, its spaces kept; null when it holds nothing but spaces. */
export const nonBlank = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
/** A text as written that is not empty; one of spaces alone counts. */
export const nonEmpty = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
/** Any text as written, the empty one too; null for what is no text. */
export const anyText = (v: unknown): string | null => (typeof v === "string" ? v : null);
/** A text on one line, every run of spaces and line ends one space; null when nothing is left. */
export const oneLine = (v: unknown): string | null => str(v)?.replace(/\s+/gu, " ") ?? null;
/** The same; "" when nothing is left, and for what is no text. */
export const textOnLine = (v: unknown): string => oneLine(v) ?? "";
/** Whether it is a text that names an instant. */
export const isInstant = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));
/** A list of strings. */
export const isStrings = (v: unknown): v is readonly string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
