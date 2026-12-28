/**
 * A recorded answer is asked again and again, and its numbers change with it: a
 * noun or verb fixed beside a number ("82 сообщений", "Obowiązuje 82") is right
 * for one count only. So every count in the recorded cards and the home's
 * answers either carries a plural form for each category of its language, or
 * stands in the neutral shape no count can break: "Label: 82", "(82)",
 * "Label: 7 of 8".
 */
import { describe, expect, it } from "vitest";
import { catalogue } from "../src/i18n/index.js";
import { TAGS } from "../src/lib/dates.js";
import { LIVE_LANGS } from "../src/site/pages.js";

/** The slots that count things; the others are measures, dates, times and names. */
const COUNTS = "all|busy|closures|count|docks|f1|f2|free|late|more|n|out|rebuild|skipped|t1|t2|total|trips|used|working|works";
/** In these the slots t1 and t2 are times, not numbers of places. */
const TIMES = /^day\.moments\.(?!parking\.)/;
/** "7 of 8" in the 22 languages. */
const OF = "of|von|af|van|van de|sur|de|su|από|από τους|από τα|от|из|із|з|z|zo|od|од|iš|no|din|\\/";
const BLOCK = /\{(\w+),\s*plural,((?:[^{}]|\{[^{}]*\})*)\}/g;
/** Turkish and Hungarian keep the noun after a number in the singular, whatever the number. */
const ONE_FORM = new Set(["tr", "hu"]);

/** The categories a whole number can reach ("many" of French or Czech needs a million or a fraction). */
const categories = (lang: keyof typeof TAGS): Set<string> => {
  const rules = new Intl.PluralRules(TAGS[lang]);
  return new Set(Array.from({ length: 1001 }, (_, n) => rules.select(n)));
};

/** The counts of one text that a different number would break. */
function fixedForms(lang: keyof typeof TAGS, key: string, text: string): string[] {
  const need = categories(lang);
  const covered = new Set<string>();
  const bad: string[] = [];
  for (const [, name = "", body = ""] of text.matchAll(BLOCK)) {
    const has = new Set([...body.matchAll(/(\w+)\s*\{/g)].map((m) => m[1]));
    if ([...need].every((c) => has.has(c))) covered.add(name);
    else bad.push(`${name}: a category is missing`);
  }
  if (ONE_FORM.has(lang)) return bad;
  for (const m of text.matchAll(new RegExp(`\\{(${COUNTS})\\}`, "g"))) {
    const name = m[1] ?? "";
    if (covered.has(name) || (/^t\d$/.test(name) && TIMES.test(key))) continue;
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + m[0].length);
    const neutral = /^\s*(?:[,;.:)·—–]|$)/u.test(after) || new RegExp(`^ (?:${OF}) [{\\d]`, "u").test(after.replace(/\s/gu, " "));
    // "7 of 8 lifts": the noun belongs to the whole group, which is more than one — enough where
    // a language has only singular and plural, not where 21, 22 and 25 differ
    const group = need.size <= 2 && new RegExp(`\\} (?:${OF}) $`, "u").test(before.replace(/\s/gu, " "));
    if (!neutral && !group) bad.push(`${name}: "${m[0]}${after.slice(0, 25)}"`);
  }
  return bad;
}

describe("a number in a recorded answer never stands beside a fixed form", () => {
  for (const lang of LIVE_LANGS) {
    it(`${lang}: every count has its plural forms or the neutral shape`, () => {
      const texts = Object.entries(catalogue(lang)).filter(([k]) => /^(day\.moments|connectPage\.live)\..*\.a(\d(more)?)?$/.test(k));
      expect(texts.length).toBeGreaterThan(40);
      expect(texts.flatMap(([k, v]) => fixedForms(lang, k, v).map((b) => `${k} ${b}`))).toEqual([]);
    });
  }

  it("tr: no ending hangs on a value (saat 04:06'de is right for one time only)", () => {
    const texts = Object.entries(catalogue("tr")).filter(([k]) => /^(day\.moments|connectPage\.live)\./.test(k));
    expect(texts.filter(([, v]) => /\}['’]\p{L}/u.test(v)).map(([k]) => k)).toEqual([]);
  });

  it("the check sees the forms it is for", () => {
    expect(fixedForms("ru", "x", "Сейчас действуют {count} сообщений.")).toHaveLength(1);
    expect(fixedForms("ru", "x", "Работают {working} из {total} лифтов.")).toHaveLength(1);
    expect(fixedForms("pl", "x", "{n, plural, one {# kurs} other {# kursu}}")).toHaveLength(1);
    expect(fixedForms("en", "x", "{count} alerts are in force")).toHaveLength(1);
    expect(fixedForms("ru", "x", "Сообщений: {count}; свободно мест: {free} из {total}.")).toEqual([]);
    expect(fixedForms("en", "x", "{working} of {total} lifts in service")).toEqual([]);
  });
});
