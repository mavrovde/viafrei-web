/**
 * #1064: prints the page's inline scripts minified into
 * `src/generated/inline-scripts.json` (read by `src/lib/inline-scripts.ts`).
 * Each source becomes ONE function expression of its configuration — the
 * island `placeIsland(w, cfg)`, whose modules are joined first (`bundled`), the motorway bar `function (C) { FILTER_JS }`,
 * the freshness ages `function (C) { AGES_JS }` — and the page calls it with
 * its JSON, so no value is ever minified into the text.
 *
 * The target is ES2020 (no `||=`), and ES2019 for the scripts that ran in such a
 * browser before they were modules (`target`): the page's browsers keep what they ran.
 *
 * Written by the drift test in the test runner, so the island's source is the
 * same `Function.prototype.toString` the behaviour tests read:
 *
 *   npm run web:inline        (VF_INLINE_WRITE=1 vitest run packages/web/test/inline-scripts.test.ts)
 */
import { ACTION_BAR_JS } from "../src/lib/action-bar.js";
import { DESK_HEAT_JS } from "../src/features/desk/heat.js";
import { DESK_JS } from "../src/features/desk/script.js";
import { fileURLToPath } from "node:url";
import { buildSync, transformSync, type BuildOptions } from "esbuild";
import { askAgain } from "../src/lib/fragment-retry.js";
import { AGES_JS, FILTER_JS } from "../src/lib/motorway-filter.js";
import { PAGER_JS } from "../src/lib/card-more.js";
import { CARD_RETRY_JS } from "../src/lib/motorway-retry.js";
import { TOPICS_JS } from "../src/lib/topic-filter.js";
import { SID_JS } from "../src/lib/sid.js";
import { PLACEHEAD_JS } from "../src/lib/place-scope.js";
import { SUGGEST_JS } from "../src/lib/suggest.js";
import { NEAR_JS } from "../src/lib/near-script.js";
import { RECENT_KINDS_JS } from "../src/lib/recent-kinds.js";
import { LIVE_MAP_LOADER_JS } from "../src/features/live-map/home.js";
import { LIVE_MAP_JS } from "../src/features/live-map/script.js";
import { autoReload } from "../src/lib/auto-reload.js";
import { lateReload } from "../src/lib/late-reload.js";
import { openConnectHow } from "../src/lib/connect-how.js";
import type { InlineScriptName } from "../src/lib/inline-scripts.js";

type Target = "es2019" | "es2020";
/** The refresh and the charging filter's submit keep to the older syntax: no `?.` and no `??` is left in them. */
const target = (name: InlineScriptName | undefined): Target => (name === "refresh" || name === "evf" ? "es2019" : "es2020");

/** The scripts written as modules: the entry, its export that runs it, the parameters it is called with. */
export const MODULE_SCRIPTS = {
  island: { entry: "location/island/run.ts", name: "placeIsland", params: "w, cfg, retry, waits" },
  refresh: { entry: "lib/card-refresh/run.ts", name: "refreshCards", params: "C" },
  evf: { entry: "lib/charging-submit.ts", name: "submitOnChange", params: "" },
} as const;

/** How esbuild joins the modules of a script: nothing outside them is reached. No name of the text is the page's. */
export const joining = (script: keyof typeof MODULE_SCRIPTS): BuildOptions & { readonly write: false } =>
  ({ entryPoints: [fileURLToPath(new URL(`../src/${MODULE_SCRIPTS[script].entry}`, import.meta.url))], bundle: true, minifySyntax: true, write: false, format: "esm", target: target(script), charset: "utf8", legalComments: "none", logLevel: "silent" });

/** The joined modules' text as one function expression of the script's parameters. */
export function asFunction(script: keyof typeof MODULE_SCRIPTS, text: string): string {
  const { entry, name, params } = MODULE_SCRIPTS[script];
  const modules = text.replace(/export \{([^{}]*)\};\s*$/, (_, exported: string) => (exported.split(",").some((x) => x.trim() === name) ? "" : _));
  if (modules === text || /^\s*(?:import|export)\b/m.test(modules)) throw new Error(`inline-min: ${entry} does not join into one function of its export ${name}`);
  return `(function (${params}) {\n${modules}\nreturn ${name}(${params});\n})`;
}

const bundled = (script: keyof typeof MODULE_SCRIPTS): string => asFunction(script, buildSync(joining(script)).outputFiles?.[0]?.text ?? "");

/** Each inline script's readable source, as one function expression. */
export function inlineSources(): Readonly<Record<InlineScriptName, string>> {
  return {
    island: bundled("island"),
    retry: `(${askAgain.toString()})`,
    filter: `(function (C) {\n${FILTER_JS}\n})`,
    ages: `(function (C) {\n${AGES_JS}\n})`,
    pager: `(function (C) {\n${PAGER_JS}\n})`,
    topics: `(${TOPICS_JS})`,
    refresh: bundled("refresh"),
    sid: `(function () {\n${SID_JS}\n})`,
    evf: bundled("evf"),
    placehead: `(${PLACEHEAD_JS})`,
    actionbar: `(${ACTION_BAR_JS})`,
    desk: `(${DESK_JS})`,
    deskheat: `(${DESK_HEAT_JS})`,
    suggest: `(function () {\n${SUGGEST_JS}\n})`,
    near: `(function (C) {\n${NEAR_JS}\n})`,
    lmap: `(function (C) {\n${LIVE_MAP_JS}\n})`,
    lmapload: `(function (C) {\n${LIVE_MAP_LOADER_JS}\n})`,
    recent: `(function () {\n${RECENT_KINDS_JS}\n})`,
    reload: `(${autoReload.toString()})`,
    connecthow: `(${openConnectHow.toString()})`,
    mwretry: `(function () {\n${CARD_RETRY_JS}\n})`,
    late: `(${lateReload.toString()})`,
  };
}

/** The binding the source is assigned to while it is minified: a bare expression has no effect and would be dropped whole. */
const HOLD = "__vfInline";

/** The names of a script's own fields end in an underscore; no field that is stored, sent, printed or the browser's does. */
const OWN_FIELD = /[A-Za-z]_$/;

/**
 * One source minified: esbuild's whitespace, syntax and identifier minification, and a script's own field names
 * (`OWN_FIELD`) shortened with them; the binding, the trailing `;` and newline off.
 */
export function minifyInline(source: string, name?: InlineScriptName): string {
  const out = transformSync(`var ${HOLD}=${source};`, { minify: true, target: target(name), loader: "js", charset: "utf8", legalComments: "none", mangleProps: OWN_FIELD }).code.trim();
  const head = `var ${HOLD}=`;
  if (!out.startsWith(head) || !out.endsWith(";")) throw new Error(`inline-min: the minifier printed an unexpected shape: ${out.slice(0, 60)}`);
  return out.slice(head.length, -1);
}

/** The generated file's content: every script, minified, in a stable order. */
export function inlineFile(): string {
  const src = inlineSources();
  const out = Object.fromEntries((Object.keys(src) as InlineScriptName[]).map((k) => [k, minifyInline(src[k], k)]));
  return `${JSON.stringify(out, null, 2)}\n`;
}
