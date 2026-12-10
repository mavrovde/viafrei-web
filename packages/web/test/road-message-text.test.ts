/**
 * A traffic message's own text on the place's road card (api-relA-int f28668fd): the publisher's `description` and the
 * API's `descriptionTranslation`, written as prod web 0.11.7's digest road card wrote them — the German text on the
 * German page (folded when long), never German words elsewhere: the translation with "Original (German) →", else
 * "Text only in German →" (and "translation pending"), linked to the row on the place's German page — and the note
 * with the models' credit under a list that shows a translation. The place page names itself to `listRoadConditions`
 * (`place`, at most 80 characters).
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { MESSAGE_FOLD_CHARS, OPUS_MT_CREDIT, messageTextHtml, translatedNoteHtml, type MessageTranslation } from "../src/blocks/entry.js";
import { ROAD_PLACE_MAX, placeParam } from "../src/blocks/place-cards.js";
import { slugCardsFromApi } from "../src/lib/place-api.js";
import { API_BASE, createApiMock, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: { situations: Record<string, unknown>[] } & Record<string, unknown>; meta: Record<string, unknown> };
const roads = (): Env => {
  const s = snapshotOf<Env>("listRoadConditions");
  if (s === undefined) throw new Error("no recorded listRoadConditions");
  return structuredClone(s);
};
/** The text of the first element `sel` matches, or null when none does. */
const tx = (html: Parameters<typeof first>[0], sel: string): string | null => {
  const e = first(html, sel);
  return e === null ? null : text(e);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const tr = (state: MessageTranslation["state"], t: string | null, machine = true): MessageTranslation => ({ language: "en", machine, state, text: t });
const SHORT = "Vollsperrung wegen eines Unfalls.";
const LONG = `${"Die Fahrbahn ist zwischen den Anschlussstellen gesperrt. ".repeat(4)}Bitte umfahren Sie den Bereich.`;
const sit = (o: Partial<{ headline: string; description: string | null; descriptionTranslation: MessageTranslation | null }>) => ({ headline: "A1", description: SHORT, ...o });

describe("a message's own text (messageTextHtml)", () => {
  it("is the whole German text on the German page, folded after its first sentence when long", () => {
    const de = BLOCKS_COPY.de.entries;
    expect(messageTextHtml("de", sit({}), "/de/place/koeln#pr-0")).toEqual({ line: `${de.wording}: <q>A1 — ${SHORT}</q>`, fold: "" });
    const long = messageTextHtml("de", sit({ headline: "", description: LONG }), null);
    expect(LONG.length).toBeGreaterThan(MESSAGE_FOLD_CHARS);
    expect(tx(long?.line ?? "", "q")).toBe("Die Fahrbahn ist zwischen den Anschlussstellen gesperrt. …");
    expect(tx(long?.fold ?? "", "summary.pcard__moresum")).toBe(de.fullText);
    expect(tx(long?.fold ?? "", ".pcard__morebody q")).toBe(LONG);
  });

  it("is the translation on another page, with its German original linked; never the German words", () => {
    const en = BLOCKS_COPY.en.entries;
    const done = messageTextHtml("en", sit({ descriptionTranslation: tr("done", "Full closure after an accident.") }), "/de/place/koeln#pr-0");
    expect(done?.line).not.toContain("Vollsperrung");
    expect(tx(done?.line ?? "", ".entry__machine")).toBe(en.autoTranslation);
    expect(first(done?.line ?? "", "q")?.attrs["lang"]).toBe("en");
    const link = first(done?.line ?? "", ".entry__original a");
    expect(link?.attrs["href"]).toBe("/de/place/koeln#pr-0");
    expect(link?.attrs["hreflang"]).toBe("de");
    expect(tx(done?.line ?? "", ".entry__original a")).toBe(`${en.originalGerman} →`);
  });

  it("says the text is German only while pending, for none and with no translation — linked, never quoted", () => {
    const en = BLOCKS_COPY.en.entries;
    for (const t of [tr("pending", null), tr("none", null), null, tr("done", "  ")]) {
      const r = messageTextHtml("en", sit({ descriptionTranslation: t }), "/de/place/koeln#pr-1");
      expect(r?.line).not.toContain("Vollsperrung");
      expect(all(r?.line ?? "", "q")).toHaveLength(0);
      expect(tx(r?.line ?? "", "a")).toBe(`${en.germanOnlyText} →`);
      expect(all(r?.line ?? "", ".entry__pending")).toHaveLength(t?.state === "pending" ? 1 : 0);
    }
    // off a place page there is no German row to link
    expect(all(messageTextHtml("en", sit({}), null)?.line ?? "", "a")).toHaveLength(0);
  });

  it("is none without a description: the entry keeps its shared wording line", () => {
    expect(messageTextHtml("de", sit({ description: null }), null)).toBeNull();
    expect(messageTextHtml("en", sit({ description: " " }), null)).toBeNull();
  });

  it("says under the list that a translation is ours, with the models' credit when the engine made it", () => {
    expect(translatedNoteHtml("de", [sit({ descriptionTranslation: tr("done", "x") })])).toBeNull();
    expect(translatedNoteHtml("en", [sit({ descriptionTranslation: tr("pending", null) })])).toBeNull();
    const human = translatedNoteHtml("en", [sit({ descriptionTranslation: tr("done", "x", false) })]) ?? "";
    expect(human).toBe(BLOCKS_COPY.en.entries.translatedNote);
    const machine = translatedNoteHtml("en", [sit({ descriptionTranslation: tr("done", "x") })]) ?? "";
    expect(tx(machine, 'span[lang="en"]')).toBe(OPUS_MT_CREDIT);
    expect(first(machine, 'a[rel="license noopener"]')?.attrs["href"]).toBe("https://creativecommons.org/licenses/by/4.0/");
  });
});

describe("listRoadConditions' place (placeParam)", () => {
  it("names the place, trimmed and cut to the schema's maximum at a whole character; nothing without a name", () => {
    expect(placeParam("Köln")).toEqual({ place: "Köln" });
    expect(placeParam(undefined)).toEqual({});
    expect(placeParam("  ")).toEqual({});
    const long = placeParam(`${"ü".repeat(ROAD_PLACE_MAX - 1)}🚗x`).place ?? "";
    expect([...long]).toHaveLength(ROAD_PLACE_MAX);
    expect(ROAD_PLACE_MAX).toBe(80);
  });
});

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});

describe("the place page's road card", () => {
  const page = async (lang: "de" | "en", bundle: boolean) => {
    const r = roads();
    const [s0] = r.data.situations;
    if (s0 === undefined) throw new Error("no recorded situation");
    r.data.situations[0] = { ...s0, description: SHORT, ...(lang === "de" ? {} : { descriptionTranslation: tr("done", "Full closure after an accident.") }) };
    const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listRoadConditions: () => ok(r) } });
    mocks.push(m);
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const a = await slugCardsFromApi(lang, "koeln", { cache, cardsBundle: bundle });
    if (a.kind !== "place") throw new Error(`no place: ${a.kind}`);
    return { m, html: a.place.html };
  };

  it("names its place on every listRoadConditions read it makes", async () => {
    const { m } = await page("de", false);
    const places = m.calls.filter((c) => c.operationId === "listRoadConditions").map((c) => c.url.searchParams.get("place"));
    expect(places.length).toBeGreaterThan(0);
    expect(new Set(places)).toEqual(new Set(["Köln"]));
  });

  it("prints the message's translation on the English page, linked to its row on the German page, with the note", async () => {
    const { html } = await page("en", false);
    const row = first(html, "#pcard-roads #pr-0");
    if (row === null) throw new Error("no road row");
    expect(tx(row, ".entry__wording q")).toBe("Full closure after an accident.");
    expect(first(row, ".entry__original a")?.attrs["href"]).toBe("/de/place/koeln#pr-0");
    expect(all(html, "#pcard-roads .pcard__note").map((p) => text(p)).some((t) => t.startsWith(BLOCKS_COPY.en.entries.translatedNote))).toBe(true);
  });

  it("prints the German text on the German page", async () => {
    const { html } = await page("de", false);
    expect(tx(html, "#pcard-roads #pr-0 .entry__wording q")).toContain(SHORT);
  });
});
