/**
 * #1176/#1177 (owner 2026-11-05, decision 1): a card's or a tile's fragment folded whole in one native `<details>`, opened
 * in print, its state stored nowhere, its `<summary>` the "… anzeigen" label. The credits of the data stand in the card's
 * one line of sources, which the page writes at the card's end (`packages/web/src/lib/card-sources.ts`).
 */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "path", "circle", "rect", "line", "polyline", "polygon", "use"]);

/** True when `html` opens and closes the same elements (a fold may start and end inside one parent, never across). */
function balanced(html: string): boolean {
  const stack: string[] = [];
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/gu)) {
    const [, close, tag = "", self] = m;
    const t = tag.toLowerCase();
    if (self === "/" || VOID.has(t)) continue;
    if (close === "/") {
      if (stack.pop() !== t) return false;
    } else stack.push(t);
  }
  return stack.length === 0;
}

/** A fragment folded whole under its label. */
export function foldWhole(html: string, labelHtml: string, cls: string): string {
  return `<details class="fold ${cls}"><summary class="fold__summary"><span class="fold__label">${labelHtml}</span></summary>${html}</details>`;
}

/**
 * #1177: a home tile folded inside its own `<section>`: the whole body goes into one fold, and the tile keeps its own box.
 * Null when the fragment is not one balanced section (the caller folds it whole with `foldWhole`).
 */
export function foldTile(html: string, labelHtml: string, cls: string): string | null {
  const m = /^(<section\b[^>]*>)([\s\S]*)<\/section>\s*$/u.exec(html);
  if (m === null) return null;
  const [, open = "", body = ""] = m;
  if (!balanced(body)) return null;
  return `${open}${foldWhole(body, labelHtml, cls)}</section>`;
}
