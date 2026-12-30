/**
 * Data-steward ruling FS-2026-11-06 on the shell's folds of examples (`src/lib/fold-credits.ts`): the connect page's
 * further questions and live cards, the home's moments. FS5 (fuel never folds) and FS8 (a class the ruling
 * did not read never folds). A folded answer ends in its own line of sources, as every answer does.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { mayFold, splitFold } from "../src/lib/fold-credits.js";
import { CONNECT_PROMPTS, answerFor } from "../src/site/connect-prompts.js";
import { connectExamples } from "../src/site/live-examples.js";
import { MOMENTS } from "../src/site/examples.js";

describe("FS-2026-11-06 for the shell's example folds", () => {
  it("FS5/FS8/FS12: fuel never folds; a ruled credit does, the Autobahn GmbH's and Chargepool's too", () => {
    expect(mayFold(["tankerkoenig"])).toBe(false);
    expect(mayFold(["db_stada", "tankerkoenig_hist"])).toBe(false);
    // FS12 (2026-11-06): the two classes FS8 held back fold with their data
    expect(mayFold(["autobahn"])).toBe(true);
    expect(mayFold(["mobilithek_afir_chargepool"])).toBe(true);
    expect(mayFold(["db_stada", "delfi_static"])).toBe(true);
    expect(mayFold([])).toBe(true);
  });

  it("splitFold: the first n stand open, so does every later one that may not fold, in its place; the rest fold in order", () => {
    const xs = [["db_stada"], ["db_stada"], ["tankerkoenig_hist"], ["delfi_static"], ["tankerkoenig"], ["autobahn"]];
    const { open, folded } = splitFold(xs, 1, (x) => x);
    expect(open).toEqual([["db_stada"], ["tankerkoenig_hist"], ["tankerkoenig"]]);
    expect(folded).toEqual([["db_stada"], ["delfi_static"], ["autobahn"]]);
  });

  it("the connect page folds no fuel example", () => {
    const cards = splitFold(connectExamples(new Date()), 3, (e) => e.credits);
    for (const e of cards.folded) expect(mayFold(e.credits), e.key).toBe(true);
    for (const k of ["fuelcity", "fuelroad"]) expect(cards.folded.map((e) => e.key)).not.toContain(k);
    const prompts = splitFold(CONNECT_PROMPTS, 3, (p) => answerFor(p, "de").credits);
    for (const p of prompts.folded) expect(mayFold(answerFor(p, "de").credits)).toBe(true);
  });

  it("the home's moments: the rule is applied to each", () => {
    const day = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "components", "Day.astro"), "utf8");
    expect(day).toContain("const folded = n >= DAY_OPEN && mayFold(firstIds(m));");
    // FS12: a moment crediting the Autobahn GmbH folds like any other
    expect(MOMENTS.some((m) => m.answers[0].credits.includes("autobahn") && mayFold(m.answers[0].credits))).toBe(true);
  });
});
