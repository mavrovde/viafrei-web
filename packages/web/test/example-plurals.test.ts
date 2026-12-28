/**
 * A recorded answer is asked again and again, and its numbers change with it: a
 * noun or verb fixed beside a number ("82 сообщений", "Obowiązuje 82") is right
 * for one count only. So every count in the recorded cards and the home's
 * answers either carries a plural form for each category of its language, or
 * stands in the neutral shape no count can break: "Label: 82", "(82)",
 * "Label: 7 of 8". A verb belongs into the plural form with its noun: a word
 * straight before one is on the list of those read here and right for every
 * count. A count with a plural form is held to the neutral shape wherever else
 * its text names it.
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
/**
 * The words that stand straight before a plural form, each right for one and for many: conjunctions, adverbs and
 * prepositions, the road or the counted whole ("7 of 8 lifts {…}"), and three verbs with one form for both numbers
 * (cs "platí", da "springer", es "hay"). A new word is read by a person before it joins.
 */
const BEFORE = new Set(
  ("und dazu außerdem and plus ещё из сейчас и още това момента ще з зараз și încă din et comme y hay inoltre come en nog daarnaast og desuden der z ponadto toho od од iš no turklāt επιπλέον " +
    "a7 anlagen lifts facilities съоръжения notificadas comunicadas voorzieningen platí springer").split(" "),
);
/** Turkish and Hungarian keep the noun after a number in the singular, whatever the number. */
const ONE_FORM = new Set(["tr", "hu"]);

/** The categories a whole number can reach ("many" of French or Czech needs a million or a fraction). */
const categories = (lang: keyof typeof TAGS): Set<string> => {
  const rules = new Intl.PluralRules(TAGS[lang]);
  return new Set(Array.from({ length: 1001 }, (_, n) => rules.select(n)));
};

/** The bare uses of one count (`{n}`) that are not in the neutral shape. */
function bareForms(forms: number, key: string, text: string, name: string): string[] {
  if (/^t\d$/.test(name) && TIMES.test(key)) return [];
  return [...text.matchAll(new RegExp(`\\{${name}\\}`, "g"))].flatMap((m) => {
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + m[0].length);
    const neutral = /^\s*(?:[,;.:)·—–]|$)/u.test(after) || new RegExp(`^ (?:${OF}) [{\\d]`, "u").test(after.replace(/\s/gu, " "));
    // "7 of 8 lifts": the noun belongs to the whole group, which is more than one — enough where
    // a language has only singular and plural, not where 21, 22 and 25 differ
    const group = forms <= 2 && new RegExp(`\\} (?:${OF}) $`, "u").test(before.replace(/\s/gu, " "));
    return neutral || group ? [] : [`${name}: "${m[0]}${after.slice(0, 25)}"`];
  });
}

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
  for (const m of text.matchAll(BLOCK)) {
    const word = /(\p{L}[\p{L}\p{N}]*)\s$/u.exec(text.slice(0, m.index))?.[1];
    if (word !== undefined && !BEFORE.has(word.toLowerCase())) bad.push(`${m[1] ?? ""}: "${word}" stands fixed before its forms`);
  }
  // a count with its forms, named once more outside them
  const outside = text.replace(BLOCK, "{}");
  for (const name of covered) bad.push(...bareForms(need.size, key, outside, name));
  const names = new Set([...text.matchAll(new RegExp(`\\{(${COUNTS})\\}`, "g"))].map((m) => m[1] ?? ""));
  for (const name of names) if (!covered.has(name)) bad.push(...bareForms(need.size, key, text, name));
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
    expect(fixedForms("pl", "x", "Obowiązuje {n, plural, one {# zakaz} few {# zakazy} many {# zakazów} other {# zakazu}}.")).toHaveLength(1);
    expect(fixedForms("en", "x", "On the A7 there are {n, plural, one {# closure} other {# closures}}.")).toHaveLength(1);
    expect(fixedForms("en", "x", "{n, plural, one {# closure} other {# closures}}; {n} closures in all")).toHaveLength(1);
    expect(fixedForms("en", "x", "{n, plural, one {# closure} other {# closures}}, {n} of {total}")).toEqual([]);
    expect(fixedForms("ru", "x", "Сообщений: {count}; свободно мест: {free} из {total}.")).toEqual([]);
    expect(fixedForms("en", "x", "{working} of {total} lifts in service")).toEqual([]);
  });
});
