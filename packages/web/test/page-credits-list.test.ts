/** What `lib/page-credits.ts` decides of each line, on markup of its own: which one moves to the page's list, which stays, which is short, and what a broken-off page keeps. `page-credits.test.ts` asks the same of whole pages. */
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { pageCreditsRewriter, pageCreditsSlot } from "../src/lib/page-credits.js";
import { ADAPTER_LICENCE } from "../src/site/adapter-licence.js";

const SLOT = pageCreditsSlot("Quellen");
const links = (...hrefs: readonly string[]): string => hrefs.map((h) => ` <a href="${h}">Text</a>`).join("");
/** A credit line: its text linked to its source, then further links. */
const line = (words: string, ...more: readonly string[]): string => `<p class="credit" lang="de"><a href="/s">${words}</a>${links(...more)}</p>`;
const names = (said: string): string => `<p class="sources__line">${said}</p>`;
const fold = (inside: string, label = "Quellen des Blocks"): string => `<details class="sources"><summary>${label}</summary>${inside}</details>`;
const adapted = `<p class="tile__licence"><a href="${ADAPTER_LICENCE.url}">Unsere Auswertung</a></p>`;
/** What leaves of a document sent in these pieces, and the list behind it when no place for it came. */
const leaves = (...pieces: readonly string[]): string => {
  const r = pageCreditsRewriter(true);
  return pieces.map((p) => r.piece(p)).join("") + r.rest();
};
const listed = (html: string): string[] => all(html, "#page-sources p").map((p) => text(p).trim());
const said = (html: string): string[] => all(html, ".sources__line a").map((a) => text(a));

describe("a line in view", () => {
  const ODBL = "Daten: Muster, ODbL 1.0";
  /** The same line at two blocks: how it reads at the second. */
  const again = (l: string): string => leaves(l + l).slice(l.length);
  it("of the Open Database License is short from the second block on", () => {
    expect(text(first(again(line(ODBL, "/l")), "p")!)).toBe("Muster, ODbL");
    expect(all(again(line(ODBL, "/l", "/entry")), "a").map((a) => a.attrs["href"])).toEqual(["/s", "/l"]);
  });
  it.each<[string, string]>([
    ["of another licence", line("Daten: Muster, Musterlizenz", "/l")],
    ["with a condition of use", line(ODBL, "/l").replace("</p>", '<span class="credit__note">Ohne Gewähr.</span></p>')],
    ["without a link to its licence", line(ODBL)],
    ["without any link", `<p class="credit" lang="de">${ODBL}</p>`],
  ])("%s stands whole each time", (_, l) => expect(again(l)).toBe(l));
  it("one that broke off leaves as it came", () => {
    const cut = `<b>x</b>${line(ODBL, "/l").slice(0, -4)}`;
    expect(leaves(cut)).toBe(cut);
  });
});

describe("a fold's lines", () => {
  it("move to the list, each once, and the block's names link there", () => {
    const html = leaves(`<i>a</i>${names("Daten: A")}${fold(line("A, CC BY 4.0"))}<i>b</i>${names("Daten: B")}${fold(line("A, CC BY 4.0") + line("B, CC BY 4.0"))}<i>c</i>${SLOT}`);
    expect(said(html)).toEqual(["Daten: A", "Daten: B"]);
    expect(listed(html)).toEqual(["A, CC BY 4.0", "B, CC BY 4.0"]);
    expect(text(first(html, ".pagesources summary")!)).toBe("Quellen");
    // around the folds nothing is lost, doubled or moved
    expect(html.replace(/<p class="sources__line">.*?<\/p>|<div class="wrap.*$/gu, "|")).toBe("<i>a</i>|<i>b</i>|<i>c</i>|");
  });
  it("an overview names its list, not its many publishers", () => {
    expect(said(leaves(`${names("Daten: A, B, C").replace(">", ' data-overview="Quellen dieser Übersicht">')}${fold(line("A"))}${SLOT}`))).toEqual(["Quellen dieser Übersicht"]);
  });
  it("a block without names is called by its fold's words, also behind one that has them", () => {
    expect(leaves(fold(line("A"), "Quellen der Karte"))).toMatch(/^<p class="sources__line"><a href="#page-sources">Quellen der Karte<\/a><\/p>/u);
    const html = leaves(`${names("Daten: A")}${fold(line("A"))}<i>b</i>${fold(line("B"), "Quellen der Karte")}${SLOT}`);
    expect(said(html)).toEqual(["Daten: A", "Quellen der Karte"]);
    expect(html.split("<i>b</i>")).toHaveLength(2);
  });
  it("an item of the register is a line like the others", () => {
    const html = leaves(names("x") + fold('<ul><li class="credit__item" id="q">Amt Muster, CC BY 4.0</li></ul>') + SLOT);
    expect(all(html, '#page-sources p.credit[lang="de"]').map(text)).toEqual(["Amt Muster, CC BY 4.0"]);
    expect(all(html, "li")).toHaveLength(0);
  });
  it("what else a fold holds is a line of its own", () => {
    // once, whatever line stands before it
    expect(listed(leaves(["A", "B"].map((x) => names("x") + fold(`${line(x)}<p>Ein Hinweis</p>`)).join("") + SLOT))).toEqual(["A", "Ein Hinweis", "B"]);
  });
});

describe("the licence of our adapted figures", () => {
  const list = (view: string, folded: string): string[] => listed(leaves(names("x") + view + fold(folded) + SLOT));
  it("stands behind the source it speaks of, once", () => {
    const html = names("x") + fold(line("A") + adapted + line("B"));
    expect(listed(leaves(html + html + SLOT))).toEqual(["A", "Unsere Auswertung", "B"]);
  });
  it("whose line stays in view, that line stands in the list too; the others in view do not", () => {
    expect(list(line("Neu, Musterlizenz") + line("OSM, ODbL 1.0", "/l"), adapted + line("B"))).toEqual(["OSM, ODbL 1.0 Text", "Unsere Auswertung", "B"]);
  });
  it("with no line of its source at hand it stands alone", () => expect(list("", adapted)).toEqual(["Unsere Auswertung"]));
  it("a source of that very licence is a source, not a sentence on another", () => {
    const same = line("B, CC BY-SA 4.0", ADAPTER_LICENCE.url);
    expect(listed(leaves(names("x") + fold(line("A") + same) + names("y") + fold(line("C") + same) + SLOT))).toEqual(["A", "B, CC BY-SA 4.0 Text", "C"]);
  });
});

describe("a page that broke off", () => {
  it("inside a fold: the lines that came stand in the list, under the fold's words", () => {
    const html = leaves(`<i>a</i>${names("Daten: A")}${fold(line("A") + line("B")).slice(0, -"</p></details>".length)}`);
    expect(html.startsWith('<i>a</i><p class="sources__line"><a href="#page-sources">Daten: A</a></p><div class="wrap pagesources">')).toBe(true);
    expect([listed(html), text(first(html, ".pagesources summary")!)]).toEqual([["A"], "Quellen des Blocks"]);
  });
  it("inside a fold's words: what came leaves as it is, and there is no list", () => {
    const html = `<i>a</i>${names("Daten: A")}<details class="sources"><summary>Quel`;
    expect(leaves(html)).toBe(html);
  });
  it("behind its list: no second one", () => expect(leaves(names("x") + fold(line("A")) + SLOT, "<i>z</i>").split('id="page-sources"')).toHaveLength(2));
});

it("a part loaded into a page leaves as it came", () => {
  const r = pageCreditsRewriter(false);
  const part = names("x") + fold(line("A"));
  expect([r.piece(part), r.rest()]).toEqual([part, ""]);
});
