/**
 * The page's scripts below the late sheet's hold (`lib/late-sheet.ts`) as one file, not in the document. In a phone's
 * simulated first load the document's download is bounded by round trips (the congestion window's cumulative limits
 * are about 14.6, 43.8 and 102 KB): the station page's 58.5 KB took three, and ~11 KB of it were the inline scripts
 * below the hold (the cards' refresh, the desk, the topic filter, the ages, …), which only act on what the hold keeps
 * hidden until the sheet has come. Here each such script (`<script>(FN)(args)</script>`, FN one of the build's
 * minified functions, `INLINE_SCRIPTS`) is written as a call queued by name with its own arguments; the late sheet's
 * script adds this file after the first paint, beside the sheet. The hold waits for the sheet alone: the file acts
 * whenever it lands, before or after the held part shows, and a client that never runs it still sees the whole page.
 *
 * The file defines the functions and runs the queue in its order; a call queued after it (a card streamed later) runs
 * at once. A function that throws does not stop the others: its error is thrown again in its own task, so the
 * browser reports it as it did inline.
 */
import { createHash } from "node:crypto";
import { INLINE_SCRIPTS, type InlineScriptName } from "./inline-scripts.js";
import { LATE_SHEET_HOLD } from "./late-sheet.js";
import { SECURITY_HEADERS } from "../security/csp.js";

/**
 * The build functions that stay in the page: the location island's (its own file, `location/island.ts`), and the
 * desk's and the home's heat strip's: the desktop's folds and the home's band stand as the first paint shows them only
 * until those have run (`data-desk-on`, `data-desk-heat`), so from the file they would wait for its round trip (lab,
 * desktop: station 391 -> 497 ms, when the desk still held the whole grid unpainted).
 */
export const STAYS_INLINE: ReadonlySet<InlineScriptName> = new Set(["island", "desk", "deskheat"]);

/** The functions the file carries. */
const LATE_NAMES = (Object.keys(INLINE_SCRIPTS) as InlineScriptName[]).filter((n) => !STAYS_INLINE.has(n)).sort((a, b) => a.localeCompare(b));

export const LATE_SCRIPTS_ROUTE = "/fragment/late.js";

/** The file's text: the functions by name, then the queue the page has filled run in its order. */
export function lateScriptsFileText(): string {
  const fns = LATE_NAMES.map((n) => `${n}:${INLINE_SCRIPTS[n]}`).join(",");
  return (
    `(()=>{const f={${fns}};const run=t=>{try{t(f)}catch(e){setTimeout(()=>{throw e},0)}};` +
    `const q=Array.isArray(self.vfQ)?self.vfQ:[];self.vfQ={push:run};q.forEach(run)})();`
  );
}

/** The file's version, in its address: its body's hash, so a cached copy is never stale. */
export function lateScriptsVersion(): string {
  return createHash("sha256").update(lateScriptsFileText()).digest("base64url").slice(0, 12);
}

/** The file's address, as the late sheet's script adds it. */
export function lateScriptsSrc(): string {
  return `${LATE_SCRIPTS_ROUTE}?v=${lateScriptsVersion()}`;
}

export const LATE_SCRIPTS_CACHE = "public, max-age=31536000, immutable";

/**
 * GET `/fragment/late.js?v=<version>`: the file; any other version or parameter is refused. Every answer carries the
 * site's security headers (`SECURITY_HEADERS`: nosniff above all, for a script): robots.txt allows the file, so
 * crawlers and scanners fetch it as they fetch a page.
 */
export function lateScriptsFile(req: Request): Response {
  if (req.method !== "GET") return new Response(null, { status: 405, headers: { ...SECURITY_HEADERS, allow: "GET", "cache-control": "no-store" } });
  const q = new URL(req.url).searchParams;
  if (q.get("v") !== lateScriptsVersion() || [...q.keys()].some((k) => k !== "v")) return new Response(null, { status: 400, headers: { ...SECURITY_HEADERS, "cache-control": "no-store" } });
  return new Response(lateScriptsFileText(), { status: 200, headers: { ...SECURITY_HEADERS, "content-type": "text/javascript; charset=utf-8", "x-robots-tag": "noindex", "cache-control": LATE_SCRIPTS_CACHE } });
}

/**
 * One inline script without attributes (a data block, or a script with its own attributes, is left alone), in any
 * letter case, closed by any end tag the HTML parser ends a script at (`</script >`, `</SCRIPT foo>`). Only the
 * page's own rendered markup is rewritten, and only a body that is one of the build's functions is changed
 * (`queuedCall`); everything else is written back as it was.
 */
const SCRIPT = /<script>([\s\S]*?)<\/script[^>]*>/gi;

/** The script's text as a queued call, or `null` when it is not one of the build's functions called with arguments. */
export function queuedCall(body: string): string | null {
  for (const n of LATE_NAMES) {
    const head = `(${INLINE_SCRIPTS[n]})(`;
    if (!body.startsWith(head)) continue;
    const rest = body.slice(head.length).replace(/;?\s*$/u, "");
    if (!rest.endsWith(")")) return null;
    // `rest` is the arguments and the call's own closing parenthesis
    return `(self.vfQ=self.vfQ||[]).push(f=>f.${n}(${rest})`;
  }
  return null;
}

/**
 * One page's rewriter of element-complete pieces (`lib/html-stream.ts`): every build-function script after the hold's
 * script is queued (`queuedCall`); what stands before it, and a page without a hold, pass as they are.
 */
export function lateScriptsRewriter(): (piece: string) => string {
  // where the hold's script stands in the document: the class it writes (`lateSheetScript`); read here, not at the
  // module's top, as `late-sheet.ts` imports this module too
  const mark = `h.className=${JSON.stringify(LATE_SHEET_HOLD)}`;
  let held = false;
  return (piece) => {
    let from = 0;
    if (!held) {
      const at = piece.indexOf(mark);
      if (at < 0) return piece;
      held = true;
      from = piece.indexOf("</script>", at);
      if (from < 0) return piece;
    }
    return piece.slice(0, from) + piece.slice(from).replace(SCRIPT, (whole, body: string) => {
      const q = queuedCall(body);
      return q === null ? whole : `<script>${q}</script>`;
    });
  };
}
