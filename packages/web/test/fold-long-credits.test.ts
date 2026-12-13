/**
 * Owner 2026-12-11, "Fold everything needed": a card whose credit block holds more lines than `WEB_FOLD_CREDIT_LINES`
 * folds WHOLE, its data and its credit lines in one closed native fold (data-steward ruling FS-2026-11-06, FS1–FS4);
 * at or under the limit it stands as before. The FS9 criteria the fold answers here: (a) every credit line inside the
 * same `<details>` as its data, the summary naming every publisher, no "weitere"; FS5 a fuel card never folds; a notice
 * is never split; the setting is read and validated. (FS8's lift is `foldWhole`'s own, tested with it in the design leaf.)
 */
import { describe, expect, it } from "vitest";
import { all, decode, first, text } from "@viafrei/design/testing";
import { creditLineCount, FOLD_CARD_ROWS, FOLD_CREDIT_LINES, foldLongCard, foldLongCredits, listRowCount, showLabel, type BlockRead } from "../src/blocks/common.js";
import { renderMotorwayTop } from "../src/blocks/motorway-top.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { readSettings, SETTING_SPECS } from "../src/lib/settings.js";
import { snapshotOf, withAddedFields } from "./api-mock.js";

const line = (who: string, cls = ""): string => `<p class="credit${cls}">Daten: <a href="https://example.org/${who.length}">${who}</a>, CC BY 4.0</p>`;
const lines = (n: number): string => Array.from({ length: n }, (_, i) => line(`Herausgeber ${String.fromCharCode(65 + i)}`)).join("");
const DATA = '<ul class="pcard__list"><li>A1: 2 Sperrungen</li></ul>';

describe("the setting", () => {
  it("is WEB_FOLD_CREDIT_LINES, 10 by default, refused out of its range", () => {
    expect(SETTING_SPECS.foldCreditLines).toMatchObject({ env: "WEB_FOLD_CREDIT_LINES", def: 10, kind: "int" });
    expect(FOLD_CREDIT_LINES).toBe(10);
    expect(readSettings({ WEB_FOLD_CREDIT_LINES: "3" }).foldCreditLines).toBe(3);
    expect(() => readSettings({ WEB_FOLD_CREDIT_LINES: "0" })).toThrow(/WEB_FOLD_CREDIT_LINES/u);
    expect(() => readSettings({ WEB_FOLD_CREDIT_LINES: "many" })).toThrow(/WEB_FOLD_CREDIT_LINES/u);
  });
});

describe("a card's credit block", () => {
  it("counts each credit line, in view or in its disclosure", () => {
    expect(creditLineCount(`${line("A")}<details class="sources"><summary>Quellen</summary>${line("B", " credit--note")}</details>`)).toBe(2);
    expect(creditLineCount('<p class="credits">x</p><p class="creditor">y</p>')).toBe(0);
  });

  it("at or under the limit, stands as it was", () => {
    const body = DATA + lines(3);
    expect(foldLongCredits("de", body, "Liste anzeigen", 3)).toBe(body);
  });

  it("over the limit, folds whole and closed: the data and every line inside one fold, the summary its label and every publisher (FS1–FS3)", () => {
    const body = DATA + lines(4);
    const html = foldLongCredits("de", body, "Liste anzeigen", 3);
    expect(html.startsWith('<details class="fold fold--long">')).toBe(true);
    expect(html).not.toMatch(/<details[^>]* open/u);
    expect(html.endsWith("</details>")).toBe(true);
    const summary = /<summary class="fold__summary">([\s\S]*?)<\/summary>/u.exec(html)?.[1] ?? "";
    expect(all(summary, "span.fold__label").map(text)).toEqual(["Liste anzeigen"]);
    for (const who of ["A", "B", "C", "D"]) expect(summary, who).toContain(`Herausgeber ${who}`);
    expect(summary).not.toMatch(/weitere|more/u);
    // nothing of the data in the summary (FS4); every line and the data after it, inside the fold
    expect(summary).not.toContain("Sperrung");
    const inside = html.slice(html.indexOf("</summary>"));
    expect(inside).toContain(DATA);
    expect(creditLineCount(inside)).toBe(4);
  });

  it("FS5: a card crediting Tankerkönig never folds, however long its credits", () => {
    for (const fuel of [line("Tankerkönig", " credit--fuel"), line("Tankerkönig"), line("Tankerk&ouml;nig")]) {
      const body = DATA + lines(9) + fuel;
      expect(foldLongCredits("de", body, "x", 3)).toBe(body);
    }
  });

  it("never splits a notice: a line inside a notice block folds with its notice", () => {
    const notice = `<div class="credit-osm"><p class="credit-osm__t">Hinweis</p>${line("OpenStreetMap-Mitwirkende")}</div>`;
    const html = foldLongCredits("de", DATA + lines(4) + notice, "x", 3);
    expect(html).toContain(notice);
  });

  it("names its summary in every language from the page's own words", () => {
    expect(showLabel("de", "Parken")).toBe("Parken anzeigen");
    expect(showLabel("en", "Parking & more")).toBe("show Parking &amp; more");
  });
});

describe("the home's motorway block on a long credit block (the rich world, prod)", () => {
  const read = (): BlockRead => {
    const e = withAddedFields("listMotorways", snapshotOf("listMotorways")) as { data: unknown; meta: BlockRead["meta"] };
    return { data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale: false };
  };

  it("the recorded answer credits more lines than the limit", () => {
    expect(read().meta.attribution.length).toBeGreaterThan(FOLD_CREDIT_LINES);
  });

  it("keeps its heading in view, its lead the fold's summary, the list and every credit line inside, the call to every motorway after it", () => {
    const { html, state } = renderMotorwayTop("de", read());
    expect(state).toBe("ok");
    const c = BLOCKS_COPY.de.motorwayTop;
    const fold = html.indexOf('<details class="fold fold--long">');
    expect(fold).toBeGreaterThan(html.indexOf(`>${c.head}</h2>`));
    const summary = /<summary class="fold__summary">([\s\S]*?)<\/summary>/u.exec(html)?.[1] ?? "";
    expect(summary).toMatch(/<span class="fold__label"><span class="motorway-top__lead">Die Autobahnen mit den meisten Sperrungen und Staus gerade, die meisten zuerst \(Stand \d\d:\d\d\)\.<\/span><\/span>/u);
    expect(summary).toContain("Die Autobahn GmbH des Bundes");
    const end = html.indexOf("</details>");
    expect(html.indexOf('<ol class="motorway-top__list"')).toBeGreaterThan(fold);
    expect(html.indexOf('<ol class="motorway-top__list"')).toBeLessThan(end);
    expect(html.indexOf('<footer class="motorway__foot">')).toBeLessThan(end);
    expect(creditLineCount(html.slice(0, fold))).toBe(0);
    expect(html.indexOf('class="motorway-top__cta"')).toBeGreaterThan(end);
    // inside the fold the card is the #1120 card (FS2): the condition notes in view, beside the list, not behind a second fold
    const notes = html.slice(fold, end);
    expect(notes).toContain("credit__note");
    expect(/<details class="sources">[\s\S]*?credit__note/u.test(notes)).toBe(false);
  });

  it("stands as prod 0.11.7 showed it when its credits are within the limit", () => {
    const r = read();
    const { html } = renderMotorwayTop("de", { ...r, meta: { ...r.meta, attribution: r.meta.attribution.slice(0, 2) } });
    expect(html).not.toContain("fold--long");
    expect(first(html, "p.motorway-top__lead")).not.toBeNull();
    expect(html.indexOf('class="motorway-top__cta"')).toBeLessThan(html.indexOf('<footer class="motorway__foot">'));
  });
});

/**
 * Owner 2026-12-11, "Fold everything needed", the long DATA cards: a card listing more rows than `WEB_FOLD_CARD_ROWS`
 * folds whole on a desktop, its lead the summary (FS1–FS3), the lines kept in view beside data after the fold (FS4),
 * never a fuel card (FS5); at or under the limit only the credit-line rule applies.
 */
describe("a long data card", () => {
  const rows = (n: number): string => `<ul class="pcard__list">${Array.from({ length: n }, (_, i) => `<li id="r${String(i)}">Meldung ${String(i + 1)}</li>`).join("")}</ul>`;
  const LEAD = '<p class="pcard__lead">4 Meldungen: 1 Sperrung</p>';
  const DWD = '<p class="credit">Quelle: Deutscher Wetterdienst</p>';

  it("is WEB_FOLD_CARD_ROWS, 5 by default, refused out of its range", () => {
    expect(SETTING_SPECS.foldCardRows).toMatchObject({ env: "WEB_FOLD_CARD_ROWS", def: 5, kind: "int" });
    expect(FOLD_CARD_ROWS).toBe(5);
    expect(readSettings({ WEB_FOLD_CARD_ROWS: "3" }).foldCardRows).toBe(3);
    expect(() => readSettings({ WEB_FOLD_CARD_ROWS: "0" })).toThrow(/WEB_FOLD_CARD_ROWS/u);
    expect(() => readSettings({ WEB_FOLD_CARD_ROWS: "many" })).toThrow(/WEB_FOLD_CARD_ROWS/u);
  });

  it("counts each list row, a nested one too, and nothing that only starts with li", () => {
    expect(listRowCount(`${rows(3)}<ol><li>a<ul><li>b</li></ul></li></ol>`)).toBe(5);
    expect(listRowCount("<link><lin></lin>")).toBe(0);
  });

  it("at or under the limit, stands as the credit-line rule leaves it", () => {
    const body = LEAD + rows(3) + lines(2);
    expect(foldLongCard("de", body, "Straßen", 3)).toBe(body);
  });

  it("over the limit, folds whole and closed: the lead the summary, every row and the folded lines inside, each publisher named (FS1–FS3)", () => {
    const body = LEAD + rows(4) + lines(2);
    const html = foldLongCard("de", body, "Straßen", 3);
    expect(html.startsWith('<details class="fold fold--long fold--rows">')).toBe(true);
    expect(html).not.toMatch(/<details[^>]* open/u);
    const summary = /<summary class="fold__summary">([\s\S]*?)<\/summary>/u.exec(html)?.[1] ?? "";
    expect(all(summary, "span.fold__label").map((e) => all(e, "span.pcard__lead").map(text))).toEqual([["4 Meldungen: 1 Sperrung"]]);
    for (const who of ["A", "B"]) expect(summary, who).toContain(`Herausgeber ${who}`);
    expect(summary).not.toMatch(/weitere|more/u);
    // the lead stands once, in the summary; the rows and lines in the fold
    expect(html.split("4 Meldungen").length).toBe(2);
    const inside = html.slice(html.indexOf("</summary>"), html.indexOf("</details>"));
    expect(listRowCount(inside)).toBe(4);
    expect(creditLineCount(inside)).toBe(2);
  });

  it("FS4: with its lead in view, a line kept in view beside data stands after the fold, unchanged", () => {
    const html = foldLongCard("de", LEAD + rows(4) + DWD + lines(1), "Warnungen", 3);
    const after = html.slice(html.indexOf("</details>"));
    expect(after).toBe(`</details>${DWD}`);
    expect(creditLineCount(html.slice(0, html.indexOf("</details>")))).toBe(1);
  });

  it("with no lead of its own, folds under its \"… anzeigen\" (fold--bare, not shown on a phone where the fold stands open)", () => {
    const html = foldLongCard("en", '<p class="pcard__note">Notice</p>' + rows(4) + lines(1), "Speed limits", 3);
    expect(html.startsWith('<details class="fold fold--long fold--rows fold--bare">')).toBe(true);
    expect(all(html, "span.fold__label").map(text)).toContain(decode(showLabel("en", "Speed limits")));
    expect(html.indexOf("Notice")).toBeGreaterThan(html.indexOf("</summary>"));
  });

  it("FS5: a card crediting Tankerkönig never folds, however many rows", () => {
    const body = LEAD + rows(20) + line("Tankerkönig", " credit--fuel");
    expect(foldLongCard("de", body, "Kraftstoff", 3)).toBe(body);
  });
});
