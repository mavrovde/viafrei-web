/**
 * Every news entry in every language, judged as the browser's language check judges the page (`e2e/language-purity.ts`),
 * with the entry's own names marked as the page marks them: a new entry whose words keep a German name that is not in its
 * `names` is red here, before any browser opens a page.
 */
import { textOf } from "@viafrei/design";
import { describe, expect, it } from "vitest";
import { HTML_LANG, judge } from "../e2e/language-purity.js";
import { entriesFor, NEWS_ENTRIES } from "../src/news/entries.js";
import { withNames } from "../src/shared/with-names.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const MARKED = /<span translate="no">([^<]*)<\/span>/gu;

describe("the words of the news", () => {
  for (const lang of LIVE_LANGS.filter((l) => l !== "de")) {
    it(`${lang}: every entry speaks its language, its names marked`, () => {
      const entries = entriesFor(lang);
      expect(entries.length).toBeGreaterThan(50);
      const found = entries.flatMap((e) => {
        const html = [e.t.title, e.t.body, e.t.ask].map((x) => withNames(x, e.names ?? []));
        const names = html.flatMap((h) => [...h.matchAll(MARKED)].map((m) => textOf(m[1] ?? "")));
        const texts = html.map((h) => ({ where: e.id, text: textOf(h.replace(MARKED, " ")) }));
        return judge(lang, { pageLang: HTML_LANG[lang] ?? lang, texts, names, otherLang: [] }, []).map((f) => `${f.where}: ${f.why}`);
      });
      expect(found).toEqual([]);
    });
  }

  it("a name stands in the words of its entry in some language: a list keeps none that nothing needs", () => {
    for (const e of NEWS_ENTRIES) {
      const words = Object.values(e.text).map((t) => `${t.title} ${t.body} ${t.ask}`);
      for (const n of e.names ?? []) expect(words.some((w) => withNames(w, [n]).includes("<span")), `${e.id}: ${n}`).toBe(true);
    }
  });
});
