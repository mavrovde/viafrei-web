/**
 * The blocks' words in all 22 languages (viafrei-web#13, `src/blocks/copy.ts`): every catalogue, in every section,
 * holds English's keys, each string non-empty and with exactly English's placeholders, each list as long as
 * English's, and each counted word with the plural forms its language's rules select for a whole number. The
 * exceptions are declared below, each with its reason; an exception that no longer holds fails too.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY, plural, type Plural } from "../src/blocks/copy.js";
import { TAGS } from "../src/lib/dates.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const FORMS = new Set(["zero", "one", "two", "few", "many", "other"]);
const isPlural = (v: unknown): v is Plural =>
  v !== null && typeof v === "object" && !Array.isArray(v) && "other" in v && Object.keys(v).every((k) => FORMS.has(k));

/** Every leaf by its dotted key; a plural word is one leaf, a list one leaf. */
function leaves(o: unknown, at = "", out = new Map<string, unknown>()): Map<string, unknown> {
  if (o !== null && typeof o === "object" && !Array.isArray(o) && !isPlural(o)) {
    for (const [k, v] of Object.entries(o)) leaves(v, at === "" ? k : `${at}.${k}`, out);
  } else out.set(at, o);
  return out;
}
const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
const stringsOf = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(stringsOf) : isPlural(v) ? Object.values(v) : []);

/**
 * Placeholder exceptions, by key and language: none since the heads specification of 2026-12-22 retired the German-only
 * `mw.seo.endsLands` (every language's motorway head is `heads.autobahn`, with the same holes).
 */
const HOLES_DIFFER: Readonly<Record<string, readonly Lang[]>> = {};
/**
 * Empty-value exceptions. `state.alert.germanOnly` and `news.germanOnly` say "the publisher's own words are on the
 * German page"; on the German page that sentence has nothing to say, so German's is empty and the pages
 * (`state-page.ts`, `news-traffic.ts`, the stops card's alerts in `place-alerts.ts`) print nothing for an empty one.
 * `oriental` as a kitchen is empty where the language's word means the Middle East alone: it is then left out.
 */
const EMPTY_OK: Readonly<Record<string, readonly Lang[]>> = { "state.alert.germanOnly": ["de"], "news.germanOnly": ["de"], "road.germanOnly": ["de"], "place.stations.germanOnly": ["de"], "facts.word.cuisine.oriental": ["bg", "el", "en", "tr"] };
/**
 * Empty list places, in every language. `mw.roadWeather.cls` is read by the issuer's road-condition class, which
 * the contract numbers 1 to 6 (`RoadForecastHour.roadCondition`, minimum 1): place 0 is never read and is empty.
 */
const EMPTY_PLACES: Readonly<Record<string, readonly number[]>> = { "mw.roadWeather.cls": [0] };

/**
 * The forms a language's rules select for a count: the whole numbers 0 to 1000 (the counts the blocks show; a
 * form reached only past that, as French's `many` at a million, falls back to `other`, which `plural` does).
 * Every one of them must be written; a word may also carry a form its language has for a fraction (Lithuanian,
 * Czech and Slovak `many`), never a form its language does not have.
 */
function wholeForms(lang: Lang): Set<string> {
  const rules = new Intl.PluralRules(TAGS[lang]);
  const out = new Set<string>(["other"]);
  for (let n = 0; n <= 1000; n += 1) out.add(rules.select(n));
  return out;
}

const EN = leaves(BLOCKS_COPY.en);

describe("the blocks copy", () => {
  it("Ukrainian writes one apostrophe, ’, in every catalogue of the site", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("uk.json"));
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) expect(readFileSync(join(SRC, f), "utf8").match(/\p{Script=Cyrillic}+['ʼ]\p{Script=Cyrillic}+/gu) ?? [], f).toEqual([]);
    const words = [...leaves(BLOCKS_COPY.uk).values()].flatMap(stringsOf);
    expect(words.filter((x) => /\p{Script=Cyrillic}['ʼ]\p{Script=Cyrillic}/u.test(x))).toEqual([]);
  });
  it("has a catalogue for every live language", () => {
    expect(Object.keys(BLOCKS_COPY).sort()).toEqual([...LIVE_LANGS].sort());
    expect(LIVE_LANGS.length).toBe(22);
    expect(EN.size).toBeGreaterThan(300);
  });

  it.each([...LIVE_LANGS])("%s holds English's keys, in every section", (lang: Lang) => {
    expect([...leaves(BLOCKS_COPY[lang]).keys()].sort()).toEqual([...EN.keys()].sort());
  });

  it.each([...LIVE_LANGS])("%s: each value has English's shape and placeholders, and none is empty unless declared", (lang: Lang) => {
    const own = leaves(BLOCKS_COPY[lang]);
    for (const [k, en] of EN) {
      const v = own.get(k);
      expect(Array.isArray(v), `${lang} ${k}`).toBe(Array.isArray(en));
      expect(isPlural(v), `${lang} ${k}`).toBe(isPlural(en));
      if (Array.isArray(en)) expect((v as unknown[]).length, `${lang} ${k}`).toBe(en.length);
      const differs = HOLES_DIFFER[k]?.includes(lang) === true;
      const want = [...new Set(stringsOf(en).flatMap(holes))].sort();
      if (Array.isArray(en)) {
        (v as unknown[]).forEach((x, i) => expect(x === "", `${lang} ${k}[${String(i)}]`).toBe(EMPTY_PLACES[k]?.includes(i) === true));
      }
      for (const s of stringsOf(v)) {
        if (!(EMPTY_OK[k]?.includes(lang) === true) && !Array.isArray(en)) expect(s.trim(), `${lang} ${k}`).not.toBe("");
        if (!differs && !isPlural(en)) expect(holes(s), `${lang} ${k}`).toEqual(holes(stringsOf(en)[0] ?? ""));
        if (!differs && isPlural(en)) expect([...new Set(holes(s))], `${lang} ${k}`).toEqual(want);
      }
    }
  });

  it("each declared exception still holds, and holds only where declared", () => {
    for (const [k, langs] of Object.entries(HOLES_DIFFER)) {
      const en = holes(String(EN.get(k)));
      for (const lang of LIVE_LANGS) {
        const own = holes(String(leaves(BLOCKS_COPY[lang]).get(k)));
        expect(own.join() !== en.join(), `${lang} ${k}`).toBe(langs.includes(lang));
      }
    }
    for (const [k, langs] of Object.entries(EMPTY_OK)) {
      for (const lang of LIVE_LANGS) expect(String(leaves(BLOCKS_COPY[lang]).get(k)) === "", `${lang} ${k}`).toBe(langs.includes(lang));
    }
  });

  it.each([...LIVE_LANGS])("%s: every counted word has exactly the plural forms its language selects for a whole number", (lang: Lang) => {
    const forms = [...wholeForms(lang)].sort();
    const all = new Set<string>(new Intl.PluralRules(TAGS[lang]).resolvedOptions().pluralCategories);
    const words = [...leaves(BLOCKS_COPY[lang])].filter(([, v]) => isPlural(v));
    expect(words.length).toBeGreaterThan(0);
    for (const [k, v] of words) {
      const own = Object.keys(v as Plural);
      expect(forms.filter((f) => !own.includes(f)), `${lang} ${k}: forms missing`).toEqual([]);
      expect(own.filter((f) => !all.has(f)), `${lang} ${k}: forms the language has not`).toEqual([]);
      for (const s of Object.values(v as Plural)) expect(s, `${lang} ${k}`).toContain("{n}");
    }
    // and plural() reaches each form with its own number
    const [k0, w0] = words[0] as [string, Plural];
    for (const n of [0, 1, 2, 3, 5, 11, 21, 22, 101]) expect(plural(lang, w0, n), `${lang} ${k0} ${n}`).toContain(String(n));
  });
  it("a form the word does not have is said in the one every word has", () => {
    expect(new Intl.PluralRules("fr").select(1_000_000)).toBe("many");
    expect(plural("fr", { one: "{n} mot", other: "{n} mots" }, 1_000_000)).toBe("1000000 mots");
  });
});
