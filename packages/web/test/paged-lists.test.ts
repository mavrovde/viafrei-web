/**
 * Owner 2026-12-22, "next pages must be fold": a list shows one page (`WEB_FOLD_CARD_ROWS`, a motorway's card
 * `WEB_MOTORWAY_CARD_PAGE_SIZE`), every row after it behind one line that opens with no script. The helper is judged on its
 * own, then every rendering the block suites recorded: a list longer than its page with no next-page line fails here,
 * unless `WHOLE_LISTS` names it with a reason. The rendered pages are `e2e/cards-first-page.e2e.ts`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FOLD_UNRULED_CREDITS } from "@viafrei/design";
import { all, first, text, type El } from "@viafrei/design/testing";
import { LONGEST, WHOLE_LISTS } from "../e2e/page-list.js";
import { snapshotOf, withAddedFields } from "./api-mock.js";
import type { BlockRead } from "../src/blocks/common.js";
import { markedRows, pagedBody, pagedRows, PAGE_ROWS, phonePage, restClass, rowsFold } from "../src/lib/card-rows.js";

const li = (n: number, inner = ""): string[] => Array.from({ length: n }, (_, i) => `<li>${String(i + 1)}${inner}</li>`);
const classes = (e: El): string[] => (e.attrs["class"] ?? "").split(/\s+/u);
const kids = (e: El): El[] => e.children.filter((c): c is El => "tag" in c);

/** With `phone`: the folding lists that show a phone more than that many rows. Without: the lists of a page that show more than one page of rows with no next-page line; a list inside a closed fold is not in view, but a phone's own fold (`.fold`) stands open from 601 px. */
function longLists(html: string, phone?: number): string[] {
  const out: string[] = [];
  for (const l of [...all(html, "ul"), ...all(html, "ol"), ...all(html, "tbody")]) {
    const chain: El[] = [];
    for (let e: El | null = l; e !== null; e = e.parent) chain.push(e);
    if (chain.some((e) => e.tag === "details" && !("open" in e.attrs) && !classes(e).includes("fold")) || chain.some((e) => e.tag === "nav")) continue;
    // a table's second body is shown by its line alone (`.pcard__more--rows`)
    if (l.tag === "tbody" && classes(l).includes("pcard__rest")) continue;
    const page = phone ?? (chain.some((e) => classes(e).includes("mwk")) ? LONGEST.motorwayCard : LONGEST.list);
    // `phone`: the rows a phone shows before a press; the marked ones wait
    const rows = phone === undefined ? kids(l) : kids(l).filter((r) => !classes(r).includes("pcard__ph") && !classes(r).includes("pcard__rest"));
    // a departure board has a first page of its own, which is no list's
    if (phone !== undefined && chain.some((e) => classes(e).includes("pcard__board"))) continue;
    if (rows.length <= page || chain.some((e) => classes(e).some((c) => Object.hasOwn(WHOLE_LISTS, c)) || Object.hasOwn(WHOLE_LISTS, e.attrs["id"] ?? ""))) continue;
    const next = chain.slice(0, 4).some((e) => {
      const beside = e.parent === null ? [] : kids(e.parent);
      const after = beside[beside.indexOf(e) + 1];
      return after !== undefined && after.tag === "details" && classes(after).includes("pcard__more");
    });
    if (next === (phone !== undefined)) out.push(`${chain.find((e) => e.attrs["id"] !== undefined)?.attrs["id"] ?? "?"} ${l.tag}.${classes(l).join(".")}: ${String(rows.length)}`);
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
    expect(readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8")).toContain(":has(+ .pcard__more--rows:not([open])):not(.is-shown, :has(.pcard__rest:target, .pcard__rest :target), .pcard:has(:is(.amchips, .nbchips) :checked) *) .pcard__rest { display: none; }");
    expect(pagedBody("en", li(PAGE_ROWS), "rest").fold).toBe("");
  });
});

describe("a phone's own first page (`WEB_FOLD_CARD_ROWS_PHONE`)", () => {
  const phoneRows = (html: string): string[] => all(html, "li.pcard__ph").map((x) => text(x));
  it("not set (0): the desktop's, and not a byte more", () => {
    expect(phonePage("de", li(4), false, 0)).toEqual({ rows: li(4).join(""), hidden: "", fold: "", lifted: "" });
    expect(markedRows(li(4), 5, 0).rows).toBe(li(4).join(""));
    expect(pagedRows("de", li(4), "<ul>", 5, undefined, 0)).toBe(`<ul>${li(4).join("")}</ul>`);
  });
  it("a longer list: the rows between a phone's page and the desktop's are marked, and the list's one line opens both", () => {
    const html = pagedRows("de", li(8), "<ul>", 5, undefined, 2);
    expect(phoneRows(html)).toEqual(["3", "4", "5"]);
    expect(all(html, "details")).toHaveLength(1);
    expect(text(first(html, "summary")!)).toBe("alle 8 anzeigen");
  });
  it("a list of one page on a desktop: a line of its own, for a phone alone", () => {
    const html = pagedRows("de", li(4), "<ul>", 5, undefined, 1);
    expect(phoneRows(html)).toEqual(["2", "3", "4"]);
    expect(text(first(html, "details.pcard__more--ph summary")!)).toBe("alle 4 anzeigen");
    expect(pagedRows("de", li(1), "<ul>", 5, undefined, 1)).toBe("<ul><li>1</li></ul>");
  });
  const credited = (n: number): string[] => Array.from({ length: n }, (_, i) => `<li>${String(i + 1)}<p class="credit" lang="de"><a href="https://example.org/">Daten: Amt ${String(i + 1)}</a></p></li>`);
  const names = (html: string): string => text(first(html, "summary .fold__sources")!);
  it("the line names the publisher of every row it opens on a phone, those of the first page too (FS1, FS3)", () => {
    const long = names(pagedRows("de", credited(7), "<ul>", 5, undefined, 2));
    for (const i of [3, 4, 5, 6, 7]) expect(long).toContain(`Amt ${String(i)}`);
    expect(long).not.toContain("Amt 2");
    const short = names(pagedRows("de", credited(3), "<ul>", 5, undefined, 1));
    for (const i of [2, 3]) expect(short).toContain(`Amt ${String(i)}`);
    // and without the setting the rows after the first page alone
    expect(names(pagedRows("de", credited(7), "<ul>", 5, undefined, 0))).not.toContain("Amt 5");
  });
  it("a credit line of an unruled licence never folds on a phone either: it stands after the line (FS8)", () => {
    const list = FOLD_UNRULED_CREDITS as RegExp[];
    list.push(/Amt 2/u);
    try {
      for (const n of [3, 7]) {
        const html = pagedRows("de", credited(n), "<ul>", 5, undefined, 1);
        expect(html.endsWith("Daten: Amt 2</a></p>"), String(n)).toBe(true);
        expect(all(html, "p.credit").filter((x) => text(x) === "Daten: Amt 2")).toHaveLength(1);
      }
    } finally {
      list.pop();
    }
  });
  it("a row that has a class keeps it", () => {
    expect(markedRows(['<li id="a" class="x">1</li>', '<li class="y">2</li>', "<li>3</li>"], 2, 1).rows).toBe('<li id="a" class="x">1</li><li class="pcard__ph y">2</li><li class="pcard__rest">3</li>');
  });
  it("only a phone hides them, on the screen, while the line is closed, no row the address names and no filter chip is set", () => {
    const css = readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8");
    const at = css.indexOf("> .pcard__ph { display: none; }");
    expect(at).toBeGreaterThan(-1);
    const rule = css.slice(css.lastIndexOf("@media", at), at);
    expect(rule).toMatch(/^@media screen and \(max-width: 600px\) \{/u);
    for (const part of [":has(+ .pcard__more:not([open]))", "> .pcard__ph:target", ":is(.amchips, .nbchips) :checked"]) expect(rule).toContain(part);
    expect(css).toContain("\n.pcard__more--ph, .pcard__phonly { display: none; }");
  });
  describe("set for the process", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });
    it("a motorway's card and a place's list take it from the setting", async () => {
      vi.stubEnv("WEB_FOLD_CARD_ROWS_PHONE", "1");
      vi.resetModules();
      const { pageCard } = await import("../src/blocks/motorway-card-pager.js");
      const { PHONE_ROWS } = await import("../src/lib/card-rows.js");
      expect(PHONE_ROWS).toBe(1);
      const card = (n: number): string => `<section class="pcard mwk" id="mwk-parking"><ul class="pcard__list motorway__list">${li(n).join("")}</ul></section>`;
      const paging = { lang: "de", road: "A7", exit: null, open: null } as const;
      expect(phoneRows(pageCard(card(3), paging))).toEqual(["2", "3"]);
      expect(all(pageCard(card(3), paging), "details.pcard__more--ph")).toHaveLength(1);
      const long = pageCard(card(30), paging);
      expect(phoneRows(long)).toEqual(["2", "3", "4", "5"]);
      expect(all(long, "details")).toHaveLength(1);
      // the pager's line says the rows it opens at each width, and what it announces
      const wide = first(long, "summary .pcard__wideonly")!;
      const phone = first(long, "summary .pcard__phonly")!;
      expect(text(wide)).toMatch(/^Nächste \d+ \(6–\d+ von 30\)$/u);
      expect(text(phone)).toMatch(/^Nächste \d+ \(2–\d+ von 30\)$/u);
      const d = first(long, "details")!.attrs;
      expect(Number(/\d+/u.exec(d["data-loaded-ph"]!)![0]) - Number(/\d+/u.exec(d["data-loaded"]!)![0])).toBe(4);
    });
    it("every list of every page kind follows it: none reads the desktop's page alone", { timeout: 120_000 }, async () => {
      const PHONE = 2;
      vi.stubEnv("WEB_FOLD_CARD_ROWS_PHONE", String(PHONE));
      vi.resetModules();
      const { PAGES_OF_LISTS, listHtmlOf } = await import("./list-pages.js");
      const found: string[] = [];
      let marked = 0;
      for (const page of Object.keys(PAGES_OF_LISTS)) {
        const html = await listHtmlOf(page);
        marked += all(html, ".pcard__ph").length;
        found.push(...longLists(html, PHONE).map((x) => `${page}: ${x}`));
      }
      expect(marked).toBeGreaterThan(20);
      expect(found).toEqual([]);
    });
    it("a list that stays one list, and a table, mark a phone's later rows and get one line", () => {
      expect([0, 1, 2, 5].map((i) => restClass(i, 5, 2))).toEqual([undefined, undefined, "pcard__ph", "pcard__rest"]);
      expect(restClass(4, 5, 0)).toBeUndefined();
      expect(rowsFold("de", 4, "x", 5, undefined, 2)).toContain("pcard__more--ph");
      expect(rowsFold("de", 4, "x", 5, undefined, 0)).toBe("");
      const t = pagedBody("de", li(4), "rest", 5, 2);
      expect(all(`<table>${t.body}</table>`, "li.pcard__ph")).toHaveLength(2);
      expect(all(t.fold, "details")).toHaveLength(1);
      expect(readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8")).toContain("> table > tbody > .pcard__ph,");
    });
    it("no page or block marks a list's later rows by a rule of its own", () => {
      const src = fileURLToPath(new URL("../src/", import.meta.url));
      const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.(?:ts|astro|svelte)$/u.test(f) && f !== join("lib", "card-rows.ts"));
      expect(files.length).toBeGreaterThan(200);
      const own = files.filter((f) => /[<>]=? *PAGE_ROWS\b|slice\([^)]*PAGE_ROWS\)|<(?:li|tr)[^>]*pcard__(?:rest|ph)|: *"pcard__rest"/u.test(readFileSync(join(src, f), "utf8")));
      expect(own).toEqual([]);
    });
    it("the motorway list of the home follows it", async () => {
      vi.stubEnv("WEB_FOLD_CARD_ROWS_PHONE", "1");
      vi.resetModules();
      const { renderMotorwayTop } = await import("../src/blocks/motorway-top.js");
      const body = withAddedFields("listMotorways", snapshotOf("listMotorways")) as { data: Record<string, unknown>[]; meta: object };
      body.data.forEach((r, i) => (r["counts"] = { closures: i < 3 ? 1 : 0, jams: 0, warnings: 0, roadworks: 0 }));
      const html = renderMotorwayTop("de", { data: body.data, meta: { ...body.meta, notesByFamily: {} }, heldMs: 0, stale: false } as unknown as BlockRead).html;
      expect(phoneRows(html)).toHaveLength(2);
      expect(text(first(html, "details.pcard__more--ph summary")!)).toBe("alle 3 anzeigen");
    });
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
