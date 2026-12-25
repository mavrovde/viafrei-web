/** Markup made of texts and values. */
import { esc } from "@viafrei/design";
import { fill } from "./text.js";

/** A proper name, which no translation of the page may change. */
export const nameHtml = (name: string): string => `<span translate="no">${esc(name)}</span>`;

/** A text with `{name}` holes, escaped, `slots` put in as the markup they are and `vars` as escaped values. */
export function fillHtml(text: string, slots: Readonly<Record<string, string>>, vars: Readonly<Record<string, string | number>> = {}): string {
  const names = Object.keys(slots);
  const mark = (i: number): string => `\u0000${String(i)}\u0000`;
  let out: string = esc(fill(text, { ...vars, ...Object.fromEntries(names.map((name, i) => [name, mark(i)])) }));
  names.forEach((name, i) => {
    out = out.replace(mark(i), () => slots[name] ?? "");
  });
  return out;
}

const ENTITIES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** The text escaped for any place in markup, an attribute in single quotes too (`esc` leaves the apostrophe). */
export const escQuoted = (v: string | number): string => String(v).replace(/[&<>"']/gu, (c) => ENTITIES[c] ?? c);
