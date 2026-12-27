/** The tests the mutation check's own test judges `rule.ts` by; they pass as they are, so the suite runs them too. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { askedBy, countDown, enter, firstNames, LIMIT } from "./rule.js";

describe("the rule", () => {
  let names: string[] = [];
  beforeEach(() => void (names = ["d", "b", "a", "c"]));

  it("takes the first three of the alphabet", () => {
    expect(firstNames(names)).toEqual(["a", "b", "c"]);
    names.length = 0; // a repeated test finds its names again: its hooks are repeated with it
  });
  it("holds its limit", () => expect(LIMIT).toBe(3));
  it("counts down on a clock of its own", () => {
    vi.useFakeTimers();
    expect([countDown(2), countDown(0)]).toEqual([0, 0]);
    vi.useRealTimers();
  });
  // a mutant that leaves one open passes the first of these two, and keeps the second out though nothing is wrong with it
  it("lets one in", () => expect(enter(99)).toBe(true));
  it("lets one in after another, and none past the most", () => expect([enter(1), enter(1), enter(0)]).toEqual([true, true, false]));
  // true only the first time in a loaded file: it may not judge while the file stays loaded
  it("counts who asks", () => {
    firstNames(names, "me");
    expect(askedBy()).toBe(1);
  });
});
