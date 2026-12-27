/**
 * How a page gets the location island (`location/island/`, whose `run.ts` says what it does): its configuration, the
 * inline script, and the island as a file of its own with the loader that asks for it after the first paint.
 * The island is written as modules; what is served is ONE function, joined and minified by the build
 * (`scripts/inline-min.ts` into `src/generated/inline-scripts.json`).
 */
import { createHash } from "node:crypto";
import { INLINE_SCRIPTS } from "../lib/inline-scripts.js";
import { RETRY_WAITS_MS } from "../lib/fragment-retry.js";
import { SETTINGS } from "../lib/settings.js";
import { AROUND_DEFAULT_KM, AROUND_MAX_KM, AROUND_MIN_KM } from "../lib/motorway-around.js";
import { SECURITY_HEADERS } from "../security/csp.js";
import type { IslandConfig, IslandRunConfig } from "./island/config.js";
import { ISLAND_SCRIPT_ROUTE } from "./island-route.js";
import { emptyAnswer } from "../shared/answers.js";

/** The longest wait before the held place is shown (`WEB_ISLAND_HOLD_MS`); rendered into every island's config. */
export const ISLAND_HOLD_MS = SETTINGS.islandHoldMs;
/** The longest wait for the permission query before the island settles (`WEB_ISLAND_SETTLE_MS`), rendered into every island's config. */
export const ISLAND_SETTLE_MS = SETTINGS.islandSettleMs;

/** The island's budget in characters (owner 2026-10-12): the script with a page's configuration stays under it in every language. */
export const ISLAND_MAX_CHARS = 20_000;
/** The room every language keeps under the budget, so one more text or fix does not break it. */
export const ISLAND_SPARE_CHARS = 300;

/** The island's run configuration: the page's own values and the settings', as the page's script receives them. */
export function islandRunConfig(cfg: IslandConfig): IslandRunConfig {
  return {
    ...cfg,
    holdMs: ISLAND_HOLD_MS,
    settleMs: ISLAND_SETTLE_MS,
    spotMs: SETTINGS.islandSpotMs,
    suggestMs: SETTINGS.islandSuggestDebounceMs,
    geoPreciseMs: SETTINGS.islandGeoPreciseTimeoutMs,
    geoCoarseMs: SETTINGS.islandGeoCoarseTimeoutMs,
    geoMaxAgeMs: SETTINGS.islandGeoMaxAgeMs,
    giveUpMs: SETTINGS.islandLocateGiveUpMs,
    rd: AROUND_DEFAULT_KM,
    rMin: AROUND_MIN_KM,
    rMax: AROUND_MAX_KM,
  };
}

/** The script text the page carries: the island and its configuration, nothing else. */
export function islandScript(cfg: IslandConfig): string {
  // `<` is escaped so no label can close the element it is printed into.
  const json = JSON.stringify(islandRunConfig(cfg)).replaceAll("<", "\\u003c");
  // #1064: the island as the build minified it (`src/generated/inline-scripts.json`, `scripts/inline-min.ts`)
  // #1224: with the one ask-again of a part that did not answer, and its waits (`lib/fragment-retry.ts`)
  return `(${INLINE_SCRIPTS.island})(window, ${json}, ${INLINE_SCRIPTS.retry}, ${JSON.stringify(RETRY_WAITS_MS)});`;
}

/**
 * The island as a file (`/fragment/island.js`), not in the page: its ~20 KB (7.8 KB compressed) were part of every page's
 * document a phone loads before its first paint. The file defines the island and its retry; the page keeps only its
 * configuration and a loader that asks for the file after the first paint (`islandLoader`). The location line keeps
 * its box (`site.css`, "the location line is a fixed box"), so the island's swap moves nothing whenever it runs.
 */
export { ISLAND_SCRIPT_ROUTE };

/** The file's text: the island and its retry, the build's minified functions (`src/generated/inline-scripts.json`). */
export function islandFileText(): string {
  return `window.vfIsland=${INLINE_SCRIPTS.island};window.vfRetry=${INLINE_SCRIPTS.retry};`;
}

/** The file's version, in its address: its body's hash, so a cached copy is never stale. */
export function islandScriptVersion(): string {
  return createHash("sha256").update(islandFileText()).digest("base64url").slice(0, 12);
}

/** The file's lifetime: its address names its body (`islandScriptVersion`), so it never changes under it. */
export const ISLAND_SCRIPT_CACHE = "public, max-age=31536000, immutable";

/**
 * GET `/fragment/island.js?v=<version>`: the island's file; any other version or parameter is refused. Every answer
 * carries the site's security headers (`SECURITY_HEADERS`): robots.txt allows the file, so crawlers and scanners fetch
 * it as they fetch a page.
 */
export function islandScriptFile(req: Request): Response {
  if (req.method !== "GET") return emptyAnswer(405, { ...SECURITY_HEADERS, allow: "GET" });
  const q = new URL(req.url).searchParams;
  if (q.get("v") !== islandScriptVersion() || [...q.keys()].some((k) => k !== "v")) return emptyAnswer(400, SECURITY_HEADERS);
  return new Response(islandFileText(), { status: 200, headers: { ...SECURITY_HEADERS, "content-type": "text/javascript; charset=utf-8", "x-robots-tag": "noindex", "cache-control": ISLAND_SCRIPT_CACHE } });
}

/**
 * What the page prints: the island's configuration and a loader that, after the first paint (the next frame, then a
 * task; a task alone in a tab opened in the background, where no frame runs), adds the island's file once per page
 * (under the page's nonce) and runs the island with this configuration. A file that fails is asked for once more; if
 * that fails too, the page keeps the server's location line (the island's degraded state) and the error is thrown in a
 * task of its own, so the browser reports it, once per island, and no rejection is left unhandled.
 */
export function islandLoader(cfg: IslandConfig): string {
  const json = JSON.stringify(islandRunConfig(cfg)).replaceAll("<", "\\u003c");
  const src = `${ISLAND_SCRIPT_ROUTE}?v=${islandScriptVersion()}`;
  return (
    `(()=>{const w=window,d=document,c=${json},n=d.currentScript?d.currentScript.nonce:"";` +
    `const load=()=>new Promise((ok,no)=>{const s=d.createElement("script");s.src=${JSON.stringify(src)};if(n)s.nonce=n;s.onload=ok;s.onerror=()=>no(new Error("island file failed: "+s.src));d.head.appendChild(s)});` +
    `const go=()=>{w.vfIslandP=w.vfIslandP||load().catch(load);` +
    `w.vfIslandP.then(()=>w.vfIsland(w,c,w.vfRetry,${JSON.stringify(RETRY_WAITS_MS)}),e=>setTimeout(()=>{throw e},0))};` +
    // a prerendering page asks nothing: the island runs when the page is activated (its requests would be refused as a prerender's)
    `if(d.prerendering)d.addEventListener("prerenderingchange",go,{once:true});else if(d.hidden)setTimeout(go,0);else requestAnimationFrame(()=>setTimeout(go,0))})();`
  );
}
