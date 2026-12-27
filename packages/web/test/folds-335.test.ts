/** The folds of a card (`src/shared/folds.ts`): what is given as text stays text, in the line, the link and the attributes. */
import { describe, expect, it } from "vitest";
import { stepFold } from "../src/shared/folds.js";

describe("a step of a list", () => {
  it("writes its label, its addresses and its words as text, never as markup", () => {
    const out = stepFold('<b>"mehr"</b>', '/fragment/x?a=1&b="2"', "/de/x?<i>", { loaded: "<u>da</u>", refreshed: '"neu"', failed: "<s>nein</s>" });
    expect(out).not.toMatch(/<(?:b|i|u|s)>/);
    expect(out.match(/&lt;b&gt;&quot;mehr&quot;&lt;\/b&gt;/g)).toHaveLength(2);
    expect(out).toContain('data-more="/fragment/x?a=1&amp;b=&quot;2&quot;"');
  });
});
