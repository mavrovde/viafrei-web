/**
 * No JSON file of the site's sources names a key twice in one object. `JSON.parse` keeps the LAST of two equal keys
 * without a word, so a second block of the same name silently replaces the first: a merge once left a second, shorter
 * `mw.ampel.how` in all 22 copy files, the motorway page read undefined words and every motorway page answered 404.
 * The check reads the files' text, not their parsed values, and it can say NO (the planted duplicate below).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Every key named twice in one object, as `path.to.key` (an array's items by index); [] when there is none. */
function duplicateKeys(text: string): string[] {
  const out: string[] = [];
  // one frame per open object or array: the keys seen (objects only), the path to it, the next index (arrays only)
  const stack: { keys: Set<string> | null; path: string; index: number }[] = [];
  let pending: string | null = null;
  const childPath = (): string => {
    const top = stack[stack.length - 1];
    if (top === undefined) return "";
    const part = top.keys === null ? String(top.index++) : (pending ?? "");
    return top.path === "" ? part : `${top.path}.${part}`;
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      const raw = text.slice(i, j + 1);
      i = j + 1;
      let k = i;
      while (k < text.length && /\s/u.test(text[k]!)) k++;
      const top = stack[stack.length - 1];
      if (text[k] === ":" && top !== undefined && top.keys !== null) {
        const key = JSON.parse(raw) as string;
        if (top.keys.has(key)) out.push(top.path === "" ? key : `${top.path}.${key}`);
        top.keys.add(key);
        pending = key;
        i = k + 1;
      } else if (top !== undefined && top.keys === null) childPath();
      continue;
    }
    if (ch === "{" || ch === "[") {
      const path = childPath();
      stack.push({ keys: ch === "{" ? new Set() : null, path, index: 0 });
    } else if (ch === "}" || ch === "]") stack.pop();
    else if (/[-\dtfn]/u.test(ch) && stack[stack.length - 1]?.keys === null) {
      // a bare value in an array (number, true, false, null): count it, skip its characters
      childPath();
      while (i + 1 < text.length && /[-+.\deEa-z]/u.test(text[i + 1]!)) i++;
    }
    i++;
  }
  return out;
}

const ROOTS = ["../src", "../../design/src"].map((r) => fileURLToPath(new URL(r, import.meta.url)));
const jsonFiles = ROOTS.flatMap((root) =>
  (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith(".json")).map((f) => join(root, f)),
);

describe("no copy or data file names a key twice in one object", () => {
  it("the check can say NO: a planted duplicate, nested and at the top, is named by its path", () => {
    expect(duplicateKeys('{"mw":{"ampel":{"how":{"head":"a"},"x":[1,{"y":1,"y":2}],"how":{"head":"b"}}},"z":0,"z":1}')).toEqual(["mw.ampel.x.1.y", "mw.ampel.how", "z"]);
    expect(duplicateKeys('{"a":{"k":1},"b":{"k":2},"s":"\\"k\\": 1, \\"k\\": 2"}')).toEqual([]);
  });
  it("finds the site's JSON files (the 22 copy catalogues among them)", () => {
    expect(jsonFiles.filter((f) => /[/\\]blocks[/\\]copy[/\\][a-z]{2}\.json$/u.test(f))).toHaveLength(22);
  });
  it.each(jsonFiles.map((f) => [f.slice(f.indexOf("packages")), f]))("%s", (_name, f) => {
    expect(duplicateKeys(readFileSync(f, "utf8"))).toEqual([]);
  });
});
