/**
 * The cards packed into a desktop's columns (`lib/card-pack.ts`): where the columns begin, what a card's height is
 * estimated from, and the stylesheet's half (a break is laid out only where its number of columns is).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { breaksOf, packed, weightOf } from "../src/lib/card-pack.js";

const CSS = readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8");
const card = (rows: number, id = "a"): string => `<article class="pcard" id="${id}"><h3>Titel</h3><ul>${"<li>Eine Zeile mit etwas Text darin</li>".repeat(rows)}</ul></article>`;
const row = weightOf(card(2)) - weightOf(card(1));

describe("where the columns begin", () => {
  it("the tallest column is as short as consecutive cards allow, and every column holds a card", () => {
    expect(breaksOf([400, 100, 100, 100, 100], 2)).toEqual([1]);
    expect(breaksOf([100, 100, 100, 100, 400], 2)).toEqual([4]);
    expect(breaksOf([300, 300, 300, 300, 300, 300], 3)).toEqual([2, 4]);
    expect(breaksOf([900, 100, 100, 100], 3)).toHaveLength(2);
    expect(breaksOf([100, 100, 100, 900], 3)).toHaveLength(2);
  });
  it("no more cards than columns: no break, each card is a column", () => {
    expect(breaksOf([], 2)).toEqual([]);
    expect(breaksOf([5, 1], 2)).toEqual([]);
    expect(breaksOf([5, 1, 7], 3)).toEqual([]);
  });
  it("two and three columns at once, the cards in their order; a wide card parts the runs", () => {
    const cards = Array.from({ length: 6 }, (_, i) => card(1, `c${String(i)}`));
    const html = packed(cards, () => false);
    expect(html.replace(/<i class="pk pk[23]" aria-hidden="true"><\/i>/gu, "")).toBe(cards.join(""));
    expect([...html.matchAll(/pk pk([23])"[^>]*><\/i>(?:<i[^>]*><\/i>)?<article class="pcard" id="(c\d)"/gu)].map((m) => `${m[1]!}:${m[2]!}`)).toEqual(["3:c2", "2:c3", "3:c4"]);
    const wide = packed(cards, (i) => i === 0);
    expect(wide.startsWith(cards[0]! + cards[1]!)).toBe(true);
    expect(wide.match(/pk2/gu)).toHaveLength(1);
    expect(packed([], () => false)).toBe("");
  });
  it("a card wide in three columns alone: no third column's break before it, the two columns count it", () => {
    const cards = Array.from({ length: 6 }, (_, i) => card(i === 5 ? 9 : 1, `c${String(i)}`));
    // the last card is the tallest: without the word it would begin a column of its own
    expect(packed(cards, () => false)).toMatch(/pk3"[^>]*><\/i><article class="pcard" id="c5"/u);
    const html = packed(cards, (i, columns) => columns === 3 && i === 5);
    expect(html).not.toMatch(/pk3"[^>]*><\/i><article class="pcard" id="c5"/u);
    expect(html.match(/pk3/gu)).toHaveLength(2);
    const without3 = (x: string): string => x.replace(/<i class="pk pk3"[^>]*><\/i>/gu, "");
    expect(without3(html)).toBe(without3(packed(cards, () => false)));
  });
});

describe("a card's height, from the text in view", () => {
  it("each row in view counts; one kept for the list's line, a closed fold's content, a hidden block and an icon do not", () => {
    expect(row).toBeGreaterThan(0);
    const li = "<li>Eine Zeile mit etwas Text darin</li>";
    const with_ = (more: string): number => weightOf(card(2).replace("</article>", () => `${more}</article>`));
    const base = weightOf(card(2));
    expect(weightOf(card(2).replace("</ul>", () => `${li.replace("<li", '<li class="pcard__rest"')}</ul>`))).toBe(base);
    expect(with_(`<div hidden>${li}</div>`)).toBe(base);
    expect(with_("<svg><title>ein Bild</title></svg>")).toBe(base);
    const closed = with_(`<details><summary>mehr</summary><ul>${li.repeat(9)}</ul><details><summary>x</summary>${li}</details></details>`);
    expect(closed).toBe(with_("<details><summary>mehr</summary></details>"));
    expect(closed).toBeGreaterThan(base);
    expect(with_(`<details open><summary>mehr</summary><ul>${li.repeat(9)}</ul></details>`)).toBeGreaterThan(closed + 8 * row);
    // what stands after a closed fold counts again
    expect(with_(`<details><summary>mehr</summary>${li}</details><p>nach dem Fach</p>`)).toBeGreaterThan(closed);
  });
});

describe("the stylesheet", () => {
  it("a break takes no room but where its columns are", () => {
    expect(CSS).toContain("\n.pk { display: none; }");
    expect(CSS).toContain(".place__cards:has(> .pk2) { display: block; columns: 2;");
    expect(CSS).toContain(".place__cards:has(> .pk3) { display: block; columns: 3;");
    // two columns stand only from the width that holds two cards of 300 px: a forced break in one column would run out of it
    const at = CSS.indexOf(".place__cards:has(> .pk2) { display: block; columns: 2;");
    expect(CSS.slice(CSS.lastIndexOf("@media", at), at)).toMatch(/^@media \(min-width: 1104px\) \{/u);
  });
});
