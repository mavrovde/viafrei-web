/**
 * No text of a page is written in the code (#335): the words are in the language files, one file per language, so a
 * text exists in every language or the build says which one lacks it.
 *
 * Four forms of an inline text are refused: a table of languages, a choice between two texts by the page's language
 * (one word is a text too, and so is each text of a list), a German sentence in a string, and words between tags. What may stand in the code is named below with its
 * reason. The second half holds the question "original or translation" to its one function (`i18n/original.ts`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { LIVE_LANGS } from "../src/site/pages.js";

const SRC = fileURLToPath(new URL("../src", import.meta.url));

/** Files that are text by their nature, or data of names. */
const TEXT_FILES: Readonly<Record<string, string>> = {
  "generated/": "written by a script",
  "site/terms.ts": "the terms of use, a legal text with its own review",
  "components/Legal": "legal texts with their own review",
  "overload/copy.ts": "the busy page, sent before anything else is loaded",
  "site/discovery.ts": "files for machines, English and German by design",
  "site/not-covered.ts": "a list for machines, English",
  "blocks/motorway-ends.ts": "names of towns and junctions",
  "lib/settings.ts": "what each setting does, for who runs the site",
};
/** A string that is no text of ours: `<file> <start of the string>`, and why it stays. */
const KEPT: Readonly<Record<string, string>> = {
  "blocks/charging-filter-bar.ts HPC": "an abbreviation, the same in every language",
  "blocks/entry.ts CC BY 4.0": "a licence's name",
  "blocks/live-map.ts , CC BY 4.0, bearbeitet": "a credit line, word for word",
  "blocks/map-context.ts km": "the unit's sign on the map's scale",
  "blocks/motorway-search.ts tr: rast": "a short form a visitor types for a rest area, no language",
  "lib/geoip-credit.ts IP Geolocation by DB-IP": "a credit line, word for word",
  "lib/geoip-credit.ts CC BY 4.0": "a licence's name",
  "blocks/place-fuel.ts Hinweis zu den Kraftstoffpreisdaten": "a legal note, word for word in German",
  "blocks/motorway-strategies.ts Niedersächsische Landesbehörde": "a publisher's name",
  "blocks/place-cards.ts de: Erforderlich: die grüne Plakette": "the zone sentence of the German page",
  "blocks/place-cards.ts Erforderlich: die grüne Plakette": "the same",
  "blocks/place-cards.ts en: Required: the green plaque": "the zone sentence of the English page",
  "blocks/place-cards.ts laut Stadt": "introduces a German quotation",
  "blocks/road-context.ts Regel laut Herausgeber": "introduces a German quotation",
  "blocks/road-context.ts laut Herausgeber": "introduces a German quotation",
  "components/MotorwayPlace.astro IP Geolocation by DB-IP": "a credit line, word for word",
  "components/MotorwayPlace.astro CC BY 4.0": "a licence's name",
  "components/PlaceBlock.astro IP Geolocation by DB-IP": "a credit line, word for word",
  "components/PlaceBlock.astro CC BY 4.0": "a licence's name",
  "layouts/ConnectPage.astro npmjs.com/package/viafrei": "an address",
  "lib/identity.ts die Landesdatenschutzbehörde": "stands in the German legal text until the deployment names the authority",
  "lib/identity.ts Anschrift wird ergänzt": "stands in the German legal text until the deployment names the address",
  "site/examples.ts Platz der Deutschen Einheit 1": "an address",
};
const GERMAN = /(?:^|[^\p{L}])(?:und|der|die|das|den|dem|nicht|keine?|wird|werden|vom?|für|mit|bei|laut|gerade|nach|seit|noch|Quelle|Hinweis|Achtung|Stand)(?=[^\p{L}]|$)/u;

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(?:ts|astro)$/u.test(name)) out.push(p);
  }
  return out;
}
/** A word at least, the site's own name aside. */
const WORD = /\p{L}{2,}/u;
const isWord = (s: string): boolean => WORD.test(s.replace(/\bviafrei\b/giu, ""));
const LANGS: ReadonlySet<string> = new Set(LIVE_LANGS);
/** What a language table or a choice by language may hold: a language's code, a locale, a path or an address. */
const isCode = (s: string): boolean => LANGS.has(s) || /^[a-z]{2}(?:[-_][A-Z][A-Za-z]+)+(?:-u(?:-\w+)+)?$/u.test(s) || /^(?:https?:\/)?\/\S*$/u.test(s) || /^ lang="[a-z]{2}"$/u.test(s) || !isWord(s.replace(/<[^>]*>/gu, " "));
/** A script, a style or a pattern in a string: its words are code. */
const SCRIPT = /=>|[;{}]\s*(?:\n|for\b|var\b)|\b(?:var|const|function) |\\p\{|\[\^|\)\(\w+\);|\{[\w-]+:/u;

/** The texts an expression holds: itself, or each text of a list, of a choice or in brackets. */
function textsOf(n: ts.Expression): string[] {
  if (ts.isStringLiteralLike(n)) return isCode(n.text) ? [] : [n.text];
  if (ts.isArrayLiteralExpression(n)) return n.elements.flatMap(textsOf);
  if (ts.isConditionalExpression(n)) return [...textsOf(n.whenTrue), ...textsOf(n.whenFalse)];
  if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n)) return textsOf(n.expression);
  return [];
}
/** The words between the tags of a piece of markup, whose first or last tag may be cut by a value put in. */
function betweenTags(markup: string): string[] {
  if (!/<\/?[a-z][^<]*>/u.test(markup)) return [];
  return markup
    .replace(/^[^<>]*"[^<>]*>/u, "")
    .replace(/<[^>]*$/u, "")
    .split(/<[^>]*>/u)
    .map((t) => t.replace(/&#?\w+;/gu, " ").trim())
    .filter(isWord);
}

/** The inline texts of one TypeScript source, each `<form>: <start of the text>`. */
export function inlineTexts(code: string): string[] {
  const found: string[] = [];
  const at = (form: string, s: string): void => void found.push(`${form}${s.slice(0, 60)}`);
  const walk = (n: ts.Node): void => {
    if (ts.isPropertyAssignment(n) && LANGS.has(n.name.getText().replace(/["']/gu, ""))) for (const t of textsOf(n.initializer)) at(`${n.name.getText()}: `, t);
    else if (ts.isConditionalExpression(n) && /\blang\b/u.test(n.condition.getText())) for (const t of textsOf(n)) at("", t);
    else if ((ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) && !SCRIPT.test(n.text)) {
      for (const t of betweenTags(n.text)) at("", t);
      const words = n.text.replace(/<[^>]*>/gu, " ").trim();
      if (words.includes(" ") && GERMAN.test(words)) at("", words);
    }
    ts.forEachChild(n, walk);
  };
  walk(ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true));
  return [...new Set(found)];
}
/** What stands between two tags of a template and is the template's own code: a condition, a choice. */
const TEMPLATE_CODE = /=|&&|^[:()!]/u;
/** An Astro file's script and the plain words of its template. */
function astroParts(code: string): { readonly script: string; readonly words: readonly string[] } {
  const script = /^---\n([\s\S]*?)\n---/u.exec(code);
  const body = code.slice(script?.[0].length ?? 0).replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|\{\/\*[\s\S]*?\*\/\}/gu, "");
  return { script: script?.[1] ?? "", words: [...body.matchAll(/>([^<>{}]+)</gu)].map((m) => (m[1] ?? "").trim()).filter((t) => isWord(t) && !TEMPLATE_CODE.test(t)) };
}
const sources = files(SRC).map((p) => ({ file: relative(SRC, p), code: readFileSync(p, "utf8") }));

describe("the texts are in the language files", () => {
  it("finds the forms it refuses, and leaves codes, names and scripts alone", () => {
    expect(inlineTexts('const T = { de: "Noch keine Daten", en: "No data yet" };')).toEqual(["de: Noch keine Daten", "Noch keine Daten", "en: No data yet"]);
    expect(inlineTexts('const a = lang === "de" ? "gerade eben" : "just now";')).toEqual(["gerade eben", "just now"]);
    // one word, a list, and words between tags are texts too
    expect(inlineTexts('const T = { de: "Stau", en: "Jam" };')).toEqual(["de: Stau", "en: Jam"]);
    expect(inlineTexts('const a = lang === "en" ? "Closed" : "Gesperrt";')).toEqual(["Closed", "Gesperrt"]);
    expect(inlineTexts('const a = "<p>No data available right now</p>";')).toEqual(["No data available right now"]);
    expect(inlineTexts('const T = { de: ["Keine Daten", "Noch Fragen"], en: ["No data", "More questions"] };')).toEqual(["de: Keine Daten", "de: Noch Fragen", "en: No data", "en: More questions"]);
    expect(inlineTexts('const a = `<p class="${c}">No data</p>${b}<b>now`;')).toEqual(["No data", "now"]);
    expect(inlineTexts('const a = lang === "de" ? ["Heute"] : ["Today"];')).toEqual(["Heute", "Today"]);
    expect(inlineTexts("const a = `<p>Stand ${t} laut Stadt</p>`;")).toEqual(["Stand", "laut Stadt"]);
    expect(inlineTexts('const a = { de: "de-DE", sr: "sr-Cyrl-RS", en: "en" }; const b = lang === "de" ? "/a" : "/b"; const c = "München-Schwabing"; const d = "var der = 1; for (;;) {}";')).toEqual([]);
    expect(astroParts("---\nconst a = 1;\n---\n<p>Read more here</p><b>{t}</b>").words).toEqual(["Read more here"]);
    expect(astroParts("<p>Closed</p>{a === b ? <i>{t}</i> : <b>{t}</b>}").words).toEqual(["Closed"]);
  });

  it("no file writes a text of its own", () => {
    expect(sources.length).toBeGreaterThan(200);
    const seen = new Set<string>();
    const wrong = sources.flatMap(({ file, code }) => {
      if (Object.keys(TEXT_FILES).some((f) => file.startsWith(f))) return [];
      const { script, words } = file.endsWith(".astro") ? astroParts(code) : { script: code, words: [] };
      return [...inlineTexts(script), ...words].map((s) => `${file} ${s}`).filter((s) => {
        const kept = Object.keys(KEPT).find((k) => s.startsWith(k));
        if (kept !== undefined) seen.add(kept);
        return kept === undefined;
      });
    });
    expect(wrong, "move the text into the language files, or name it in KEPT with the reason").toEqual([]);
    expect(Object.keys(KEPT).filter((k) => !seen.has(k)), "no longer in the code").toEqual([]);
  });
});

/** Where, and how often, a page's language may be compared with German: facts of the language, not "original or translation". */
const LANGUAGE_FACTS: Readonly<Record<string, readonly [times: number, why: string]>> = {
  "api/client.ts": [1, "the language the API is asked in"],
  "blocks/fuel-board.ts": [1, "a state's name: the API has the German and the English one"],
  "blocks/heads.ts": [2, "German nouns in a German page's title"],
  "blocks/live-map.ts": [1, "the map's words are the German catalogue with the page's own over it"],
  "blocks/place-cards.ts": [5, "the low-emission zone, whose German and English pages print the zone list's own sentence"],
  "blocks/place-lorry.ts": [1, "a date inside a source's condition"],
  "home/tiles-render.ts": [3, "a licence note that exists in German and English"],
  "layouts/Legal.astro": [1, "the German legal text is the binding one"],
  "lib/sid.ts": [2, "the terms' address, and the language of a note"],
  "pages/[lang]/datenschutz.astro": [1, "the German page has its own address"],
  "pages/[lang]/impressum.astro": [1, "the German page has its own address"],
  "pages/[lang]/terms.astro": [1, "the German page has its own address"],
  "site/source-entry.ts": [5, "a source's own texts, each in the language it is written in"],
  "site/terms.ts": [1, "the terms' own date"],
};

describe("original or translation is decided in one place", () => {
  it("no other line asks whether the page is the German one", () => {
    const asks = sources.flatMap(({ file, code }) => {
      const times = [...code.matchAll(/\blang (?:===|!==) "de"|"de" (?:===|!==) \w*\.?lang\b/gu)].length;
      return file === "i18n/original.ts" || times === 0 ? [] : [[file, times] as const];
    });
    const allowed = Object.entries(LANGUAGE_FACTS).map(([file, [times]]) => [file, times] as const);
    expect(Object.fromEntries(asks), "use showsOriginal or pageWords (i18n/original.ts)").toEqual(Object.fromEntries(allowed));
  });
});
