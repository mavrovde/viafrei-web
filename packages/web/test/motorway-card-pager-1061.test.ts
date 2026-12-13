/**
 * #1061 on viafrei-api: the motorway card pager (`blocks/motorway-card-pager.ts`): a card's first rows and the fold,
 * a `?<card>=N` card opened, the steps of the fold cut from the same list (no duplicate, no gap), the end line, and the
 * words in every language.
 */
import { describe, expect, it } from "vitest";
import { all as els, first, text } from "@viafrei/design/testing";
import { cardListOf, cardOpenOf, cardRowsOf, cardStepHtml, foldAfter, MOTORWAY_CARD_PAGE_SIZE, pageCard, type CardPaging } from "../src/blocks/motorway-card-pager.js";
import { listMore } from "../src/blocks/motorway-layers.js";
import { cardHtml } from "../src/blocks/motorway-card.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { LIVE_LANGS as LANGS } from "../src/site/pages.js";

const rows = (n: number): string[] => Array.from({ length: n }, (_, i) => `<li id="mw-pk${String(i)}">row ${String(i + 1)}<ul class="inner"><li>nested</li></ul></li>`);
const card = (n: number, body = listMore("de", rows(n))): string => cardHtml("de", "parking", "Parken", n, "", `<p>lead</p>${body}<p class="foot">credits</p>`);
const P: CardPaging = { lang: "de", road: "A7", exit: null, open: null };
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

  it("a card of more than 12 rows: the first 12, then the fold; the rest of the card kept; 12 or fewer as they were", () => {
    const html = pageCard(card(30), P);
    expect(ids(html)).toEqual(Array.from({ length: 12 }, (_, i) => String(i)));
    expect(first(html, "details.pcard__more.pager")?.attrs["data-more"]).toBe("/fragment/more?card=parking&lang=de&road=A7&n=30&from=13");
    expect(html).toContain("Nächste 12 (13–24 von 30)");
    expect(els(html, 'a[href="?parking=2"]').map((e) => [e.attrs["rel"], text(e)])).toEqual([["nofollow", "Einträge 13–24 anzeigen"]]);
    expect(html).not.toContain("mwk__more");
    expect(els(html, "p").filter((e) => e.attrs["class"] === undefined).map(text)).toContain("lead");
    expect(els(html, "p.foot").map(text)).toEqual(["credits"]);
    expect(pageCard(card(12), P)).toBe(card(12));
  });

  it("an exit page's fold names its exit; ?<card>=N opens that card's first N pages, the others stay paged", () => {
    expect(pageCard(card(30), { ...P, exit: "exit-1-a" })).toContain("&amp;exit=exit-1-a&amp;");
    const open = pageCard(card(30), { ...P, open: { kind: "parking", pages: 2 } });
    expect(ids(open).length).toBe(24);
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
