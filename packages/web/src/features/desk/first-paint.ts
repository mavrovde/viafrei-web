/**
 * LCP 1 (owner 2026-12-20): the rules that show a page's folds and caps closed from its first paint, before the script
 * has run, so that its run moves nothing.
 *
 * They hold only until the script's first run is over (`data-desk-on` on the grid, set on every way out of it), and only
 * where a script runs: without one every section stands whole. After that run the script's own marks hold each section,
 * so one that arrives later with no run after it stands open, never closed with no button. They say what the script's
 * rules say (`[data-desk="folded"]`, `[data-desk="native"]`, `.desk__cut`), and keep the line of the button it adds (one
 * `--target` line): a folded section's after its head, a capped list's under it. `site.css` carries this text verbatim
 * between its "desk first paint" marks; `test/desk-1180.test.ts` holds the two equal.
 */
import { DESK_FROM_PX, DESK_PAGES, type DeskConfig } from "./pages.js";

/** What a folded section keeps in view (the stylesheet's `[data-desk="folded"] > :not(…)`), before and after the script. */
export const DESK_FOLD_KEEPS = ".pcard__head, .motorway__h3, h2, h3, .sources__line, .pcard__foot, .desk__more, .sid-gate";

/** The selectors of a list (`a, b:not(c, d)` → a, b:not(c, d)): split at its top-level commas only. */
export function selectorList(list: string): readonly string[] {
  const out = [""];
  let depth = 0;
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) out.push("");
    else out.push(`${out.pop() ?? ""}${ch}`);
  }
  return out.map((x) => x.trim()).filter((x) => x !== "");
}

/** The place's cards, which every page writes in its late part. */
const CARDS = ".place__cards > ";

const oneOf = (all: readonly string[]): string => (all.length === 1 ? (all[0] ?? "") : `:is(${all.join(", ")})`);

/**
 * A list's selectors in two groups, the place's cards and the page's own. The first screen's rules
 * (`styles/first-screen.ts`) keep a selector only when its page type writes every class and id in it, so a station's own
 * folds, which paint before its whole sheet, are closed there too, the place's cards' ids notwithstanding.
 */
export function selectorGroups(list: string): readonly string[] {
  const all = selectorList(list);
  const cards = all.filter((x) => x.startsWith(CARDS)).map((x) => x.slice(CARDS.length));
  const own = all.filter((x) => !x.startsWith(CARDS));
  return [...(cards.length > 0 ? [`${CARDS}${oneOf(cards)}`] : []), ...(own.length > 0 ? [oneOf(own)] : [])];
}

/** One rule for the selectors; none without a selector. */
const rule = (selectors: readonly string[], declarations: string): readonly string[] => (selectors.length === 0 ? [] : [`  ${selectors.join(",\n  ")} { ${declarations} }`]);
/** The line kept for the button the script adds. */
const BUTTON_LINE = 'content: ""; display: block; min-height: var(--target);';

/** A place's card is folded by its own fold alone (its selector asks for it), another section by its fold or by the script. */
function foldRules(sections: readonly string[]): readonly string[] {
  const byOwnFold = (x: string): boolean => x.endsWith(":has(> .pcard__fold)");
  const folded = sections.filter((x) => !byOwnFold(x)).map((x) => `${x}:not(:has(> details.fold))`);
  const native = sections.map((x) => (byOwnFold(x) ? x : `${x}:has(> details.fold)`));
  const each = (all: readonly string[], part: string): readonly string[] => all.map((x) => `${x}${part}`);
  return [
    rule(each(folded, ` > :not(${DESK_FOLD_KEEPS})`), "display: none;"),
    rule(each(folded, "::after"), BUTTON_LINE),
    rule(each(folded, " > .stpage__h3"), "display: none;"),
    rule(each(folded, " > .stpage__sources:has(> .stpage__keep)"), "display: grid;"),
    rule(each(folded, " > .stpage__sources > :not(.stpage__keep)"), "display: none;"),
    rule(each(folded, ".pcard"), "gap: var(--s-2);"),
    rule(each(native, " > .fold > .fold__summary"), "display: list-item;"),
    rule(each(native, " > .fold:not([open])::details-content"), "content-visibility: hidden;"),
    rule(each(native, ".pcard:has(> .fold:not([open]))"), "gap: var(--s-1);"),
  ].flat();
}

/** A list cut to its first `keep` rows. */
const capRules = (lists: readonly string[], keep: number): readonly string[] => {
  const next = String(keep + 1);
  return [...rule(lists.map((x) => `${x} > :nth-child(n+${next})`), "display: none;"), ...rule(lists.map((x) => `${x}:has(> :nth-child(${next}))::after`), BUTTON_LINE)];
};

export function deskFirstPaintCss(pages: readonly (readonly [string, DeskConfig])[] = DESK_PAGES): string {
  const rules = pages.flatMap(([scope, c]) => {
    const within = (list: string): readonly string[] => selectorGroups(list).map((x) => `.desk--${scope}:not([data-desk-on]) ${x}`);
    return [...foldRules(within(c.fold)), ...c.cap.flatMap(([list, keep]) => capRules(within(list), keep))];
  });
  return `@media (min-width: ${String(DESK_FROM_PX)}px) and (scripting: enabled) {\n${rules.join("\n")}\n}\n`;
}
