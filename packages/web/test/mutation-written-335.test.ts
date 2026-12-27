/**
 * Which mutants the check leaves out as mere writing (`scripts/mutation/written.ts`, `refused.ts`), and the decisions
 * beside each that it must keep. The type checker is the real one, with the site's own settings.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { changesIn, settled, type Mutant } from "../scripts/mutation/mutants.js";
import { refusedBy } from "../scripts/mutation/refused.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
/** What the examples stand on; nothing in it is a mutant. */
const GIVEN = `
declare const x: Record<string, unknown>, v: unknown, old: boolean, i: number, w: number, base: string, lang: string;
declare function isObj(v: unknown): v is Record<string, unknown>;
declare function objs(v: unknown): Record<string, unknown>[];
declare function phaseOf(s: object): string | null;
declare function lineHtml(s: string): string;
declare function countLines(s: string): number;
declare function dateTimeFormat(tag: string, o: object): Intl.DateTimeFormat;
declare const s: { kind: string; list?: string }, p: { a: string | null; b: string; price: number | null }, KINDS: Set<string>;
export {};
`;

/** Every mutant of the text: those judged, and those left out, each after its reason (`REASONS`). */
type Case = { readonly text: string; readonly judged: readonly string[]; readonly left: readonly string[] };
const REASONS: Readonly<Record<string, RegExp>> = { looks: /^a class/, separator: /^a separator/, format: /^a format/, texts: /^texts/, refused: /^refused/, told: /^another/ };

const CASES: Readonly<Record<string, readonly Case[]>> = {
  "a class, a style, a drawing's measure": [
    { text: 'export const t = `<p class="a${old ? " is-old" : ""}">`;', judged: [], left: ["looks: old => true", "looks: old => false"] },
    { text: '`<i style="width:${w > 3 ? 1 : 2}px">`;', judged: [], left: ["looks: w > 3 => true", "looks: w > 3 => false", "looks: w > 3 => w >= 3"] },
    { text: 'function f() { const cls = old ? "a" : "b"; return `<p class="${cls}">`; }', judged: [], left: ["looks: old => true", "looks: old => false"] },
  ],
  "not an element, a word, a link and its target, a label": [
    { text: '`<p${old ? " hidden" : ""}>`;', judged: ["old => true", "old => false"], left: [] },
    { text: '`<p>${old ? "<b>old</b>" : ""}</p>`;', judged: ["old => true", "old => false"], left: [] },
    { text: '`<a href="${old ? "/a" : "/b"}">`;', judged: ["old => true", "old => false"], left: [] },
    { text: '`<li id="${old ? "a" : "b"}">`;', judged: ["old => true", "old => false"], left: [] },
    { text: '`<p aria-label="${old ? "Old" : "New"}">`;', judged: ["old => true", "old => false"], left: [] },
    { text: '`<p data-x="${old ? 1 : 2}" class="a">a</p>`;', judged: ["old => true", "old => false"], left: [] },
    // the road's condition in a sentence is no class, whatever its name
    { text: 'function f() { const cls = old ? "wet" : "dry"; return `<p class="a">${cls}</p>`; }', judged: ["old => true", "old => false"], left: [] },
    { text: 'function f() { const cls = old ? "wet" : "dry"; return `<p class="${cls}">${cls}</p>`; }', judged: ["old => true", "old => false"], left: [] },
    { text: 'export const t = { cls: old ? "wet" : "dry" };', judged: ["old => true", "old => false"], left: [] },
    // a function made inside such a place is called elsewhere too
    { text: '`<p class="${[1].map((r) => { if (r > 2) return "b"; return "a"; })}">`;', judged: ["r > 2 => true", "r > 2 => false", "r > 2 => r >= 2"], left: [] },
  ],
  "a separator says nothing, a sign says something": [
    { text: 'export const t = i > 0 ? ", " : "";', judged: [], left: ["separator: i > 0 => true", "separator: i > 0 => false", "separator: i > 0 => i >= 0"] },
    { text: 'export const t = i > 0 ? " · " : ": ";', judged: [], left: ["separator: i > 0 => true", "separator: i > 0 => false", "separator: i > 0 => i >= 0"] },
    { text: 'export const t = old ? "→" : "←";', judged: ["old => true", "old => false"], left: [] },
    { text: 'export const t = old ? "↓" : "↑";', judged: ["old => true", "old => false"], left: [] },
    { text: 'export const t = old ? "&" : "?";', judged: ["old => true", "old => false"], left: [] },
    { text: 'export const t = old ? " – " : "";', judged: ["old => true", "old => false"], left: [] },
    { text: 'export const t = old ? "one" : "";', judged: ["old => true", "old => false"], left: [] },
  ],
  "a format's yes or no, not what decides what it names": [
    { text: "dateTimeFormat(lang, { hour12: false });", judged: ["dateTimeFormat(lang, { hour12: false }) => void 0"], left: ["format: false => true"] },
    { text: 'dateTimeFormat(lang, { day: "numeric", ...(base.startsWith("2") ? {} : { year: "numeric" }) });', judged: ['dateTimeFormat(lang, { day: "numeric", ...(base.startsWith("2") ? {} : { year: "numeric" }) }) => void 0', 'base.startsWith("2") => true', 'base.startsWith("2") => false', 'base.startsWith("2") => base.endsWith("2")'], left: [] },
  ],
  "a question of the shape that the code after it needs": [
    { text: 'if (!isObj(v) || typeof v["id"] !== "string") throw v; else lineHtml(v["id"]);', judged: ['!isObj(v) || typeof v["id"] !== "string" => true', 'lineHtml(v["id"]) => void 0'], left: ['refused: !isObj(v) || typeof v["id"] !== "string" => false', 'refused: !isObj(v) || typeof v["id"] !== "string" => !isObj(v)', 'refused: !isObj(v) || typeof v["id"] !== "string" => typeof v["id"] !== "string"'] },
    { text: 'export const t = isObj(v) ? v["a"] : null;', judged: ["isObj(v) => false"], left: ["refused: isObj(v) => true"] },
    { text: "export const t = p.a !== null && KINDS.has(p.a);", judged: ["p.a !== null && KINDS.has(p.a) => p.a !== null", "p.a !== null => p.a === null"], left: ["refused: p.a !== null && KINDS.has(p.a) => KINDS.has(p.a)"] },
  ],
  "a question of the shape that decides": [
    // whose credit stands: an occupancy without a source of its own
    { text: 'export const t = isObj(x["occupancy"]) && typeof x["occupancy"]["sourceFamily"] !== "string";', judged: ['isObj(x["occupancy"]) && typeof x["occupancy"]["sourceFamily"] !== "string" => isObj(x["occupancy"])', 'typeof x["occupancy"]["sourceFamily"] !== "string" => typeof x["occupancy"]["sourceFamily"] === "string"'], left: ['refused: isObj(x["occupancy"]) && typeof x["occupancy"]["sourceFamily"] !== "string" => typeof x["occupancy"]["sourceFamily"] !== "string"'] },
    { text: 'export const t = isObj(v) ? (v["family"] ?? (typeof v["observedAt"] === "string" ? KINDS : null)) : null;', judged: ["isObj(v) => false", 'v["family"] ?? (typeof v["observedAt"] === "string" ? KINDS : null) => v["family"]', 'typeof v["observedAt"] === "string" => true', 'typeof v["observedAt"] === "string" => false'], left: ["refused: isObj(v) => true"] },
    { text: 'export const t = objs(v).some((q) => isObj(q) && isObj(q["availability"]));', judged: ['objs(v).some((q) => isObj(q) && isObj(q["availability"])) => objs(v).every((q) => isObj(q) && isObj(q["availability"]))', 'isObj(q) && isObj(q["availability"]) => isObj(q)', 'isObj(q) && isObj(q["availability"]) => isObj(q["availability"])'], left: [] },
    // which closures count
    { text: 'export const t = typeof s.list === "string" && phaseOf(s) === null;', judged: ['typeof s.list === "string" && phaseOf(s) === null => typeof s.list === "string"', 'typeof s.list === "string" && phaseOf(s) === null => phaseOf(s) === null', 'typeof s.list === "string" => typeof s.list !== "string"', "phaseOf(s) === null => phaseOf(s) !== null"], left: [] },
    { text: 'export const t = KINDS.has(base) && typeof v !== "string" ? "unreadable" : base;', judged: ['KINDS.has(base) && typeof v !== "string" => false', 'KINDS.has(base) && typeof v !== "string" => KINDS.has(base)', 'KINDS.has(base) && typeof v !== "string" => typeof v !== "string"'], left: ['told: KINDS.has(base) && typeof v !== "string" => true'] },
    // between two sources
    { text: "export function f(around: unknown) { if (Array.isArray(around)) return objs(around); return objs(x); }", judged: ["Array.isArray(around) => true", "Array.isArray(around) => false"], left: [] },
    { text: 'export const t = objs(Array.isArray(x["registers"]) ? x["registers"] : x["sources"]);', judged: ['Array.isArray(x["registers"]) => true', 'Array.isArray(x["registers"]) => false'], left: [] },
    { text: 'export const t = typeof x["year"] === "number" ? String(x["year"]) : null;', judged: ['typeof x["year"] === "number" => true', 'typeof x["year"] === "number" => false'], left: [] },
    { text: 'export const t = KINDS.has(base) && !Array.isArray(x["registers"]) ? "no" : null;', judged: ['KINDS.has(base) && !Array.isArray(x["registers"]) => false', 'KINDS.has(base) && !Array.isArray(x["registers"]) => KINDS.has(base)', 'KINDS.has(base) && !Array.isArray(x["registers"]) => !Array.isArray(x["registers"])'], left: ['told: KINDS.has(base) && !Array.isArray(x["registers"]) => true'] },
    // a value asked beside another, and one nobody knows
    { text: "export const t = p.a !== null && p.a !== p.b;", judged: ["p.a !== null && p.a !== p.b => p.a !== null", "p.a !== null && p.a !== p.b => p.a !== p.b", "p.a !== null => p.a === null", "p.a !== p.b => p.a === p.b"], left: [] },
    { text: "export const t = p.price !== null && old;", judged: ["p.price !== null && old => p.price !== null", "p.price !== null && old => old", "p.price !== null => p.price === null"], left: [] },
    { text: "export const t = p.a === null || p.a === p.b;", judged: ["p.a === null || p.a === p.b => p.a === null", "p.a === null || p.a === p.b => p.a === p.b", "p.a === null => p.a !== null", "p.a === p.b => p.a !== p.b"], left: [] },
    { text: 'export const t = typeof v === "number" && Number.isFinite(v);', judged: ['typeof v === "number" && Number.isFinite(v) => typeof v === "number"', 'typeof v === "number" && Number.isFinite(v) => Number.isFinite(v)', 'typeof v === "number" => typeof v !== "number"'], left: [] },
  ],
  "no text for an absent one": [
    { text: 'lineHtml(p.a ?? "");', judged: ['lineHtml(p.a ?? "") => void 0'], left: ['refused: p.a ?? "" => p.a'] },
    { text: "export const t: { a: string | null } = { a: s.list ?? null };", judged: [], left: ["refused: s.list ?? null => s.list"] },
    // compared, or written into a page, where the mutant says "undefined"
    { text: 'export const t = (s.list ?? "") === "";', judged: ['(s.list ?? "") === "" => (s.list ?? "") !== ""', 's.list ?? "" => s.list'], left: [] },
    { text: "export const t = (s.list ?? null) !== null;", judged: ["(s.list ?? null) !== null => (s.list ?? null) === null", "s.list ?? null => s.list"], left: [] },
    { text: 'export const t = `<p>${s.list ?? ""}</p>`;', judged: ['s.list ?? "" => s.list'], left: [] },
    { text: "export const t = p.price ?? 0;", judged: ["p.price ?? 0 => p.price"], left: [] },
  ],
  "texts put together are no sum": [
    { text: "export const t = lineHtml(base) + lineHtml(lang);", judged: [], left: ["texts: lineHtml(base) + lineHtml(lang) => lineHtml(base) - lineHtml(lang)"] },
    { text: 'export const t = base + ", ";', judged: [], left: ['texts: base + ", " => base - ", "'] },
    { text: "export const t = countLines(base) + 1;", judged: ["countLines(base) + 1 => countLines(base) - 1"], left: [] },
  ],
  "what another mutant tells already": [
    { text: "export const t = old && i > 3 ? 1 : 2;", judged: ["old && i > 3 => false", "old && i > 3 => old", "old && i > 3 => i > 3", "i > 3 => i >= 3"], left: ["told: old && i > 3 => true"] },
    { text: "export const t = old || i > 3 ? 1 : 2;", judged: ["old || i > 3 => true", "old || i > 3 => old", "old || i > 3 => i > 3", "i > 3 => i >= 3"], left: ["told: old || i > 3 => false"] },
    { text: "export const t = old && i > 3 && w > 4;", judged: ["old && i > 3 && w > 4 => old && i > 3", "old && i > 3 => old", "old && i > 3 => i > 3", "i > 3 => i >= 3", "w > 4 => w >= 4"], left: ["told: old && i > 3 && w > 4 => w > 4"] },
  ],
};

const name = (m: Mutant): string => `${m.was} => ${m.now}`;
const reasonOf = (why: string): string => Object.entries(REASONS).find(([, r]) => r.test(why))?.[0] ?? why;
const planned = Object.values(CASES).flat().map(({ text }, i) => {
  const whole = `${GIVEN}${text}\n`;
  return { text: whole, changes: changesIn(`packages/web/src/example${String(i)}.ts`, whole) };
});

describe("what is judged and what is left out", { timeout: 60_000 }, () => {
  const refused = refusedBy(ROOT, planned);
  let next = 0;
  for (const [title, cases] of Object.entries(CASES)) {
    const first = next;
    next += cases.length;
    it(title, () => {
      for (const [i, c] of cases.entries()) {
        const { judged, leftOut } = settled(planned[first + i]!.changes, (x) => refused.has(x), () => false);
        expect({ judged: judged.map(name), left: leftOut.map((m) => `${reasonOf(m.why)}: ${name(m)}`) }, c.text).toEqual({ judged: c.judged, left: c.left });
      }
    });
  }

  it("a mutant equal to the source tells nothing of another", () => {
    const changes = changesIn("a.ts", "if (a || b) f;");
    const all = (listed: readonly string[]): string[] => settled(changes, () => false, (m) => listed.includes(name(m))).judged.map(name);
    expect(all([])).not.toContain("a || b => false");
    expect(all(["a || b => a"])).not.toContain("a || b => false");
    expect(all(["a || b => a", "a || b => b"])).toContain("a || b => false");
  });
});
