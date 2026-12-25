/** Original or translation is decided in one place (`i18n/original.ts`) and a translation marked in one (`shared/translation.ts`). */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { pageWords } from "../src/i18n/original.js";
import { codeOf } from "../src/lib/first-screen-css.js";
import { foreignHtml, OPUS_MT_CREDIT, translatedHtml, translationOf, translationsNote, type MessageTranslation } from "../src/shared/translation.js";

const SRC = join(import.meta.dirname, "..", "src");
const done: MessageTranslation = { language: "en", machine: true, state: "done", text: "Lift out of service" };

describe("a publisher's text on a page", () => {
  it("German: its own words; else the finished translation into this language, or none", () => {
    expect(pageWords("de", "Aufzug", done)).toEqual({ by: "publisher", text: "Aufzug" });
    expect(pageWords("en", "Aufzug", done)).toEqual({ by: "translation", text: done.text });
    for (const t of [null, undefined, { ...done, state: "none" as const }, { ...done, language: "ru" }, { ...done, text: " " }]) expect(pageWords("en", "Aufzug", t)).toEqual({ by: "none", pending: false });
    expect(pageWords("en", "Aufzug", { ...done, state: "pending", text: null })).toEqual({ by: "none", pending: true });
  });
  it("a translation that says the original again is the publisher's own words, spaces aside", () => {
    expect(pageWords("en", "S 11  Köln", { ...done, text: "S 11 Köln" })).toEqual({ by: "publisher", text: "S 11  Köln" });
    expect(foreignHtml("en", { original: "S 11 <Köln>", translation: { ...done, text: "S 11 <Köln>" } })).toBe('<span lang="de">S 11 &lt;Köln&gt;</span>');
  });
  it("an answer's translation is read whole, and one of an unknown state is none", () => {
    expect(translationOf({ ...done, more: 1 })).toEqual(done);
    expect(translationOf({ state: "pending" })).toEqual({ state: "pending", language: "", machine: false, text: null });
    for (const v of [null, undefined, "done", [], {}, { state: "later" }]) expect(translationOf(v)).toBeNull();
  });
  it("a translation is said to be automatic, in the page's language; the note under it names the models only for the engine's", () => {
    expect(translatedHtml("en", "a &amp; b")).toBe(`<span class="entry__machine">${BLOCKS_COPY.en.entries.autoTranslation}</span>: <q lang="en">a &amp; b</q>`);
    expect(translatedHtml("ru", "x")).toContain('lang="ru"');
    expect(translationsNote("en", [null, done])).toContain(OPUS_MT_CREDIT);
    expect(translationsNote("en", [{ ...done, machine: false }])).toBe(BLOCKS_COPY.en.entries.translatedNote);
    for (const list of [[], [null, undefined], [{ ...done, state: "pending" as const }], [{ ...done, text: "" }]]) expect(translationsNote("en", list)).toBeNull();
    expect(translationsNote("de", [done])).toBeNull();
  });
  it("no other module writes the mark, the note or the models' credit, or reads a translation's state", () => {
    const own = [join("shared", "translation.ts"), join("i18n", "original.ts")];
    const writes = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(?:ts|astro)$/u.test(f) && !own.includes(f) && !f.includes("generated"))
      .filter((f) => /\.(?:autoTranslation|translatedNote)\b|Opus-MT|\["state"\] [!=]== "done"/u.test(codeOf(readFileSync(join(SRC, f), "utf8"))));
    expect(writes).toEqual([]);
  });
});
