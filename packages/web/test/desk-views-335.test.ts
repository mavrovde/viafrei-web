/** What the desktop's first paint decides (`src/features/desk`), apart from the text of its rules. */
import { describe, expect, it } from "vitest";
import { deskFirstPaintCss, selectorGroups, selectorList } from "../src/features/desk/first-paint.js";
import { DESK_PAGES, type DeskConfig } from "../src/features/desk/pages.js";

const config = (fold: string, cap: DeskConfig["cap"] = []): DeskConfig => ({ fold, cap, map: "#m", more: "", named: "" });

describe("the selectors of a page", () => {
  it("a list is split at its own commas, never inside a bracket", () => {
    expect(selectorList("a, b:not(c, d:is(e, f)) ,, g")).toEqual(["a", "b:not(c, d:is(e, f))", "g"]);
    expect(selectorList("")).toEqual([]);
  });

  it("the place's cards stand in a group of their own, before the page's sections", () => {
    expect(selectorGroups("#x, .place__cards > .a, #y, .place__cards > .b")).toEqual([".place__cards > :is(.a, .b)", ":is(#x, #y)"]);
    expect(selectorGroups("#x")).toEqual(["#x"]);
    expect(selectorGroups("")).toEqual([]);
  });

  it("every page names what it folds or cuts, and the map its marks stand in", () => {
    for (const [scope, c] of DESK_PAGES) expect([selectorList(c.fold).length > 0 || c.cap.length > 0, c.map !== ""], scope).toEqual([true, true]);
  });
});

describe("the rules before the script has run", () => {
  it("a page that folds and cuts nothing has none", () => {
    expect(deskFirstPaintCss([["x", config("")]])).not.toContain(".desk--x");
  });

  it("a card with a fold of its own is closed by that alone, another section by either", () => {
    const rules = (fold: string): boolean => deskFirstPaintCss([["x", config(fold)]]).includes(":not(:has(> details.fold))");
    expect([rules(".place__cards > .a:has(> .pcard__fold)"), rules("#x")]).toEqual([false, true]);
  });

  it("a list cut to its rows hides the next one on, and keeps the button's line only where there is one", () => {
    const css = deskFirstPaintCss([["x", config("", [["ol.l", 2]])]]);
    expect(css).toContain("ol.l > :nth-child(n+3) { display: none; }");
    expect(css).toContain("ol.l:has(> :nth-child(3))::after {");
  });
});
