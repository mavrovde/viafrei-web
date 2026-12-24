/** The product code knows no source by name outside `scripts/source-names.allow.json` (`scripts/source-names.ts`). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALLOW_PATH, judge, namesIn, scan, type Allowed } from "../scripts/source-names.js";

const IDS = new Set(["afir_acme_stat", "autobahn", "osm"]);

describe("source names in the product code", () => {
  it("stands clean on this tree, and read enough of it to judge", { timeout: 60_000 }, () => {
    const s = scan();
    expect(s.ids).toBeGreaterThan(300);
    expect(s.files).toBeGreaterThan(200);
    expect(judge(s.found, JSON.parse(readFileSync(ALLOW_PATH, "utf8")) as Allowed)).toEqual([]);
  });
  it("finds an id in a string, a template, a key and a stem, and not in a comment or inside a word", () => {
    const names = (code: string): string[] => namesIn("src/x.ts", code, IDS).map((f) => f.id);
    expect(names('const a = "afir_acme_stat";')).toEqual(["afir_acme_stat"]);
    expect(names("const a = `x afir_acme_stat ${b}`;")).toEqual(["afir_acme_stat"]);
    expect(names("const a = { afir_acme_stat: 1 };")).toEqual(["afir_acme_stat"]);
    expect(names('f.startsWith("afir_");')).toEqual(["afir_"]);
    expect(names('// afir_acme_stat\nconst a = "die autobahn ist frei";')).toEqual([]);
    expect(names('const a = "autobahn";')).toEqual(["autobahn"]);
  });
  it("fails on a new name, on an exception nothing uses and on one without a reason", () => {
    const found = [{ file: "src/x.ts", line: 3, id: "osm" }];
    expect(judge(found, {})).toHaveLength(1);
    expect(judge(found, { "src/x.ts": { ids: ["osm"], why: "the map licence owes its own block" } })).toEqual([]);
    expect(judge(found, { "src/x.ts": { ids: ["osm", "autobahn"], why: "the map licence owes its own block" } })).toHaveLength(1);
    expect(judge(found, { "src/x.ts": { ids: ["osm"], why: "" } })).toHaveLength(1);
  });
});
