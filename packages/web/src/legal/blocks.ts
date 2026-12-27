/**
 * How a legal text is written down and printed. A text is a list of blocks (JSON, one file per section): each block is
 * one element with its words, and names the condition under which it is shown. This module only prints: what the words
 * are is the data's matter, which conditions hold is the page's.
 *
 * The words are our own HTML. `{slot}` stands for a value of the page, which is escaped. An unknown condition or slot
 * throws: a legal page with a gap in it is never served.
 */
import { esc } from "@viafrei/design";

/** Words of which some stand there under a condition only. */
type Part = string | { readonly when: string; readonly html: string };
type Words = string | readonly Part[];

/** One element: its id, its condition, and one of the forms below. */
export type Block = {
  readonly id?: string;
  readonly when?: string;
  readonly h2?: Words;
  readonly h3?: Words;
  readonly p?: Words;
  readonly ul?: readonly Words[];
  readonly section?: readonly Block[];
  /** A section set apart in a box, named by its own heading (`<id>-h`). */
  readonly box?: readonly Block[];
};

export type Conditions = Readonly<Record<string, boolean>>;

/** Whether a named condition holds; none named: always. */
export function holds(conditions: Conditions, when: string | undefined): boolean {
  if (when === undefined) return true;
  const is = Object.hasOwn(conditions, when) ? conditions[when] : undefined;
  if (is === undefined) throw new Error(`legal text: no condition "${when}"`);
  return is;
}

const partHtml = (conditions: Conditions, x: Part): string => (typeof x === "string" ? x : holds(conditions, x.when) ? x.html : "");
const wordsHtml = (conditions: Conditions, w: Words): string => (typeof w === "string" ? w : w.map((x) => partHtml(conditions, x)).join(""));

function blockHtml(conditions: Conditions, b: Block): string {
  if (!holds(conditions, b.when)) return "";
  const id = b.id === undefined ? "" : ` id="${b.id}"`;
  if (b.h2 !== undefined) return `<h2${id}>${wordsHtml(conditions, b.h2)}</h2>`;
  if (b.h3 !== undefined) return `<h3${id}>${wordsHtml(conditions, b.h3)}</h3>`;
  if (b.p !== undefined) return `<p${id}>${wordsHtml(conditions, b.p)}</p>`;
  if (b.ul !== undefined) return `<ul${id}>${b.ul.map((x) => `<li>${wordsHtml(conditions, x)}</li>`).join("")}</ul>`;
  if (b.section !== undefined) return `<section${id}>${blocksHtml(conditions, b.section)}</section>`;
  if (b.box !== undefined && b.id !== undefined) return `<section class="legal__box"${id} aria-labelledby="${b.id}-h">${blocksHtml(conditions, b.box)}</section>`;
  throw new Error(`legal text: a block of no known form: ${JSON.stringify(b).slice(0, 80)}`);
}

/** The blocks whose condition holds, in their order, the slots still open. */
export function blocksHtml(conditions: Conditions, blocks: readonly Block[]): string {
  return blocks.map((b) => blockHtml(conditions, b)).join("");
}

/** Every `{slot}` filled with its value, escaped, in one pass: a value is never read for slots itself. */
export function fillSlots(html: string, slots: Readonly<Record<string, string>>): string {
  return html.replace(/\{(\w+)\}/gu, (_, name: string) => {
    const value = Object.hasOwn(slots, name) ? slots[name] : undefined;
    if (value === undefined) throw new Error(`legal text: no value for {${name}}`);
    return esc(value);
  });
}
