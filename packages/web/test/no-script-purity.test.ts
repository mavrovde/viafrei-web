/**
 * The no-script sentences of the languages written in Cyrillic or Greek never print a Latin word the language-purity check
 * refuses (#449): "JavaScript" is not on that check's allow-list, so those languages say "scripts" in their own script
 * (the fuel card's `tile.fuel.noScript` and `place.laterNoScript` did from the start). The purity check reads `<noscript>`
 * and hidden text too, so a sentence that no checked page renders today turns the release red the day a fixture renders it.
 *
 * This walks every copy key (the blocks' copy and the UI strings) that ends in noScript/NoScript, or whose German or
 * English value names JavaScript, in every such language, and judges the text with the check's own `judge`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CYRILLIC_LANGS, HTML_LANG, judge } from "../e2e/language-purity.js";

type Tree = { readonly [k: string]: Tree | string };
const load = (dir: string, lang: string): Tree => JSON.parse(readFileSync(fileURLToPath(new URL(`../src/${dir}/${lang}.json`, import.meta.url)), "utf8")) as Tree;

function leaves(t: Tree, path: string[] = []): [string, string][] {
  return Object.entries(t).flatMap(([k, v]) => (typeof v === "string" ? [[[...path, k].join("."), v] as [string, string]] : leaves(v, [...path, k])));
}

const DIRS = ["blocks/copy", "i18n"] as const;

/** The key paths of one tree that a no-script sentence lives at: by name, or because the German or English text names JavaScript. */
function noScriptKeys(dir: string): string[] {
  const named = new Set<string>();
  for (const lang of ["de", "en"]) for (const [p, v] of leaves(load(dir, lang))) if (/noscript$/iu.test(p.split(".").at(-1) ?? "") || /javascript/iu.test(v)) named.add(p);
  return [...named].sort();
}

describe("the no-script sentences in Cyrillic and Greek", () => {
  it("the walk finds the sentences it is about (a sweep of nothing agrees with anything)", () => {
    const all = DIRS.flatMap((d) => noScriptKeys(d).map((k) => `${d}:${k}`));
    for (const k of ["blocks/copy:place.laterNoScript", "blocks/copy:sid.noScript", "blocks/copy:energy.noScript", "i18n:fuelPage.hereNoScript"]) expect(all, k).toContain(k);
  });

  for (const lang of CYRILLIC_LANGS) {
    it(`${lang}: no sentence prints a Latin word the purity check refuses`, () => {
      const found: string[] = [];
      for (const dir of DIRS) {
        const mine = new Map(leaves(load(dir, lang)));
        for (const key of noScriptKeys(dir)) {
          const text = mine.get(key);
          if (text === undefined) continue;
          const f = judge(lang, { pageLang: HTML_LANG[lang] ?? lang, texts: [{ where: `${dir}:${key}`, text }], names: [], otherLang: [] }, []).filter((x) => x.why.startsWith("the Latin-script word"));
          for (const x of f) found.push(`${x.where}: ${x.why}`);
        }
      }
      expect(found).toEqual([]);
    });
  }
});
