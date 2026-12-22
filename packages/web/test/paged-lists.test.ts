/**
 * Owner 2026-12-22, "next pages must be fold": a list shows one page (`WEB_FOLD_CARD_ROWS`, a motorway's card
 * `WEB_MOTORWAY_CARD_PAGE_SIZE`), every row after it behind one line that opens with no script. The helper is judged on its
 * own, then every rendering the block suites recorded: a list longer than its page with no next-page line fails here,
 * unless `WHOLE_LISTS` names it with a reason. The rendered pages are `e2e/cards-first-page.e2e.ts`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FOLD_UNRULED_CREDITS } from "@viafrei/design";
import { all, first, text, type El } from "@viafrei/design/testing";
import { LONGEST, WHOLE_LISTS } from "../e2e/page-list.js";
import { pagedBody, pagedRows, PAGE_ROWS } from "../src/lib/card-rows.js";

const li = (n: number, inner = ""): string[] => Array.from({ length: n }, (_, i) => `<li>${String(i + 1)}${inner}</li>`);
const classes = (e: El): string[] => (e.attrs["class"] ?? "").split(/\s+/u);
const kids = (e: El): El[] => e.children.filter((c): c is El => "tag" in c);

/** The lists of a page that show more than one page of rows with no next-page line; a list inside a closed fold is not in view, but a phone's own fold (`.fold`) stands open from 601 px. */
function longLists(html: string): string[] {
  const out: string[] = [];
  for (const l of [...all(html, "ul"), ...all(html, "ol"), ...all(html, "tbody")]) {
    const chain: El[] = [];
    for (let e: El | null = l; e !== null; e = e.parent) chain.push(e);
    if (chain.some((e) => e.tag === "details" && !("open" in e.attrs) && !classes(e).includes("fold")) || chain.some((e) => e.tag === "nav")) continue;
    // a table's second body is shown by its line alone (`.pcard__more--rows`)
    if (l.tag === "tbody" && classes(l).includes("pcard__rest")) continue;
    const page = chain.some((e) => classes(e).includes("mwk")) ? LONGEST.motorwayCard : LONGEST.list;
    if (kids(l).length <= page || chain.some((e) => classes(e).some((c) => Object.hasOwn(WHOLE_LISTS, c)) || Object.hasOwn(WHOLE_LISTS, e.attrs["id"] ?? ""))) continue;
    const next = chain.slice(0, 4).some((e) => {
      const beside = e.parent === null ? [] : kids(e.parent);
      const after = beside[beside.indexOf(e) + 1];
      return after !== undefined && after.tag === "details" && classes(after).includes("pcard__more");
    });
    if (!next) out.push(`${chain.find((e) => e.attrs["id"] !== undefined)?.attrs["id"] ?? "?"} ${l.tag}.${classes(l).join(".")}: ${String(kids(l).length)}`);
  }
  return out;
}

describe("a list's next pages (`pagedRows`, `pagedBody`)", () => {
  it("one page stands whole, a longer list shows its first page and counts the whole list in its line", () => {
    expect(pagedRows("de", li(PAGE_ROWS), '<ul class="x">')).toBe(`<ul class="x">${li(PAGE_ROWS).join("")}</ul>`);
    const html = pagedRows("de", li(PAGE_ROWS + 3), '<ul class="x">');
    const lists = all(html, "ul.x");
    expect(lists.map((l) => kids(l).length)).toEqual([PAGE_ROWS, 3]);
    const fold = first(html, "details.pcard__more")!;
    expect("open" in fold.attrs).toBe(false);
    expect(text(first(html, "summary")!)).toBe(`alle ${String(PAGE_ROWS + 3)} anzeigen`);
    expect(all(html, "li").map((x) => text(x))).toEqual(li(PAGE_ROWS + 3).map((x) => x.replace(/<[^>]+>/gu, "")));
  });
  it("an ordered list counts on, and rows that fold with their credit line are named in the line (FS3)", () => {
    expect(first(pagedRows("de", li(PAGE_ROWS + 1), '<ol class="x">'), "details ol")!.attrs["start"]).toBe(String(PAGE_ROWS + 1));
    const credit = '<p class="credit" lang="de"><a href="https://example.org/">Daten: Beispielamt</a></p>';
    expect(first(pagedRows("de", li(PAGE_ROWS + 1, credit), "<ul>"), "summary .fold__sources")).not.toBeNull();
  });
  it("a credit line of an unruled licence never folds, not even with its row: it stands right after the fold (FS8)", () => {
    const line = '<p class="credit" lang="de">Daten: Planted Unruled</p>';
    const rows = li(PAGE_ROWS + 1, line);
    expect(pagedRows("de", rows, "<ul>").endsWith("</details>"), "a ruled line folds with its row").toBe(true);
    const list = FOLD_UNRULED_CREDITS as RegExp[];
    list.push(/Planted Unruled/u);
    try {
      const html = pagedRows("de", rows, "<ul>");
      expect(html.endsWith(`</details>${line}`)).toBe(true);
      expect(all(first(html, "details")!, "p.credit")).toHaveLength(0);
    } finally {
      list.pop();
    }
  });
  it("in print the later rows and the folded pages are laid out", () => {
    const css = readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8");
    expect(css).toMatch(/@media not print \{ :has\(\+ \.pcard__more--rows/u);
    expect(css).toContain(".pcard__more:not(.pager)::details-content { content-visibility: visible; display: block; height: auto; }");
  });
  it("a table's later rows stand in a second body, shown by the line after the table without a script", () => {
    const t = pagedBody("en", li(PAGE_ROWS + 4), "rest");
    expect(all(`<table>${t.body}</table>`, "tbody").map((b) => kids(b).length)).toEqual([PAGE_ROWS, 4]);
    expect(first(t.fold, "summary")!.attrs["aria-controls"]).toBe("rest");
    expect(readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8")).toContain(":has(+ .pcard__more--rows:not([open])):not(:has(.pcard__rest:target, .pcard__rest :target)) .pcard__rest { display: none; }");
    expect(pagedBody("en", li(PAGE_ROWS), "rest").fold).toBe("");
  });
});

describe("no block shows a list longer than its page without a next-page line", () => {
  it("the check finds one", () => {
    expect(longLists(`<div id="a"><ul class="x">${li(PAGE_ROWS + 1).join("")}</ul></div>`)).toEqual([`a ul.x: ${String(PAGE_ROWS + 1)}`]);
    expect(longLists(`<div id="a"><ul class="x">${li(PAGE_ROWS).join("")}</ul></div>`)).toEqual([]);
    expect(longLists(pagedRows("de", li(PAGE_ROWS + 9), "<ul>"))).toEqual([]);
  });
  for (const f of ["charging-page-13", "home-blocks-13", "home-tiles-13", "motorway-page-13", "news-traffic-13", "place-cards-13", "state-page-13", "station-page-13"])
    it(`${f}: every recorded rendering`, () => {
      const lines = readFileSync(fileURLToPath(new URL(`./__golden__/${f}.tsv`, import.meta.url)), "utf8").split("\n").filter((l) => l.includes("<"));
      expect(lines.length).toBeGreaterThan(0);
      expect([...new Set(lines.flatMap((l) => longLists(l.slice(l.indexOf("<")))))]).toEqual([]);
    });
});
