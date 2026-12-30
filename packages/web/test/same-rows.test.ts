/** Entries of a list that say the same to a reader are one line with their number, their places on demand (viafrei-web#358). */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { mapPart, mapSearchLink } from "../src/blocks/map-app.js";
import { pagedRows } from "../src/lib/card-rows.js";
import { entriesIn, sameRows } from "../src/lib/same-rows.js";

const place = (i: number): string => mapPart("de", 50.9 + i / 100, 6.9);
const row = (text: string, i: number, id = ""): string => `<li${id}>${text}${place(i)}</li>`;
const say = (n: number): string => `alle ${String(n)}`;

describe("entries that say the same", () => {
  it("are one line at the first one's place, their map links under it", () => {
    const out = sameRows([row("50 km/h", 1), row("30 km/h", 2), row("50 km/h", 3), row("50 km/h", 4)], say);
    expect(out).toEqual([
      `<li>50 km/h<details class="pcard__more samerows"><summary class="pcard__moresum">alle 3</summary><ol>${[1, 3, 4].map((i) => `<li>${place(i).slice(3)}</li>`).join("")}</ol></details></li>`,
      row("30 km/h", 2),
    ]);
  });
  it("keep the anchors the map's marks lead to", () => {
    const [line] = sameRows([row("x", 1, ' id="a-1"'), row("x", 2, ' id="a-2"')], say);
    expect(all(line!, "ol li").map((e) => e.attrs.id)).toEqual(["a-1", "a-2"]);
    expect(first(line!, "li")?.attrs.id).toBeUndefined();
  });
  it("without a place: the number alone; an address search is a place too", () => {
    expect(sameRows(["<li>x</li>", "<li>x</li>"], say)).toEqual(["<li>x · 2×</li>"]);
    const search = (a: string): string => `<li>x · ${mapSearchLink("de", a)}</li>`;
    expect(all(sameRows([search("Weg 1, Köln"), search("Weg 2, Köln")], say).join(""), "ol li")).toHaveLength(2);
  });
  it("a word, a distance, another link or a number of the table tells entries apart", () => {
    for (const rows of [[row("A 100 m", 1), row("A 200 m", 1)], ['<li><a href="/de/a">x</a></li>', '<li><a href="/de/b">x</a></li>'], ["<tr><td>x</td></tr>", "<tr><td>x</td></tr>"], []]) expect(sameRows(rows, say)).toBe(rows);
  });
  it("are counted each", () => {
    const rows = [row("a", 1), row("a", 2), row("b", 3), "<li>c</li>", "<li>c</li>", "<li>c</li>"];
    expect(entriesIn(rows.join(""))).toBe(6);
    expect(entriesIn(sameRows(rows, say).join(""))).toBe(6);
  });
  it("hold in every list written with its pages; a numbered list keeps each", () => {
    const rows = Array.from({ length: 17 }, (_, i) => row("Ort ohne Straßenangabe · 50 km/h", i));
    const list = pagedRows("de", rows, "<ul>");
    expect(list.split("Ort ohne Straßenangabe")).toHaveLength(2);
    expect(text(first(list, "summary")!)).toBe("alle 17 anzeigen");
    expect(pagedRows("de", rows, "<ol>").split("Ort ohne Straßenangabe")).toHaveLength(18);
  });
});
