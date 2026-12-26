/**
 * #1061 on viafrei-api: the motorway card pager (`blocks/motorway-card-pager.ts`): a card's first rows and the fold,
 * a `?<card>=N` card opened, the steps of the fold cut from the same list (no duplicate, no gap), the end line, and the
 * words in every language.
 */
import { describe, expect, it } from "vitest";
import { all as els, first, text } from "@viafrei/design/testing";
import { cardListOf, cardOpenOf, cardRowsOf, cardStepHtml, foldAfter, MOTORWAY_CARD_PAGE_SIZE, pageCard, type CardPaging } from "../src/blocks/motorway-card-pager.js";
import { listMore } from "../src/features/motorway/layer-rows.js";
import { cardHtml } from "../src/blocks/motorway-card.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { LIVE_LANGS as LANGS } from "../src/site/pages.js";

const rows = (n: number): string[] => Array.from({ length: n }, (_, i) => `<li id="mw-pk${String(i)}">row ${String(i + 1)}<ul class="inner"><li>nested</li></ul></li>`);
const card = (n: number, body = listMore("de", rows(n))): string => cardHtml("de", "parking", "Parken", n, "", `<p>lead</p>${body}<p class="foot">credits</p>`);
const P: CardPaging = { lang: "de", road: "A7", exit: null, open: null };
/** The rows kept for the list's line. */
const kept = (html: string): string[] => [...html.matchAll(/<li id="mw-pk(\d+)" class="pcard__rest"/gu)].map((m) => m[1]!);
const ids = (html: string): string[] => [...html.matchAll(/id="mw-pk(\d+)"/gu)].map((m) => m[1]!);

describe("the motorway card pager (#1061)", () => {
  it("the page size is the digest's 12", () => {
    expect(MOTORWAY_CARD_PAGE_SIZE).toBe(12);
  });

  it("reads a card's list with its in-place rest, nested items kept inside their row", () => {
    const l = cardListOf(card(30));
    expect(l?.rows.length).toBe(30);
    expect(l?.cls).toBe("pcard__list motorway__list");
    expect(l?.rows[29]).toContain("nested");
    expect(cardListOf(cardHtml("de", "parking", "Parken", 0, "", "<p>none</p>"))).toBeNull();
  });

  it("a card of more than 12 rows holds the first 12, five of them in view, then the fold; the rest of the card kept", () => {
    const html = pageCard(card(30), P);
    expect(ids(html)).toEqual(Array.from({ length: 12 }, (_, i) => String(i)));
    // owner 2026-12-22: five rows in view; the other seven stay in the HTML for every reader and open with the line
    expect(kept(html)).toEqual(["5", "6", "7", "8", "9", "10", "11"]);
    expect(first(html, "details.pcard__more--rows.pager")).not.toBeNull();
    expect(first(html, "details.pcard__more.pager")?.attrs["data-more"]).toBe("/fragment/more?card=parking&lang=de&road=A7&n=30&from=13");
    expect(html).toContain("Nächste 19 (6–24 von 30)");
    expect(els(html, 'a[href="?parking=2"]').map((e) => [e.attrs["rel"], text(e)])).toEqual([["nofollow", "Einträge 13–24 anzeigen"]]);
    expect(html).not.toContain("mwk__more");
    expect(els(html, "p").filter((e) => e.attrs["class"] === undefined).map(text)).toContain("lead");
    expect(els(html, "p.foot").map(text)).toEqual(["credits"]);
  });

  it("a card of 6 to 12 rows folds those after the fifth behind one line with no request; a shorter one stands as it was", () => {
    const html = pageCard(card(12), P);
    expect(ids(html)).toHaveLength(12);
    expect(kept(html)).toEqual(["5", "6", "7", "8", "9", "10", "11"]);
    expect(first(html, "details.pcard__more--rows summary")?.attrs["aria-controls"]).toBe("mwk-parking-rows");
    expect(first(html, "ul#mwk-parking-rows")).not.toBeNull();
    expect(text(first(html, "details.pcard__more--rows summary")!)).toBe("alle 12 anzeigen");
    expect(html).not.toContain("data-more");
    expect(pageCard(card(5), P)).toBe(card(5));
    // read again, a paged card gives the same rows
    expect(cardListOf(html)?.rows).toHaveLength(12);
  });

  it("a page with no steps (a stretch) and a card cut by the one read hold every row, those after the fifth behind a line with no request", () => {
    const whole = pageCard(card(30), P, Infinity);
    expect(ids(whole)).toHaveLength(30);
    expect(kept(whole)).toHaveLength(25);
    expect(whole).not.toContain("data-more");
    expect(text(first(whole, "details.pcard__more--rows summary")!)).toBe("alle 30 anzeigen");
    // the card's head counts 90, the read brought 30: the line says which it opens, never "all"
    const cut = pageCard(card(30).replace('class="pcard mwk"', 'class="pcard mwk mwk--cut"').replace('value="30"', 'value="90"'), P);
    expect(kept(cut)).toHaveLength(25);
    expect(text(first(cut, "details.pcard__more--rows summary")!)).toBe("Nächste 25 (6–30 von 90)");
  });

  it("a list around the visitor's position keeps the row that says so in view, a page after it and as many rows before it", () => {
    const you = [...rows(20).slice(0, 8), '<li class="mwk__you">hier</li>', ...rows(20).slice(8)];
    const html = pageCard(card(20, `<ul class="pcard__list motorway__list mwk__road">${you.join("")}</ul>`), P, Infinity);
    expect(kept(html)).toEqual(["0", "1", "2", "13", "14", "15", "16", "17", "18", "19"]);
    expect(els(html, "li.mwk__you").map(text)).toEqual(["hier"]);
  });

  it("an exit page's fold names its exit; ?<card>=N opens that card's first N pages, the others stay paged", () => {
    expect(pageCard(card(30), { ...P, exit: "exit-1-a" })).toContain("&amp;exit=exit-1-a&amp;");
    const open = pageCard(card(30), { ...P, open: { kind: "parking", pages: 2 } });
    expect(ids(open).length).toBe(24);
    expect(kept(open), "opened by its address: all in view").toEqual([]);
    expect(open).toContain("Nächste 6 (25–30 von 30)");
    expect(open).toContain('href="?parking=3"');
    expect(ids(pageCard(card(30), { ...P, open: { kind: "charging", pages: 2 } })).length).toBe(12);
    const all = pageCard(card(30), { ...P, open: { kind: "parking", pages: 3 } });
    expect(ids(all).length).toBe(30);
    expect(els(all, "p.pcard__note.pager__end").map(text)).toEqual(["Ende der Liste (30 Einträge)"]);
    expect(all).not.toContain("pcard__more pager");
  });

  it("the steps cut one list: chained from 13 they give every row once, the last ends the list", () => {
    const full = cardRowsOf(`<main>${card(30)}</main>`, "parking")!;
    const s2 = cardStepHtml(P, "parking", full, 13);
    expect(ids(s2)).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 12)));
    expect(s2).toContain("from=25");
    const s3 = cardStepHtml(P, "parking", full, 25);
    expect(ids(s3)).toEqual(["24", "25", "26", "27", "28", "29"]);
    expect(s3).toContain("Ende der Liste (30 Einträge)");
    expect(cardStepHtml(P, "parking", full, 37)).toBe("");
    expect(cardRowsOf("<main></main>", "parking")).toBeNull();
  });

  it("the no-script key: the first card key 2..99; 1, 100 or junk are none", () => {
    expect(cardOpenOf(new URLSearchParams("roadworks=3"))).toEqual({ kind: "roadworks", pages: 3 });
    for (const x of ["roadworks=1", "parking=100", "parking=x", "neighbours=2", ""]) expect(cardOpenOf(new URLSearchParams(x)), x).toBeNull();
  });

  it("the fold's words stand in every language, each with its numbers", () => {
    for (const lang of LANGS) {
      const c = BLOCKS_COPY[lang].pager;
      for (const k of ["{k}", "{a}", "{b}", "{n}"]) expect(c.listNext, `${lang} next`).toContain(k);
      for (const k of ["{a}", "{b}"]) expect(c.listShow, `${lang} show`).toContain(k);
      expect(c.listEnd, `${lang} end`).toContain("{n}");
      expect(c.listLoaded, `${lang} loaded`).toContain("{k}");
      expect(foldAfter({ lang, road: "A7", exit: null }, "parking", 12, 30)).not.toMatch(/\{[a-z]\}/u);
    }
  });
});
