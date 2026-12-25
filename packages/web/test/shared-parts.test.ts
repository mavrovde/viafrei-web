/** The small shared parts: texts with holes, markup, distances, the Berlin day and the attributes of our own markup. */
import { describe, expect, it } from "vitest";
import { berlinDayOf } from "../src/lib/dates.js";
import { emptyAnswer, onlyMethod } from "../src/shared/answers.js";
import { attributeOf, shownValue } from "../src/shared/attributes.js";
import { metresBetween } from "../src/shared/geo.js";
import { escQuoted, fillHtml, nameHtml } from "../src/shared/html.js";
import { closedOnce, fill } from "../src/shared/text.js";

describe("texts", () => {
  it("fills every hole and throws at one without a value", () => {
    expect(fill("{n} of {all}, {n}", { n: 1, all: "<2>" })).toBe("1 of <2>, 1");
    expect(() => fill("{n} of {all}", { n: 1 })).toThrow(/\{all\}/u);
  });
  it("closes a sentence once, and leaves an ellipsis", () => {
    expect(["am 5. Mai.", "8 ноября 2026 г..", "und so weiter...", "no end"].map(closedOnce)).toEqual(["am 5. Mai.", "8 ноября 2026 г.", "und so weiter...", "no end"]);
  });
});

describe("markup", () => {
  it("escapes the text and the values, never the slots; a value that looks like a pattern stays as it is", () => {
    expect(fillHtml("<{a}> & {b}: {n}", { a: "<b>$&</b>", b: "<i>$1</i>" }, { n: "<3>" })).toBe("&lt;<b>$&</b>&gt; &amp; <i>$1</i>: &lt;3&gt;");
  });
  it("a name is kept from translation and escaped; the apostrophe where it has to be", () => {
    expect(nameHtml('A&B "C"')).toBe('<span translate="no">A&amp;B &quot;C&quot;</span>');
    expect([escQuoted("it's <1>"), escQuoted(5)]).toEqual(["it&#39;s &lt;1&gt;", "5"]);
  });
  it("reads an attribute back, and refuses a value that is not fit to be shown", () => {
    const tag = ' class="x" data-title="A7 &amp; &quot;B&quot;" data-none=""';
    expect([attributeOf(tag, "data-title"), attributeOf(tag, "data-none"), attributeOf(tag, "title")]).toEqual(['A7 & "B"', "", null]);
    expect([" A7 ", "", null, "A7 {n}", "A7 undefined", "A70 long"].map((v) => shownValue(v, 7))).toEqual(["A7", null, null, null, null, null]);
    expect([shownValue("A7 today", 20, "A7"), shownValue("A8 today", 20, "A7")]).toEqual(["A7 today", null]);
  });
});

it("distances: none to itself, a degree of latitude, half round the earth", () => {
  const at = (lat: number, lon: number) => ({ lat, lon });
  expect(metresBetween(at(50, 7), at(50, 7))).toBe(0);
  expect(metresBetween(at(50, 7), at(51, 7))).toBeCloseTo(111_194.93, 1);
  expect(metresBetween(at(0, 0), at(0, 180))).toBeCloseTo(Math.PI * 6_371_000, 0);
});

it("the calendar day is Berlin's, in summer and in winter", () => {
  expect(["2026-12-25T22:59:59Z", "2026-12-25T23:00:00Z", "2026-07-01T21:59:59Z", "2026-07-01T22:00:00Z"].map((t) => berlinDayOf(new Date(t)))).toEqual(["2026-12-25", "2026-12-26", "2026-07-01", "2026-07-02"]);
});

describe("answers without a body", () => {
  const headers = (r: Response): Record<string, string> => Object.fromEntries(r.headers);
  it("are kept by nobody unless the route says otherwise", async () => {
    const r = emptyAnswer(404);
    expect([r.status, await r.text(), headers(r)]).toEqual([404, "", { "cache-control": "no-store" }]);
    expect(headers(emptyAnswer(503, { "cache-control": "private, no-store", "retry-after": "5" }))).toEqual({ "cache-control": "private, no-store", "retry-after": "5" });
  });
  it("a route's own caching stands alone, however its name is written", () => {
    expect(headers(emptyAnswer(405, { "Cache-Control": "private, no-cache" }))).toEqual({ "cache-control": "private, no-cache" });
  });
  it("another method is a 405 that names the one allowed", () => {
    const r = onlyMethod("POST", { "x-robots-tag": "noindex" })();
    expect([r.status, headers(r)]).toEqual([405, { allow: "POST", "cache-control": "no-store", "x-robots-tag": "noindex" }]);
  });
});
