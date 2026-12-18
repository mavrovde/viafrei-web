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
