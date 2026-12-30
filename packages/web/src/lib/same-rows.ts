/**
 * Entries of a list that say the same to a reader stand as one line (viafrei-web#358): what tells them apart is only
 * where they are, so the line gives their number, and their map links open under it. A line without a place gives the
 * number alone. Entries that differ in a word, a distance or another link stay lines of their own.
 */

/** A row's map links as `blocks/map-app.ts` writes them: OpenStreetMap's, the slot of the visitor's map app after it. */
const MAP = /(?: · )?<a href="https:\/\/www\.openstreetmap\.org\/[^"]*"[^>]*>[^<]*<\/a>(?:<!--vf-map:[^<>]*-->)?/gu;
/** The anchor a map's mark leads to. */
const ANCHOR = /^<li\b[^>]*? (id="[^"]*")/u;

const anchorOf = (row: string): string | null => ANCHOR.exec(row)?.[1] ?? null;
const bare = (row: string): string => {
  const id = anchorOf(row);
  return (id === null ? row : row.replace(` ${id}`, () => "")).replace(MAP, "");
};
const placeOf = (row: string): string => {
  const id = anchorOf(row);
  return `<li${id === null ? "" : ` ${id}`}>${(row.match(MAP) ?? []).join("").replace(/^ · /u, "")}</li>`;
};

/** The one line of `rows`, which say the same: `line` without its place. */
function oneLine(line: string, rows: readonly string[], all: (n: number) => string): string {
  const n = rows.length;
  const more = rows.some((r) => r.search(MAP) >= 0) ? `<details class="pcard__more samerows"><summary class="pcard__moresum">${all(n)}</summary><ol>${rows.map(placeOf).join("")}</ol></details>` : ` · ${String(n)}×`;
  return line.replace(/<\/li>\s*$/u, () => `${more}</li>`);
}

/** How many entries a list's HTML holds, those that stand as one line each counted. */
export function entriesIn(html: string): number {
  const lines = (html.match(/<li\b/gu) ?? []).length - (html.match(/<details class="pcard__more samerows">/gu) ?? []).length;
  return [...html.matchAll(/ · (\d+)×<\/li>/gu)].reduce((n, m) => n + Number(m[1]) - 1, lines);
}

/** `rows` (`<li>…</li>`, in their order), those that say the same as one line at the first one's place; `all`: the words of the fold, as HTML. */
export function sameRows(rows: readonly string[], all: (n: number) => string): readonly string[] {
  const groups = new Map<string, string[]>();
  rows.forEach((row, i) => {
    const key = row.startsWith("<li") ? bare(row) : `row ${String(i)}`;
    const same = groups.get(key);
    if (same === undefined) groups.set(key, [row]);
    else same.push(row);
  });
  return groups.size === rows.length ? rows : [...groups].map(([line, same]) => (same.length === 1 ? same[0]! : oneLine(line, same, all)));
}
