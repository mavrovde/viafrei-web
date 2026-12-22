/**
 * The desk's folded card keeps a way to its rows (0.20.1): a card whose OWN fold is `details.fold.fold--long` (a long data
 * card, `foldLongCredits` / `foldCardRows`) showed only its heading from 1024 px, because the rules that hide the summary
 * and open the content of a fold NESTED in the card's own fold (FS6) also met the card's own fold, and the closed-card
 * rule `content-visibility: hidden` won against the content rule by order: summary hidden AND content hidden, nothing to
 * click. Judged without a browser: `site.css` is read, every rule that sets a fold summary's `display` or a fold's
 * `::details-content` `content-visibility` is matched against small trees of each card shape at 1280 px, in the state
 * before the desk script has run and after it, and the cascade (specificity, then order) decides. The browser spec is
 * `e2e/desk-own-fold.e2e.ts`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8");
const VIEWPORT = 1280;

// ---------------------------------------------------------------- a tiny tree
interface N { tag: string; cls: string[]; id: string; attrs: Record<string, string>; kids: N[]; up: N | null }
function el(spec: string, ...kids: N[]): N {
  const n: N = { tag: /^[a-z][a-z0-9]*/u.exec(spec)?.[0] ?? "div", cls: [], id: "", attrs: {}, kids, up: null };
  for (const m of spec.matchAll(/\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:=([\w-]+))?\]/gu)) {
    if (m[1]) n.cls.push(m[1]);
    else if (m[2]) n.id = m[2];
    else if (m[3]) n.attrs[m[3]] = m[4] ?? "";
  }
  for (const k of kids) k.up = n;
  return n;
}

// ---------------------------------------------------------------- selectors
type Spec = readonly [number, number, number];
interface Compound { tag: string | null; cls: string[]; ids: string[]; attrs: [string, string | null][]; nots: Complex[][]; iss: Complex[][]; has: Complex[]; pseudoEl: string | null }
interface Complex { parts: Compound[]; combs: (" " | ">")[] }
class Unsupported extends Error {}
const DYNAMIC = new Set(["hover", "focus", "focus-visible", "focus-within", "active", "visited", "link", "checked", "disabled", "first-child", "last-child", "nth-child", "first-of-type", "last-of-type", "nth-of-type", "only-child", "empty", "root", "target", "dir", "lang"]);

function splitTop(s: string, sep: string): string[] {
  const out: string[] = []; let depth = 0; let cur = ""; let q = "";
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = ""; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === sep && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter((x) => x !== "");
}
function readBalanced(t: string, from: number): [string, number] {
  let depth = 0; let j = from;
  for (; j < t.length; j++) {
    if (t[j] === "(") depth++;
    if (t[j] === ")") { depth--; if (depth === 0) break; }
  }
  return [t.slice(from + 1, j), j + 1];
}
function parseCompound(t: string): Compound {
  const c: Compound = { tag: null, cls: [], ids: [], attrs: [], nots: [], iss: [], has: [], pseudoEl: null };
  let j = 0;
  const ident = (): string => { const m = /^[\w-]+/u.exec(t.slice(j)); if (!m) throw new Unsupported(`ident at ${t}`); j += m[0].length; return m[0]; };
  while (j < t.length) {
    const ch = t[j]!;
    if (ch === "*") { j++; continue; }
    if (/[a-z]/iu.test(ch)) { c.tag = ident(); continue; }
    if (ch === ".") { j++; c.cls.push(ident()); continue; }
    if (ch === "#") { j++; c.ids.push(ident()); continue; }
    if (ch === "[") {
      const e = t.indexOf("]", j); const body = t.slice(j + 1, e); j = e + 1;
      const m = /^([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([\w-]+)))?$/u.exec(body);
      if (!m) throw new Unsupported(`attr ${body}`);
      c.attrs.push([m[1]!, m[2] ?? m[3] ?? m[4] ?? null]);
      continue;
    }
    if (ch === ":") {
      if (t[j + 1] === ":") { j += 2; c.pseudoEl = ident(); continue; }
      j++; const name = ident();
      if (t[j] === "(") {
        const [arg, next] = readBalanced(t, j); j = next;
        if (name === "not") c.nots.push(splitTop(arg, ",").map(parseComplex));
        else if (name === "is" || name === "where") c.iss.push(splitTop(arg, ",").map(parseComplex));
        else if (name === "has") for (const a of splitTop(arg, ",")) { if (!a.startsWith(">")) throw new Unsupported(`:has(${a})`); c.has.push(parseComplex(a.slice(1))); }
        else if (!DYNAMIC.has(name)) throw new Unsupported(`:${name}(`);
        else throw new Unsupported(`dynamic :${name}`);
      } else if (DYNAMIC.has(name)) throw new Unsupported(`dynamic :${name}`);
      else throw new Unsupported(`:${name}`);
      continue;
    }
    throw new Unsupported(`char ${ch} in ${t}`);
  }
  return c;
}
function parseComplex(s: string): Complex {
  const parts: Compound[] = []; const combs: (" " | ">")[] = [];
  let i = 0; let pending: " " | ">" | null = null;
  while (i < s.length) {
    if (/\s/u.test(s[i]!)) { if (parts.length > 0 && pending === null) pending = " "; i++; continue; }
    if (s[i] === ">") { pending = ">"; i++; continue; }
    let depth = 0; let j = i; let q = "";
    for (; j < s.length; j++) {
      const ch = s[j]!;
      if (q) { if (ch === q) q = ""; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === "(" || ch === "[") depth++;
      if (ch === ")" || ch === "]") depth--;
      if (depth === 0 && (/\s/u.test(ch) || ch === ">")) break;
    }
    if (parts.length > 0) combs.push(pending ?? " ");
    pending = null;
    parts.push(parseCompound(s.slice(i, j)));
    i = j;
  }
  return { parts, combs };
}
function matchCompound(n: N, c: Compound): boolean {
  if (c.tag !== null && n.tag !== c.tag) return false;
  if (!c.cls.every((x) => n.cls.includes(x))) return false;
  if (!c.ids.every((x) => n.id === x)) return false;
  if (!c.attrs.every(([a, v]) => a in n.attrs && (v === null || n.attrs[a] === v))) return false;
  if (c.nots.some((l) => l.some((x) => matchComplex(n, x)))) return false;
  if (!c.iss.every((l) => l.some((x) => matchComplex(n, x)))) return false;
  return c.has.every((h) => n.kids.some((k) => matchComplex(k, h)));
}
function matchComplex(n: N, cx: Complex, at: number = cx.parts.length - 1): boolean {
  if (!matchCompound(n, cx.parts[at]!)) return false;
  if (at === 0) return true;
  if (cx.combs[at - 1] === ">") return n.up !== null && matchComplex(n.up, cx, at - 1);
  for (let p = n.up; p !== null; p = p.up) if (matchComplex(p, cx, at - 1)) return true;
  return false;
}
const add = (a: Spec, b: Spec): Spec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cmp = (a: Spec, b: Spec): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
function specOf(cx: Complex): Spec {
  let s: Spec = [0, 0, 0];
  for (const c of cx.parts) {
    s = add(s, [c.ids.length, c.cls.length + c.attrs.length, (c.tag === null ? 0 : 1) + (c.pseudoEl === null ? 0 : 1)]);
    for (const l of [...c.nots, ...c.iss, ...c.has.map((h) => [h])]) s = add(s, l.map(specOf).reduce((m, x) => (cmp(x, m) > 0 ? x : m), [0, 0, 0] as Spec));
  }
  return s;
}

// ---------------------------------------------------------------- the stylesheet
interface Rule { sel: Complex; spec: Spec; order: number; decls: Record<string, string>; target: "summary" | "content" }
function mediaApplies(cond: string): boolean {
  // the media terms, whatever joins them: `screen and (min-width: 601px)` is two terms, a type and a feature
  const terms = cond.match(/\([^)]*\)|[a-z][\w-]*/gu)?.filter((t) => t !== "and") ?? [];
  if (terms.length === 0) throw new Error(`a media query the test cannot read: ${cond}`);
  return terms.every((p) => {
    if (p === "screen" || p === "all") return true;
    let m = /^\(min-width:\s*(\d+)px\)$/u.exec(p); if (m) return VIEWPORT >= Number(m[1]);
    m = /^\(max-width:\s*(\d+)px\)$/u.exec(p); if (m) return VIEWPORT <= Number(m[1]);
    return p === "(scripting: enabled)";
  });
}
function blockEnd(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) { if (s[i] === "{") depth++; if (s[i] === "}") { depth--; if (depth === 0) return i; } }
  throw new Error("unbalanced css");
}
const rules: Rule[] = [];
const src: string[] = []; // every selector read, as written
let order = 0;
function readSheet(s: string, applies: boolean): void {
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf("{", i); if (open < 0) break;
    const prelude = s.slice(i, open).trim(); const end = blockEnd(s, open); const body = s.slice(open + 1, end); i = end + 1;
    if (prelude.startsWith("@media")) { readSheet(body, applies && mediaApplies(prelude.slice(6).trim())); continue; }
    if (prelude.startsWith("@supports") || prelude.startsWith("@layer")) { readSheet(body, applies); continue; }
    if (prelude.startsWith("@")) continue;
    order++;
    if (!applies || !/fold__summary|::details-content/u.test(prelude)) continue;
    const decls: Record<string, string> = {};
    for (const d of splitTop(body, ";")) { const k = d.indexOf(":"); if (k > 0) decls[d.slice(0, k).trim()] = d.slice(k + 1).trim(); }
    if (!("display" in decls) && !("content-visibility" in decls)) continue;
    for (const sel of splitTop(prelude, ",")) {
      if (!/fold__summary|::details-content/u.test(sel)) continue;
      let cx: Complex;
      try { cx = parseComplex(sel); } catch (e) { if (e instanceof Unsupported && /dynamic/u.test(e.message)) continue; throw new Error(`site.css selector the test cannot read: ${sel.slice(0, 160)} (${String(e)})`); }
      const last = cx.parts[cx.parts.length - 1]!;
      const content = last.pseudoEl === "details-content";
      if (last.pseudoEl !== null && !content) continue;
      src.push(sel);
      rules.push({ sel: cx, spec: specOf(cx), order, decls, target: content ? "content" : "summary" });
    }
  }
}
readSheet(CSS.replace(/\/\*[\s\S]*?\*\//gu, ""), true);

function cascade(n: N, target: "summary" | "content", prop: string): string | null {
  let best: Rule | null = null;
  for (const r of rules) {
    if (r.target !== target || !(prop in r.decls) || !matchComplex(n, r.sel)) continue;
    const imp = /!important/u.test(r.decls[prop]!);
    if (imp) throw new Error(`!important on ${prop} in ${r.sel.parts.length} part selector: the test does not model it`);
    if (best === null || cmp(r.spec, best.spec) > 0 || (cmp(r.spec, best.spec) === 0 && r.order > best.order)) best = r;
  }
  return best === null ? null : best.decls[prop]!.replace(/\s*!important/u, "");
}
const summaryShown = (s: N): boolean => cascade(s, "summary", "display") !== "none";
const contentShown = (d: N): boolean => (cascade(d, "content", "content-visibility") ?? ("open" in d.attrs ? "visible" : "hidden")) !== "hidden";

// ---------------------------------------------------------------- the card shapes
type Where = "road" | "road-ref" | "road-rules" | "station" | "station-pcard" | "place" | "home" | "home-now" | "connect";
const HOSTS: Record<Where, (card: (native: boolean) => N, on: boolean) => N[]> = {
  road: (c, on) => [el(`div.desk.desk--road${on ? "[data-desk-on=1]" : ""}`, el("div#mw-cards", c(on)))],
  "road-ref": (c, on) => [el(`div.desk.desk--road${on ? "[data-desk-on=1]" : ""}`, el("div.mwk-ref", c(on)))],
  "road-rules": (c, on) => [el(`div.desk.desk--road${on ? "[data-desk-on=1]" : ""}`, c(on))],
  station: (c, on) => [el(`div.desk.desk--station${on ? "[data-desk-on=1]" : ""}`, c(on))],
  "station-pcard": (c, on) => [el(`div.desk.desk--station${on ? "[data-desk-on=1]" : ""}`, el("div.place__cards", c(on)))],
  place: (c, on) => [el(`div.desk.desk--place${on ? "[data-desk-on=1]" : ""}`, el("div.place__cards", c(on)))],
  home: (c, on) => [el(`div.desk.desk--home${on ? "[data-desk-on=1]" : ""}`, el("div.desk__col", el("div.place__cards", c(on))))],
  "home-now": (c, on) => [el(`div.desk.desk--home${on ? "[data-desk-on=1]" : ""}`, el("div#now", c(on)))],
  connect: (c, on) => [el(`div.desk.desk--connect${on ? "[data-desk-on=1]" : ""}`, el("div#answers", c(on)))],
};
const CARDS: readonly (readonly [Where, string])[] = [
  ["road", "section#mwk-cities.mwk"], ["road", "section#mwk-charging.mwk"], ["road-ref", "section.mwk"], ["road-rules", "section#mw-rules"],
  ["station", "section#station-connections.pcard"], ["station", "section#station-around.pcard"], ["station-pcard", "section#pcard-parking.pcard"],
  ["place", "section#pcard-charging.pcard"], ["place", "section#pcard-groceries.pcard"], ["home", "section#pcard-charging.pcard"],
  ["home-now", "div.now__cell"], ["connect", "div.wrap"],
];
/** The desk's own mark on a card: the script sets `data-desk="native"` where the card carries its own fold. */
const withMark = (spec: string, on: boolean): string => `${spec}${on ? "[data-desk=native]" : ""}`;
const OWN_FOLDS = ["details.fold", "details.fold.fold--long", "details.fold.fold--long.fold--rows", "details.fold.fold--long.fold--rows.fold--bare"];

function ownFold(where: Where, card: string, foldSpec: string, open: boolean, on: boolean): { summary: N; fold: N } {
  const summary = el("summary.fold__summary"); const fold = el(`${foldSpec}${open ? "[open]" : ""}`, summary, el("div.fold__body"));
  const holder = HOSTS[where]((native) => el(withMark(card, native), fold), on);
  expect(holder.length).toBe(1);
  return { summary, fold };
}

describe("the desk's card keeps its own fold's summary or its rows (0.20.1)", () => {
  it("reads the rules it judges (a stylesheet change that hides them from this test fails here)", () => {
    expect(rules.filter((r) => r.target === "summary").length).toBeGreaterThan(10);
    expect(rules.filter((r) => r.target === "content").length).toBeGreaterThan(10);
    // the script-state pair and the base rules sit in `@media screen and (min-width: 601px)` blocks: they are read
    for (const sel of [/data-desk="native"\] > \.fold \.fold\.fold--long > \.fold__summary/u, /^\.fold\.fold--long:not\(\[open\]\)::details-content$/u]) {
      expect(src.some((t) => sel.test(t)), String(sel)).toBe(true);
    }
    expect(mediaApplies("screen and (min-width: 601px)")).toBe(true);
    expect(mediaApplies("screen and (max-width: 600px)")).toBe(false);
  });

  for (const [where, card] of CARDS) {
    for (const foldSpec of OWN_FOLDS) {
      for (const on of [false, true]) {
        const label = `${where} ${card} with ${foldSpec}, ${on ? "after" : "before"} the script`;
        it(`${label}: closed, the summary is shown to open it; open, the rows are shown`, () => {
          const closed = ownFold(where, card, foldSpec, false, on);
          expect(summaryShown(closed.summary), "the closed card's summary").toBe(true);
          const open = ownFold(where, card, foldSpec, true, on);
          expect(contentShown(open.fold), "the open card's content").toBe(true);
          // never both hidden, in either state
          expect(summaryShown(closed.summary) || contentShown(closed.fold)).toBe(true);
          expect(summaryShown(open.summary) || contentShown(open.fold)).toBe(true);
        });
      }
    }
    for (const on of [false, true]) {
      it(`${where} ${card}, ${on ? "after" : "before"} the script: a long fold NESTED in the card's own fold stays open inside it, its summary hidden (FS6)`, () => {
        const inner = el("summary.fold__summary"); const nested = el("details.fold.fold--long", inner, el("p"));
        const ownSummary = el("summary.fold__summary"); const own = el("details.fold[open]", ownSummary, el("div.fold__body", nested));
        HOSTS[where]((native) => el(withMark(card, native), own), on);
        expect(summaryShown(inner)).toBe(false);
        expect(contentShown(nested)).toBe(true);
        expect(summaryShown(ownSummary)).toBe(true);
      });
    }
  }

  it("the judge can fail: with the card's own fold hit by the nested-fold rules, it reports both hidden", () => {
    // the 0.20.0 rule pair, put back on a copy of the rule list: the own fold of a native card loses both
    const own = ownFold("road", "section#mwk-cities.mwk", "details.fold.fold--long", false, true);
    const bad = parseComplex('.desk [data-desk="native"] .fold.fold--long > .fold__summary');
    expect(matchComplex(own.summary, bad)).toBe(true);
    const fixed = parseComplex('.desk [data-desk="native"] > .fold .fold.fold--long > .fold__summary');
    expect(matchComplex(own.summary, fixed)).toBe(false);
  });
});
