/**
 * The language each read is asked in: the page's own for every operation the contract answers in the 22 site languages
 * with translations in it, German or English for the rest. `WEB_API_OWN_LANGUAGE` at 0 keeps the operations of `OWN_LANGUAGE_PATHS` at the two.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apiLangFor, API_GET_OPERATIONS, MESSAGE_TEXT_PATHS, OWN_LANGUAGE_PATHS } from "../src/api/client.js";
import { readSettings, SETTINGS } from "../src/lib/settings.js";
import { LIVE_LANGS } from "../src/site/pages.js";

type Param = { readonly $ref?: string; readonly name?: string; readonly schema?: { readonly $ref?: string; readonly enum?: readonly string[] } };
type Contract = {
  readonly paths: Readonly<Record<string, { readonly get?: { readonly parameters?: readonly Param[] } }>>;
  readonly components: { readonly parameters: Readonly<Record<string, Param>>; readonly schemas: Readonly<Record<string, { readonly enum?: readonly string[] }>> };
};
const contract = JSON.parse(readFileSync(new URL("./fixtures/api-openapi.json", import.meta.url), "utf8")) as Contract;
const last = (ref: string): string => ref.split("/").pop() ?? "";
/** The languages the contract lets a GET be asked in; none for an operation without `lang`. */
function languagesOf(path: string): readonly string[] {
  const params = (contract.paths[path]?.get?.parameters ?? []).map((p) => (p.$ref === undefined ? p : contract.components.parameters[last(p.$ref)]));
  const schema = params.find((p) => p?.name === "lang")?.schema;
  return (schema?.$ref === undefined ? schema?.enum : contract.components.schemas[last(schema.$ref)]?.enum) ?? [];
}

/** Whether an answer of `path` can carry a translation: a field so named in its schema, followed through its references. */
function carriesTranslation(path: string): boolean {
  const seen = new Set<string>();
  const walk = (n: unknown): boolean => {
    if (typeof n !== "object" || n === null) return false;
    return Object.entries(n).some(([k, v]) => {
      if (k === "$ref" && typeof v === "string") {
        if (seen.has(v)) return false;
        seen.add(v);
        return walk(v.split("/").slice(1).reduce<unknown>((o, part) => (o as Record<string, unknown>)[part], contract));
      }
      if (k === "properties" && Object.keys(v as object).some((name) => /translations?$/iu.test(name))) return true;
      return walk(v);
    });
  };
  return walk((contract.paths[path]?.get as { responses?: Record<string, unknown> } | undefined)?.responses?.["200"]);
}

/** Operations of that kind the site does not ask. One it starts to ask belongs in `OWN_LANGUAGE_PATHS`. */
const NOT_ASKED = ["/v1/lorry-rules", "/v1/motorways/{road}/plans", "/v1/road-context", "/v1/road-situations/{situationId}"];

describe("the language a read is asked in", () => {
  it("the two lists are the contract's operations that take every site language and carry translations, none missing and none too many", () => {
    const takesEvery = Object.keys(contract.paths).filter((p) => LIVE_LANGS.every((l) => languagesOf(p).includes(l)));
    const every = takesEvery.filter(carriesTranslation);
    expect(takesEvery.filter((p) => !every.includes(p))).toEqual(["/v1/motorways/{road}/parking-options"]);
    expect(every.length).toBeGreaterThan(15);
    expect([...MESSAGE_TEXT_PATHS, ...OWN_LANGUAGE_PATHS, ...NOT_ASKED].sort()).toEqual(every.sort());
  });
  it.each(LIVE_LANGS)("%s: never a language the operation does not take", (lang) => {
    for (const path of Object.keys(API_GET_OPERATIONS)) {
      const takes = languagesOf(path);
      if (takes.length > 0) for (const own of [true, false]) expect(takes, path).toContain(apiLangFor(path, lang, own));
    }
  });
  it("on: the page's own; off: German for German, English for the others, message texts still the page's own", () => {
    expect(apiLangFor("/v1/stop-boards", "ru")).toBe(SETTINGS.apiOwnLanguage === 1 ? "ru" : "en");
    for (const p of OWN_LANGUAGE_PATHS) expect([apiLangFor(p, "de", false), apiLangFor(p, "ru", false), apiLangFor(p, "ru", true)], p).toEqual(["de", "en", "ru"]);
    for (const p of MESSAGE_TEXT_PATHS) expect(apiLangFor(p, "ru", false), p).toBe("ru");
  });
  it("the setting is 0 or 1, 0 where it is not set", () => {
    expect(readSettings({}).apiOwnLanguage).toBe(1);
    expect(readSettings({ WEB_API_OWN_LANGUAGE: "0" }).apiOwnLanguage).toBe(0);
    expect(() => readSettings({ WEB_API_OWN_LANGUAGE: "2" })).toThrow(/WEB_API_OWN_LANGUAGE/u);
  });
});
