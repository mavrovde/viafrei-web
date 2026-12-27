/** The place bar's suggestions (`src/location/island/suggest.ts`): when they are asked for, and which answer is shown. */
import { describe, expect, it } from "vitest";
import { held, visit, WORDS, type Reply, type Visit } from "./island-visit-335.js";

describe("the suggestions", () => {
  const LIST = '<div class="place-suggest"><a class="place-opt" href="?at=plz:34121">34121</a><a class="place-opt" href="?at=plz:34123">34123</a></div>';
  const suggesting = (...answers: readonly (Reply | Promise<Reply>)[]): Promise<Visit> => visit({ reply: (_, n) => answers[Math.min(n, answers.length - 1)]! });
  const listed = (v: Visit): number => v.el("place-hresults").querySelectorAll("a.place-opt").length;
  /** Types each text and lets the field rest. */
  const search = async (v: Visit, ...texts: readonly string[]): Promise<void> => {
    for (const text of texts) {
      await v.type(text);
      await v.pass(v.config.suggestMs);
    }
  };

  it("are asked for once the field has rested, for what it says then", async () => {
    const v = await suggesting({ body: LIST });
    await v.type("kas");
    await v.type(" kassel ");
    expect(await v.pass(v.config.suggestMs)).toBe(1);
    expect(v.asks).toEqual([{ url: "/fragment/suggest", body: { q: "kassel", lang: "de" } }]);
    expect([listed(v), v.text("place-hstatus"), v.told("vf:suggested"), v.text("place-live")]).toEqual([2, WORDS.found.replace("{n}", "2"), [{ n: 2 }], ""]);
    // the same text again is no new question
    await search(v, "kassel");
    expect(v.asks).toHaveLength(1);
  });

  it("close with a field of less than two letters, and are asked for anew after it", async () => {
    const v = await suggesting({ body: LIST });
    for (const text of ["ka", " k ", "ka"]) {
      await search(v, text);
      expect([listed(v), v.text("place-hstatus") !== ""], text).toEqual(text === "ka" ? [2, true] : [0, false]);
    }
    await search(v, "x".repeat(81));
    expect(v.asks).toHaveLength(2);
  });

  it("that come late, fail, or are no list of ours show nothing of themselves", async () => {
    const answer = held<Reply>();
    const late = await suggesting(answer.given, { body: LIST });
    await search(late, "kas", "kass");
    await answer.give({ body: '<div class="place-suggest"></div>' });
    expect([listed(late), late.told("vf:suggested")]).toEqual([2, [{ n: 2 }]]);
    for (const wrong of [{ body: '<p><a class="place-opt" href="#">x</a></p>' }, { status: 503, body: LIST }]) {
      const v = await suggesting({ body: LIST }, wrong);
      await search(v, "kas", "kass");
      expect([listed(v), v.text("place-hstatus"), v.told("vf:suggested")]).toEqual([0, "", [{ n: 2 }, { n: 0 }]]);
    }
    const broken = await suggesting({ body: LIST }, "none");
    await search(broken, "kas", "kass");
    expect([listed(broken), broken.told("vf:suggested")]).toEqual([2, [{ n: 2 }]]);
  });
});
