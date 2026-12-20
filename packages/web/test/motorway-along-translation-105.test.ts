/**
 * The messages card along a motorway reads the API's translation of a message's detail (`detailTranslation`,
 * viafrei-api#105 A1): on a page in another language the translated detail, marked automatic and linked to the row's
 * German original, with the translation's note under the list; while it is made the German-only line marked pending;
 * and, as #105 K3 asks, the page byte for byte as before when the answer carries no translation, or one that is none,
 * and on the German page whatever it carries. Rows are the contract's examples, with SYNTHETIC translations.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { OPUS_MT_CREDIT } from "../src/blocks/entry.js";
import {
  detailTranslationOf,
  messageDetailHtml,
  messagesCard,
} from "../src/blocks/motorway-along.js";
import { exampleOf } from "./api-mock.js";

type Envelope = { data: Record<string, unknown>; meta: BlockRead["meta"] };
const NOW = new Date("2026-03-30T08:00:00Z");
const example = exampleOf<Envelope>("listMotorwayAlong", "messages");
const items = (example.data["messages"] as { items: Record<string, unknown>[] })
  .items;
const base = items[0] ?? {};
const card = (
  lang: Parameters<typeof messagesCard>[0],
  rows: readonly Record<string, unknown>[],
): string =>
  messagesCard(
    lang,
    "A101",
    {
      data: {
        ...example.data,
        messages: {
          outcome: "ok",
          items: rows,
          detours: [],
          policeSight: [],
          toldByLand: 0,
          truncated: false,
        },
      },
      meta: { ...example.meta, notesByFamily: {} },
      heldMs: 0,
      stale: false,
    },
    NOW,
  );
const DETAIL = "Gegenstände auf der Fahrbahn";
const done = {
  state: "done",
  language: "en",
  machine: true,
  text: "Objects on the carriageway",
};

describe("the messages card's translated detail (viafrei-api#105 A1)", () => {
  it("shows the translated detail on another page, marked automatic, linked to the row on the German page, and the note with the models' credit", () => {
    const html = card("en", [
      { ...base, detail: DETAIL, detailTranslation: done },
    ]);
    expect(text(first(html, "#mw-m0 q") ?? { text: "" })).toBe(
      "Objects on the carriageway",
    );
    expect(first(html, "#mw-m0 q")?.attrs["lang"]).toBe("en");
    expect(text(first(html, "#mw-m0 .entry__machine") ?? { text: "" })).toBe(
      BLOCKS_COPY.en.entries.autoTranslation,
    );
    expect(
      all(html, "#mw-m0 .entry__original a").map((a) => a.attrs["href"]),
    ).toEqual([expect.stringMatching(/#mw-m0$/u)]);
    expect(
      all(html, "#mw-m0 .entry__original a").map((a) => a.attrs["hreflang"]),
    ).toEqual(["de"]);
    expect(html).not.toContain(DETAIL);
    expect(html).toContain(BLOCKS_COPY.en.entries.translatedNote);
    expect(html).toContain(OPUS_MT_CREDIT);
  });

  it("folds a long translation after its first sentence, the whole text behind the fold", () => {
    const long = `${"Objects lie on the carriageway near the junction. ".repeat(4)}Drive with care.`;
    const html = card("en", [
      { ...base, detail: DETAIL, detailTranslation: { ...done, text: long } },
    ]);
    expect(first(html, "#mw-m0 .pcard__more")).not.toBeNull();
    expect(text(first(html, "#mw-m0 .pcard__morebody q") ?? { text: "" })).toBe(
      long,
    );
  });

  it("says the text is German only and pending while the translation is made, never the German words, and no note", () => {
    const html = card("en", [
      {
        ...base,
        detail: DETAIL,
        detailTranslation: {
          state: "pending",
          language: "en",
          machine: false,
          text: null,
        },
      },
    ]);
    expect(first(html, "#mw-m0 q")).toBeNull();
    expect(text(first(html, "#mw-m0 .entry__pending") ?? { text: "" })).toBe(
      BLOCKS_COPY.en.entries.translationPending,
    );
    expect(html).toContain(BLOCKS_COPY.en.entries.germanOnlyText);
    expect(html).not.toContain(DETAIL);
    expect(html).not.toContain(BLOCKS_COPY.en.entries.translatedNote);
  });

  it("K3: the page is byte for byte as before with no translation, one that is none, on the German page, or with no detail", () => {
    const plain = { ...base, detail: DETAIL };
    for (const lang of ["en", "pl", "tr"] as const) {
      const before = card(lang, [plain]);
      expect(
        card(lang, [
          {
            ...plain,
            detailTranslation: {
              state: "none",
              language: lang,
              machine: false,
              text: null,
            },
          },
        ]),
      ).toBe(before);
      expect(
        card(lang, [{ ...plain, detailTranslation: { state: "odd" } }]),
      ).toBe(before);
      expect(card(lang, [{ ...plain, detailTranslation: "done" }])).toBe(
        before,
      );
      expect(card(lang, [{ ...base, detail: null }])).toBe(
        card(lang, [{ ...base, detail: null, detailTranslation: done }]),
      );
    }
    expect(card("de", [{ ...plain, detailTranslation: done }])).toBe(
      card("de", [plain]),
    );
  });

  it("has no line for a message whose detail is absent, not a text, or white space alone (messageTextHtml says null)", () => {
    for (const detail of [undefined, null, 7, "", "  \n\t "]) {
      expect(messageDetailHtml("en", "A101", { detail, detailTranslation: done }, 0)).toEqual({ line: "", fold: "" });
      expect(messageDetailHtml("en", "A101", { detail, detailTranslation: { state: "pending", language: "en", machine: false, text: null } }, 0)).toEqual({ line: "", fold: "" });
    }
  });

  it("reads the translation's fields defensively and keeps a done one with no text off the page", () => {
    expect(
      detailTranslationOf({
        detailTranslation: { state: "done", text: 3, machine: "yes" },
      }),
    ).toEqual({ state: "done", language: "", machine: false, text: null });
    expect(detailTranslationOf({})).toBeNull();
    const html = card("en", [
      { ...base, detail: DETAIL, detailTranslation: { ...done, text: " " } },
    ]);
    expect(html).not.toContain(BLOCKS_COPY.en.entries.translatedNote);
    expect(html).toContain(BLOCKS_COPY.en.entries.germanOnlyText);
    expect(
      messageDetailHtml(
        "en",
        "A101",
        { detail: DETAIL, detailTranslation: done },
        4,
      ).line,
    ).toContain("#mw-m4");
    expect(
      messageDetailHtml(
        "en",
        "A101",
        { detail: DETAIL, detailTranslation: done, kind: 7 },
        0,
      ).line,
    ).toContain("Objects on the carriageway");
  });
});
