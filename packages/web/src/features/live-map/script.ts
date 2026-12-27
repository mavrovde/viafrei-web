/**
 * #1183: the live map's browser script. The figure is server-rendered and complete without it; the script makes the
 * SAME paths live and sends no geometry. Its parts, one text:
 *
 *  - `script-setup.ts`: the figure's parts and the toggles; a toggle's state is stored only on its click;
 *  - `script-paint.ts`: the layers' geometry, asked once when first turned on, and the drawing under the toggles;
 *  - `script-view.ts`: zoom and pan by the viewBox;
 *  - `script-events.ts`: the wheel (once the map has focus or is zoomed, or with Ctrl, so a page only being scrolled is
 *    never caught), drag, two fingers, keyboard, buttons, the names in a tip, the time slider;
 *  - `script-frames.ts`: the overlay, now and at a past hour. The controls appear only once it is in, so a page whose
 *    overlay does not arrive keeps the figure as it is.
 *
 * The credit lines are never chosen in the browser: the overlay carries the lines of each combination of the toggles.
 */
import { createHash } from "node:crypto";
import { isLang } from "../../i18n/index.js";
import { INLINE_SCRIPTS } from "../../lib/inline-scripts.js";
import { emptyAnswer } from "../../shared/answers.js";
import type { Lang } from "../../site/pages.js";
import { LIVE_MAP_SCRIPT_CACHE } from "./rules.js";
import { EVENTS_JS } from "./script-events.js";
import { FRAMES_JS } from "./script-frames.js";
import { PAINT_JS } from "./script-paint.js";
import { SETUP_JS } from "./script-setup.js";
import { VIEW_JS } from "./script-view.js";

/** The script's readable source (minified into `src/generated/inline-scripts.json` as `lmap`, #1064). `C`: `{ lang }`. */
export const LIVE_MAP_JS = [SETUP_JS, PAINT_JS, VIEW_JS, EVENTS_JS, FRAMES_JS].join("\n");

/** A page's call of the minified script with its configuration. */
export const liveMapScript = (lang: Lang): string => `(${INLINE_SCRIPTS.lmap})(${JSON.stringify({ lang })});`;

/** The script's version, its minified text's hash: one address is one body for ever, so a browser keeps the file a year. */
export const liveMapScriptVersion = (): string => createHash("sha256").update(INLINE_SCRIPTS.lmap).digest("base64url").slice(0, 12);

/**
 * GET `/fragment/live-map.js?lang=<l>&v=<version>`: the script as a file, the inline one's exact text, so the home runs
 * the same code as the index. Any other version or parameter is refused.
 */
export function liveMapScriptFile(req: Request): Response {
  if (req.method !== "GET") return emptyAnswer(405, { allow: "GET" });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "";
  if (!isLang(lang) || q.get("v") !== liveMapScriptVersion() || [...q.keys()].some((k) => k !== "lang" && k !== "v")) return emptyAnswer(400);
  return new Response(liveMapScript(lang), { status: 200, headers: { "content-type": "text/javascript; charset=utf-8", "x-robots-tag": "noindex", "cache-control": LIVE_MAP_SCRIPT_CACHE } });
}
