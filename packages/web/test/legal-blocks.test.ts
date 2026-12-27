/** How a legal text is printed (#335): its forms, its conditions and its slots, and that a gap throws instead of being served. */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { blocksHtml, fillSlots } from "../src/legal/blocks.js";
import { noticeOf } from "./privacy-notice.js";

describe("legal/blocks", () => {
  it("prints each form with its id, a box named by its own heading", () => {
    const html = blocksHtml({}, [{ id: "a", h2: "Zwei" }, { ul: ["x", "y"] }, { id: "s", section: [{ p: "in" }] }, { id: "b", box: [{ id: "b-h", h3: "Kasten" }] }]);
    expect(all(html, "h2#a").map(text)).toEqual(["Zwei"]);
    expect(all(html, "ul li").map(text)).toEqual(["x", "y"]);
    expect(all(html, "section#s p").map(text)).toEqual(["in"]);
    expect(all(html, "section#b").map((x) => x.attrs["aria-labelledby"])).toEqual(["b-h"]);
  });

  it("shows a block and a part of a paragraph only while their condition holds", () => {
    const blocks = [{ when: "on", p: "ganz" }, { p: ["immer", { when: "on", html: " an" }, { when: "off", html: " aus" }] }];
    const said = (on: boolean): readonly string[] => all(blocksHtml({ on, off: !on }, blocks), "p").map(text);
    expect(said(true)).toEqual(["ganz", "immer an"]);
    expect(said(false)).toEqual(["immer aus"]);
  });

  it("throws on a condition, a form or a slot nobody knows", () => {
    expect(() => blocksHtml({}, [{ when: "onn", p: "x" }])).toThrow(/no condition "onn"/u);
    expect(() => blocksHtml({}, [{ id: "x" }])).toThrow(/no known form/u);
    expect(() => blocksHtml({}, [{ box: [] }])).toThrow(/no known form/u);
    expect(() => fillSlots("{nam}", { name: "x" })).toThrow(/no value for \{nam\}/u);
  });

  it("escapes a value and never reads it for slots", () => {
    expect(fillSlots("{a}{b}", { a: "<{b}>", b: "&" })).toBe("&lt;{b}&gt;&amp;");
  });

  it("the notice has one place for the withdraw control with a tag, and none without", () => {
    expect(noticeOf().split("{withdraw}")).toHaveLength(2);
    expect(noticeOf({ analytics: false })).not.toContain("{withdraw}");
  });
});
