/**
 * The page's scripts below the late sheet's hold as one file (`lib/late-scripts.ts`, `/fragment/late.js`): each such
 * script leaves the document as a call queued by name with its own arguments; the file defines the functions and runs
 * the queue in its order, and a call queued after it at once.
 */
import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "../src/security/csp.js";
import { INLINE_SCRIPTS, type InlineScriptName } from "../src/lib/inline-scripts.js";
import { LATE_SCRIPTS_CACHE, LATE_SCRIPTS_ROUTE, STAYS_INLINE, lateScriptsFile, lateScriptsFileText, lateScriptsRewriter, lateScriptsSrc, lateScriptsVersion, queuedCall } from "../src/lib/late-scripts.js";
import { lateSheetScript } from "../src/lib/late-sheet.js";

const HOLD = `<script>${lateSheetScript("/_astro/s.css")}</script>`;
const call = (name: keyof typeof INLINE_SCRIPTS, args: string): string => `(${INLINE_SCRIPTS[name]})(${args});`;

describe("lib/late-scripts: the scripts below the hold as one file", () => {
  it("answers its own version, immutable, and refuses any other version, parameter or method", async () => {
    const v = lateScriptsVersion();
    expect(v).toMatch(/^[\w-]{12}$/);
    expect(lateScriptsSrc()).toBe(`${LATE_SCRIPTS_ROUTE}?v=${v}`);
    const r = lateScriptsFile(new Request(`http://shell${lateScriptsSrc()}`));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(r.headers.get("cache-control")).toBe(LATE_SCRIPTS_CACHE);
    expect(r.headers.get("x-robots-tag")).toBe("noindex");
    expect(await r.text()).toBe(lateScriptsFileText());
    for (const q of ["v=old", "", `v=${v}&x=1`]) expect(lateScriptsFile(new Request(`http://shell${LATE_SCRIPTS_ROUTE}?${q}`)).status, q).toBe(400);
    expect(lateScriptsFile(new Request(`http://shell${lateScriptsSrc()}`, { method: "POST" })).status).toBe(405);
    // every answer carries the site's security headers: robots.txt allows the file, scanners fetch it as a page
    for (const q of [`?v=${lateScriptsVersion()}`, "", "?v=old"]) {
      for (const method of ["GET", "POST"]) {
        const h = lateScriptsFile(new Request(`http://shell${LATE_SCRIPTS_ROUTE}${q}`, { method })).headers;
        for (const [k, v] of Object.entries(SECURITY_HEADERS)) expect(h.get(k), `${method} ${q} ${k}`).toBe(v);
      }
    }
  });

  it("the file carries every build function but the island's (its own file) and the desk's and the home heat strip's (the first paint's folds and the home's band wait for them)", () => {
    const text = lateScriptsFileText();
    expect([...STAYS_INLINE].sort((a, b) => a.localeCompare(b))).toEqual(["desk", "deskheat", "island"]);
    for (const [n, fn] of Object.entries(INLINE_SCRIPTS)) {
      if (STAYS_INLINE.has(n as InlineScriptName)) expect(text, n).not.toContain(fn);
      else expect(text, n).toContain(`${n}:${fn}`);
    }
    // the desk's script is left in the page
    expect(queuedCall(call("desk", "1"))).toBeNull();
    expect(queuedCall(call("deskheat", "1"))).toBeNull();
  });

  it("a build function called with arguments becomes its queued call; any other script is none", () => {
    expect(queuedCall(call("topics", '{"a":1}, "x"'))).toBe(`(self.vfQ=self.vfQ||[]).push(f=>f.topics({"a":1}, "x"))`);
    expect(queuedCall(`(${INLINE_SCRIPTS.refresh})();`)).toBe("(self.vfQ=self.vfQ||[]).push(f=>f.refresh())");
    // no `;` at the end, and a trailing space
    expect(queuedCall(`(${INLINE_SCRIPTS.ages})(1) `)).toBe("(self.vfQ=self.vfQ||[]).push(f=>f.ages(1))");
    expect(queuedCall("(()=>{const w=window})();")).toBeNull();
    expect(queuedCall(`(${INLINE_SCRIPTS.island})(window);`)).toBeNull();
    // the function alone, not called
    expect(queuedCall(`(${INLINE_SCRIPTS.topics});`)).toBeNull();
  });

  it("queues the build functions after the hold's script only; a page without a hold passes as it is", () => {
    const before = `<script>${call("placehead", "1")}</script>`;
    const after = `<script>${call("topics", "2")}</script><script type="application/ld+json">{}</script><script>(()=>{})();</script>`;
    const r = lateScriptsRewriter();
    const out = r(`<head>${before}</head><body>${HOLD}${after}`);
    expect(out).toContain(before);
    expect(out).toContain(HOLD);
    expect(out).toContain("<script>(self.vfQ=self.vfQ||[]).push(f=>f.topics(2))</script>");
    expect(out).not.toContain(INLINE_SCRIPTS.topics);
    expect(out).toContain('<script type="application/ld+json">{}</script><script>(()=>{})();</script>');
    // a later piece of the same page is queued too
    expect(r(`<script>${call("ages", "3")}</script>`)).toBe("<script>(self.vfQ=self.vfQ||[]).push(f=>f.ages(3))</script>");
    // another page, no hold: nothing changes
    const plain = `<body><script>${call("topics", "2")}</script>`;
    expect(lateScriptsRewriter()(plain)).toBe(plain);
  });

  it("an upper-case tag, and an end tag the parser also ends a script at, are the same script; a tag with attributes is left alone", () => {
    const r = lateScriptsRewriter();
    r(`<body>${HOLD}`);
    expect(r(`<SCRIPT>${call("ages", "4")}</SCRIPT>`)).toBe("<script>(self.vfQ=self.vfQ||[]).push(f=>f.ages(4))</script>");
    expect(r(`<script>${call("ages", "5")}</script >`)).toBe("<script>(self.vfQ=self.vfQ||[]).push(f=>f.ages(5))</script>");
    expect(r(`<script>${call("ages", "6")}</script\tx>`)).toBe("<script>(self.vfQ=self.vfQ||[]).push(f=>f.ages(6))</script>");
    // one script ends at its first end tag, whatever follows it
    expect(r(`<script>${call("ages", "7")}</Script><p>x</p><script>(()=>{})();</script>`)).toBe("<script>(self.vfQ=self.vfQ||[]).push(f=>f.ages(7))</script><p>x</p><script>(()=>{})();</script>");
    const own = `<script nonce="n">${call("ages", "8")}</script>`;
    expect(r(own)).toBe(own);
  });

  it("the file runs the queue in its order, a later call at once, and an error does not stop the others", () => {
    const self: { vfQ?: unknown } = {};
    const runs: string[] = [];
    const thrown: (() => void)[] = [];
    const fns = { topics: (a: string) => runs.push(`topics ${a}`), ages: () => { throw new Error("ages broke"); }, refresh: () => runs.push("refresh") };
    // the queue the page filled, as its scripts write it
    const push = (src: string): void => {
      // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the page's own text, run as the browser runs it
      new Function("self", src)(self);
    };
    push(queuedCall(call("topics", '"one"'))!);
    push(queuedCall(call("ages", ""))!);
    expect(runs).toEqual([]);
    // the file, its functions replaced by stand-ins of the same names
    const text = lateScriptsFileText().replace(/^\(\(\)=>\{const f=\{[\s\S]*?\};const run=/u, "(()=>{const f=FNS;const run=");
    expect(text).toContain("const f=FNS;");
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the file's own text, run as the browser runs it
    new Function("self", "FNS", "setTimeout", text)(self, fns, (cb: () => void) => thrown.push(cb));
    expect(runs).toEqual(["topics one"]);
    push(queuedCall(call("refresh", ""))!);
    expect(runs).toEqual(["topics one", "refresh"]);
    // the error is thrown again in its own task: the browser reports it as it did inline
    expect(thrown).toHaveLength(1);
    expect(() => thrown[0]!()).toThrow("ages broke");
  });
});
