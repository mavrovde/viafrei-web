/**
 * viafrei-web#53: the agreement tests that assert something about a SOURCE module of the app
 * (`packages/digest/src/…/x.ts`, `packages/ingest/src/…`) read the facts recorded from it in
 * `fixtures/app-facts.json`, never the app or its image. `appSource(rel)` is that module's recorded excerpts, one
 * per line, so a test's `toContain` and its line-anchored `toMatch` read them as they read the module; any other
 * path is `undefined` and the test reads its own file. A module no fact was recorded from is an error, so a new
 * read cannot pass on an empty text.
 */
import { readFileSync } from "node:fs";

export type AppFacts = {
  readonly sha256: string;
  readonly compiled: string;
  readonly contains: readonly string[];
  readonly within?: Readonly<Record<string, readonly string[]>>;
  readonly absent?: readonly string[];
};
export type AppFactsFile = { readonly app: string; readonly recorded: string; readonly files: Readonly<Record<string, AppFacts>> };

const SOURCE = /^(?:\.\.\/)*(packages\/(?:digest|ingest)\/src\/.+\.ts)$/u;

export const APP_FACTS: AppFactsFile = JSON.parse(readFileSync(new URL("./fixtures/app-facts.json", import.meta.url), "utf8")) as AppFactsFile;

/** The recorded facts of an app source module, or `undefined` for a path of any other package. */
export function appFacts(rel: string): AppFacts | undefined {
  const m = SOURCE.exec(rel);
  if (m === null) return undefined;
  const facts = APP_FACTS.files[m[1]!];
  if (facts === undefined) throw new Error(`no facts recorded from ${m[1]!} (fixtures/app-facts.json; scripts/record-app-facts.ts)`);
  return facts;
}

/** An app source module's recorded excerpts, one per line, or `undefined` for a path of any other package. */
export function appSource(rel: string): string | undefined {
  const facts = appFacts(rel);
  return facts === undefined ? undefined : facts.contains.join("\n");
}

/**
 * The retired digest's 22 catalogues (`presentation/l10n/<lang>.ts`), by language: the facts recorded from each are
 * the fuel words and the place map's caption the tests hold the site to.
 */
export const L10N_PACKS: Readonly<Record<string, string>> = {
  bg: "packages/digest/src/presentation/l10n/bg.ts",
  cs: "packages/digest/src/presentation/l10n/cs.ts",
  da: "packages/digest/src/presentation/l10n/da.ts",
  de: "packages/digest/src/presentation/l10n/de.ts",
  el: "packages/digest/src/presentation/l10n/el.ts",
  en: "packages/digest/src/presentation/l10n/en.ts",
  es: "packages/digest/src/presentation/l10n/es.ts",
  fr: "packages/digest/src/presentation/l10n/fr.ts",
  hr: "packages/digest/src/presentation/l10n/hr.ts",
  hu: "packages/digest/src/presentation/l10n/hu.ts",
  it: "packages/digest/src/presentation/l10n/it.ts",
  lt: "packages/digest/src/presentation/l10n/lt.ts",
  lv: "packages/digest/src/presentation/l10n/lv.ts",
  nl: "packages/digest/src/presentation/l10n/nl.ts",
  pl: "packages/digest/src/presentation/l10n/pl.ts",
  pt: "packages/digest/src/presentation/l10n/pt.ts",
  ro: "packages/digest/src/presentation/l10n/ro.ts",
  ru: "packages/digest/src/presentation/l10n/ru.ts",
  sk: "packages/digest/src/presentation/l10n/sk.ts",
  sr: "packages/digest/src/presentation/l10n/sr.ts",
  tr: "packages/digest/src/presentation/l10n/tr.ts",
  uk: "packages/digest/src/presentation/l10n/uk.ts",
};

/**
 * A compiled file of the retired app that a SKIPPED test (`cross-repo`, docs/moved-from-viafrei.md) read whole: that
 * text is not in this repository and is never recorded (it is the app's code), so the read throws. The test stays,
 * skipped, as the record of what was checked on the other side.
 */
export function retiredAppFile(path: string): string {
  throw new Error(`${path} is the retired app's compiled code, which this repository does not hold: the test that reads it is cross-repo and skipped`);
}
