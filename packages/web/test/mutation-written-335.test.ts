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

type Case = { readonly text: string; readonly judged?: readonly string[]; readonly left?: readonly string[]; /** By its reason. */ readonly why?: string };
const always = (c: string): string => `${c} => true`;
const never = (c: string): string => `${c} => false`;
const both = (c: string): string[] => [always(c), never(c)];

const CASES: Readonly<Record<string, readonly Case[]>> = {
  "a class, a style, a drawing's measure": [
    { text: 'export const t = `<p class="a${old ? " is-old" : ""}">`;', left: both("old"), why: "a class" },
    { text: '`<i style="width:${w > 3 ? 1 : 2}px">`;', left: both("w > 3") },
    { text: 'function f() { const cls = old ? "a" : "b"; return `<p class="${cls}">`; }', left: both("old") },
  ],
  "not an element, a word, a link and its target, a label": [
    ...['`<p${old ? " hidden" : ""}>`;', '`<p>${old ? "<b>old</b>" : ""}</p>`;', '`<a href="${old ? "/a" : "/b"}">`;', '`<li id="${old ? "a" : "b"}">`;', '`<p aria-label="${old ? "Old" : "New"}">`;', '`<p data-x="${old ? 1 : 2}" class="a">a</p>`;'].map((text) => ({ text, judged: both("old") })),
    // the road's condition in a sentence is no class, whatever its name
    { text: 'function f() { const cls = old ? "wet" : "dry"; return `<p class="a">${cls}</p>`; }', judged: both("old") },
    { text: 'function f() { const cls = old ? "wet" : "dry"; return `<p class="${cls}">${cls}</p>`; }', judged: both("old") },
    { text: 'export const t = { cls: old ? "wet" : "dry" };', judged: both("old") },
    // a function made inside such a place is called elsewhere too
    { text: '`<p class="${[1].map((r) => { if (r > 2) return "b"; return "a"; })}">`;', judged: both("r > 2") },
  ],
  "a separator says nothing, a sign says something": [
    { text: 'export const t = i > 0 ? ", " : "";', left: both("i > 0"), why: "a separator" },
    { text: 'export const t = i > 0 ? " · " : ": ";', left: both("i > 0") },
    ...[["→", "←"], ["↓", "↑"], ["&", "?"], [" – ", ""], ["one", ""]].map(([a, b]) => ({ text: `export const t = old ? "${a!}" : "${b!}";`, judged: both("old") })),
  ],
  "a format's yes or no, not what decides what it names": [
    { text: 'dateTimeFormat(lang, { hour12: false });', left: [`false => true`], why: "a format" },
    { text: 'dateTimeFormat(lang, { day: "numeric", ...(base.startsWith("2") ? {} : { year: "numeric" }) });', judged: both('base.startsWith("2")') },
  ],
  "a question of the shape that the code after it needs": [
    { text: 'if (!isObj(v) || typeof v["id"] !== "string") throw v; else lineHtml(v["id"]);', left: [never('!isObj(v) || typeof v["id"] !== "string"'), '!isObj(v) || typeof v["id"] !== "string" => !isObj(v)', '!isObj(v) || typeof v["id"] !== "string" => typeof v["id"] !== "string"'], judged: [always('!isObj(v) || typeof v["id"] !== "string"')], why: "refused" },
    { text: 'export const t = isObj(v) ? v["a"] : null;', left: [always("isObj(v)")], judged: [never("isObj(v)")] },
    { text: "export const t = p.a !== null && KINDS.has(p.a);", left: ["p.a !== null && KINDS.has(p.a) => KINDS.has(p.a)"], judged: ["p.a !== null && KINDS.has(p.a) => p.a !== null"] },
  ],
  "a question of the shape that decides": [
    // whose credit stands: an occupancy without a source of its own
    { text: 'export const t = isObj(x["occupancy"]) && typeof x["occupancy"]["sourceFamily"] !== "string";', judged: ['isObj(x["occupancy"]) && typeof x["occupancy"]["sourceFamily"] !== "string" => isObj(x["occupancy"])'] },
    { text: 'export const t = isObj(v) ? (v["family"] ?? (typeof v["observedAt"] === "string" ? KINDS : null)) : null;', judged: both('typeof v["observedAt"] === "string"') },
    { text: 'export const t = objs(v).some((q) => isObj(q) && isObj(q["availability"]));', judged: ['isObj(q) && isObj(q["availability"]) => isObj(q)'] },
    // which closures count
    { text: 'export const t = typeof s.list === "string" && phaseOf(s) === null;', judged: ['typeof s.list === "string" && phaseOf(s) === null => phaseOf(s) === null'] },
    { text: 'export const t = KINDS.has(base) && typeof v !== "string" ? "unreadable" : base;', judged: ['KINDS.has(base) && typeof v !== "string" => KINDS.has(base)'] },
    // between two sources
    { text: "export function f(around: unknown) { if (Array.isArray(around)) return objs(around); return objs(x); }", judged: both("Array.isArray(around)") },
    { text: 'export const t = objs(Array.isArray(x["registers"]) ? x["registers"] : x["sources"]);', judged: both('Array.isArray(x["registers"])') },
    { text: 'export const t = typeof x["year"] === "number" ? String(x["year"]) : null;', judged: both('typeof x["year"] === "number"') },
    { text: 'export const t = KINDS.has(base) && !Array.isArray(x["registers"]) ? "no" : null;', judged: ['KINDS.has(base) && !Array.isArray(x["registers"]) => KINDS.has(base)'] },
    // a value asked beside another, and one nobody knows
    { text: "export const t = p.a !== null && p.a !== p.b;", judged: ["p.a !== null && p.a !== p.b => p.a !== p.b"] },
    { text: "export const t = p.price !== null && old;", judged: ["p.price !== null && old => old"] },
    { text: "export const t = p.a === null || p.a === p.b;", judged: ["p.a === null || p.a === p.b => p.a === p.b"] },
    { text: 'export const t = typeof v === "number" && Number.isFinite(v);', judged: ['typeof v === "number" && Number.isFinite(v) => typeof v === "number"'] },
  ],
  "no text for an absent one": [
    { text: 'lineHtml(p.a ?? "");', left: ['p.a ?? "" => p.a'], why: "refused" },
    { text: "export const t: { a: string | null } = { a: s.list ?? null };", left: ["s.list ?? null => s.list"] },
    // compared, or written into a page, where the mutant says "undefined"
    { text: 'export const t = (s.list ?? "") === "";', judged: ['s.list ?? "" => s.list'] },
    { text: "export const t = (s.list ?? null) !== null;", judged: ["s.list ?? null => s.list"] },
    { text: 'export const t = `<p>${s.list ?? ""}</p>`;', judged: ['s.list ?? "" => s.list'] },
    { text: "export const t = p.price ?? 0;", judged: ["p.price ?? 0 => p.price"] },
  ],
  "texts put together are no sum": [
    { text: "export const t = lineHtml(base) + lineHtml(lang);", left: ["lineHtml(base) + lineHtml(lang) => lineHtml(base) - lineHtml(lang)"], why: "texts" },
    { text: 'export const t = base + ", ";', left: ['base + ", " => base - ", "'] },
    { text: "export const t = countLines(base) + 1;", judged: ["countLines(base) + 1 => countLines(base) - 1"] },
  ],
  "what another mutant tells already": [
    { text: "export const t = old && i > 3 ? 1 : 2;", judged: ["old && i > 3 => old", "old && i > 3 => i > 3", never("old && i > 3")], left: [always("old && i > 3")], why: "another" },
    { text: "export const t = old || i > 3 ? 1 : 2;", judged: [always("old || i > 3")], left: [never("old || i > 3")] },
    { text: "export const t = old && i > 3 && w > 4;", judged: ["old && i > 3 && w > 4 => old && i > 3"], left: ["old && i > 3 && w > 4 => w > 4"] },
  ],
};

const name = (m: Mutant): string => `${m.was} => ${m.now}`;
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
        expect(judged.map(name), c.text).toEqual(expect.arrayContaining([...(c.judged ?? [])]));
        expect(leftOut.filter((m) => c.why === undefined || m.why.includes(c.why)).map(name), c.text).toEqual(expect.arrayContaining([...(c.left ?? [])]));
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
