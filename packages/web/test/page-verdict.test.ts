/** How the checks of the pages end (scripts/verdict.ts), and how the latency check judges a round (scripts/latency.ts). */
import { describe, expect, it } from "vitest";
import { N, judgeRound } from "../scripts/latency.js";
import { PageFault, ending, type Judged } from "../scripts/verdict.js";

describe("the ending of a check", () => {
  const right: Judged = { code: 0, lines: ["all right"] };
  const wrong: Judged = { code: 1, lines: ["a page is wrong"] };
  const none: Judged = { code: 2, lines: ["no page was read"] };
  const end = (met: unknown, judged: Judged): { code: number; said: string[] } => {
    const said: string[] = [];
    return { code: ending("weight", met, judged, (l) => said.push(l)), said };
  };
  it("without an error it is the judgement", () => {
    for (const j of [right, wrong, none]) expect(end(undefined, j)).toEqual({ code: j.code, said: j.lines });
  });
  it("an error is could not check, and what was right or unread before it is not said", () => {
    for (const j of [right, none]) expect(end(new Error("no answer"), j)).toEqual({ code: 2, said: ["✗ weight: could not check — no answer"] });
  });
  it("a page found wrong outranks the error, and both are said", () => {
    expect(end(new Error("no answer"), wrong)).toEqual({ code: 1, said: ["✗ weight: could not check — no answer", "a page is wrong"] });
  });
  it("a page that did not render is wrong by itself", () => {
    expect(end(new PageFault("no map"), right)).toEqual({ code: 1, said: ["✗ weight: no map"] });
  });
});

describe("a latency round", () => {
  const of = (n: number, ms: number): number[] => Array.from({ length: n }, () => ms);
  it("is right with every sample inside the bound, the bound itself included", () => {
    expect(judgeRound("healthy", { ms: of(N, 300), bad: 0 }, 300)).toEqual({ code: 0, lines: ["  healthy: 200 requests, p95 300 ms (bound 300), 0 not a 200"] });
  });
  it("is wrong over the bound, or with an answer that is no 200", () => {
    const over = judgeRound("suggest", { ms: of(N, 301), bad: 0 }, 300);
    expect(over.code).toBe(1);
    expect(over.lines[1]).toBe("✗ suggest: p95 301 ms (bound 300), 0 not a 200");
    expect(judgeRound("suggest", { ms: of(N, 1), bad: 1 }, 300)).toMatchObject({ code: 1, lines: [expect.any(String), "✗ suggest: p95 1 ms (bound 300), 1 not a 200"] });
  });
  it("could not be checked with fewer samples, or none", () => {
    expect(judgeRound("suggest", { ms: of(N - 1, 1), bad: 0 }, 300)).toEqual({ code: 2, lines: ["✗ latency: could not check — suggest: 199 of 200 samples", "  suggest: 199 requests, p95 1 ms (bound 300), 0 not a 200"] });
    expect(judgeRound("suggest", { ms: [], bad: 0 }, 300)).toEqual({ code: 2, lines: ["✗ latency: could not check — suggest: 0 of 200 samples"] });
  });
  it("short and over the bound is wrong, and says both", () => {
    const both = judgeRound("suggest", { ms: of(3, 900), bad: 0 }, 300);
    expect(both.code).toBe(1);
    expect(both.lines).toHaveLength(3);
  });
});
