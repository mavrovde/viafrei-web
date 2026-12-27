/** Which mutants the check leaves out as mere writing (`scripts/mutation/written.ts`), and the decisions beside each that it must keep. */
import { describe, expect, it } from "vitest";
import { changesIn } from "../scripts/mutation/mutants.js";

const leftOut = (text: string): string[] => changesIn("a.ts", text).leftOut.map((m) => `${m.was} => ${m.now}`);
const judged = (text: string): string[] => changesIn("a.ts", text).judged.map((m) => `${m.was} => ${m.now}`);
const both = (...of: readonly string[]): string[] => of.flatMap((c) => [`${c} => true`, `${c} => false`]);

describe("only how a thing is written", () => {
  it("a class, a style, a drawing's measure; not an element, a word, `hidden`, a link or a label", () => {
    for (const text of ['x = `<p class="a${old ? " is-old" : ""}">`;', '`<i style="width:${w > 3 ? 1 : 2}px">`;', 'const cls = old ? "a" : "b";', '`<p><b id="x" class="${old ? "a" : "b"}">`;']) expect(judged(text).filter((m) => !m.endsWith("void 0")), text).toEqual([]);
    for (const text of ['`<p${old ? " hidden" : ""}>`;', '`<p>${old ? "<b>old</b>" : ""}</p>`;', '`<a href="${old ? "/a" : "/b"}">`;', '`<p aria-label="${old ? "Old" : "New"}">`;', '`<p data-x="${old ? 1 : 2}" class="a">${old ? "Old" : "New"}</p>`;']) expect(judged(text), text).toEqual(expect.arrayContaining(both("old")));
  });

  it("a function made inside such a place is judged: it is called elsewhere too", () => {
    expect(judged('`<p class="${rows.map((r) => { if (r.old) n(); return "a"; })}">`;')).toEqual([...both("r.old"), "n() => void 0"]);
  });

  it("a separator, a format, a text for an absent one", () => {
    for (const text of ['const x = i > 0 ? ", " : "";', "const x = l.join(a && b);", "const x = numberFormat(tag, { useGrouping: false });", 'const x = a.b ?? "";', "const x = a.b ?? null;"]) expect(judged(text), text).toEqual([]);
    expect(judged('const x = i ? "one" : "";')).toEqual(both("i"));
    expect(judged("const x = a ?? 0;")).toEqual(["a ?? 0 => a"]);
  });
});

describe("a question of the answer's shape", () => {
  it("is left out as one side of a condition, and as a whole where every shape would do", () => {
    expect(judged('if (!isObj(v) || typeof v["id"] !== "string") f;')).toEqual(['!isObj(v) || typeof v["id"] !== "string" => true']);
    expect(judged("const x = isObj(v) ? a : b;")).toEqual(["isObj(v) => false"]);
    expect(leftOut("const x = v !== null && v.length > 3;")).toEqual(["v !== null && v.length > 3 => v.length > 3"]);
    expect(leftOut("const x = v !== null && KINDS.has(v);")).toEqual(["v !== null && KINDS.has(v) => KINDS.has(v)"]);
  });

  it("what holds of a value nobody knows is a decision, and so is a value asked beside another", () => {
    expect(leftOut("const x = v === null || v.old;")).toEqual([]);
    expect(leftOut("const x = a.slug !== null && a.slug !== slug;")).toEqual([]);
    expect(leftOut("const x = open && price !== null;")).toEqual([]);
    expect(leftOut("const x = price !== null && open;")).toEqual([]);
    expect(leftOut("const x = pages > 1 && Number.isFinite(left);")).toEqual([]);
    expect(leftOut('const x = typeof v === "number" && Number.isFinite(v) && v > 3;')).toHaveLength(2);
  });
});

describe("what another mutant says already", () => {
  it("always and never, where a side alone is judged", () => {
    expect(judged("if (a && b) f;")).toEqual(["a && b => false", "a && b => a", "a && b => b"]);
    expect(judged("if (a || b) f;")).toEqual(["a || b => true", "a || b => a", "a || b => b"]);
  });
  it("the last of three alone", () => expect(judged("const x = a && b && c;")).toEqual(["a && b && c => a && b", "a && b => a", "a && b => b"]));
});
