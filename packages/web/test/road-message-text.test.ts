/**
 * A traffic message's own text on the place's road card (viafrei-api 2.10.2-53-g6ed66845): the publisher's
 * `description` and the API's `descriptionTranslation`, written as prod web 0.11.7's road card wrote them — the
 * description alone on the German page (folded when long; the headline stays in the row's what line), never German
 * words elsewhere: the translation with "Original (German) →", else "Text only in German →" (and "translation
 * pending"), linked to the row on the place's German page by the event's own anchor (`m-<FNV-1a(eventKey)>`) — and the
 * note with the models' credit under a list that shows a translation. The place page names itself to
 * `listRoadConditions` (`place`, at most the contract's maxLength), on its own read and through the bundle's `city`.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { MESSAGE_FOLD_CHARS, messageAnchor, messageTextHtml, translatedNoteHtml } from "../src/features/situation/message.js";
import type { Situation } from "../src/features/situation/situation.js";
import { OPUS_MT_CREDIT, type MessageTranslation } from "../src/shared/translation.js";
import { ROAD_PLACE_MAX, placeParam } from "../src/features/place/reads.js";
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
type Sit = Pick<Situation, "headline" | "description" | "descriptionTranslation" | "road" | "kind">;
const sit = (o: Partial<Sit>): Sit => ({ headline: "Unfall", description: SHORT, road: "A1", kind: "closure", ...o });

/** `listRoadConditions`' `place` schema in the contract the site was built from. */
const PLACE_SCHEMA = (() => {
  const spec = JSON.parse(readFileSync(new URL("./fixtures/api-openapi.json", import.meta.url), "utf8")) as {
    paths: Record<string, { get?: { operationId?: string; parameters?: { name?: string; schema?: { maxLength?: number } }[] } }>;
  };
  const op = Object.values(spec.paths).find((p) => p.get?.operationId === "listRoadConditions")?.get;
  return op?.parameters?.find((p) => p.name === "place")?.schema;
})();

describe("a message whose translation says the same again", () => {
  it("is quoted in German, not called automatic, and owes no note", () => {
    const same = { description: "A 3 Köln", descriptionTranslation: { language: "en", machine: true, state: "done" as const, text: "A 3  Köln" }, road: "A3", kind: "closure" as const, workFacts: null };
    const line = messageTextHtml("en", same, "/de/x")?.line ?? "";
    expect(all(line, "q").map((q) => [q.attrs["lang"], tx(line, "q")])).toEqual([["de", "A 3 Köln"]]);
    expect(line).not.toContain(BLOCKS_COPY.en.entries.autoTranslation);
    expect(translatedNoteHtml("en", [same])).toBeNull();
  });
});

describe("a message's own text (messageTextHtml)", () => {
  it("is the description alone on the German page, folded after its first sentence when the description is long", () => {
    const de = BLOCKS_COPY.de.entries;
    expect(messageTextHtml("de", sit({}), "/de/place/koeln#m-1")).toEqual({ line: `${de.wording}: <q>${SHORT}</q>`, fold: "" });
    // the fold is measured on the description only: a long headline beside a short description folds nothing
    expect(messageTextHtml("de", sit({ headline: "x".repeat(MESSAGE_FOLD_CHARS * 2) }), null)?.fold).toBe("");
    const long = messageTextHtml("de", sit({ description: LONG }), null);
    expect(LONG.length).toBeGreaterThan(MESSAGE_FOLD_CHARS);
    expect(tx(long?.line ?? "", "q")).toBe("Die Fahrbahn ist zwischen den Anschlussstellen gesperrt. …");
    expect(tx(long?.fold ?? "", "summary.pcard__moresum")).toBe(de.fullText);
    expect(tx(long?.fold ?? "", ".pcard__morebody q")).toBe(LONG);
  });

  it("is the translation on another page, with its German original linked and named for its row; never the German words", () => {
    const en = BLOCKS_COPY.en.entries;
    const done = messageTextHtml("en", sit({ descriptionTranslation: tr("done", "Full closure after an accident.") }), "/de/place/koeln#m-1");
    expect(done?.line).not.toContain("Vollsperrung");
    expect(tx(done?.line ?? "", ".entry__machine")).toBe(en.autoTranslation);
    expect(first(done?.line ?? "", "q")?.attrs["lang"]).toBe("en");
    const link = first(done?.line ?? "", ".entry__original a");
    expect(link?.attrs["href"]).toBe("/de/place/koeln#m-1");
    expect(link?.attrs["hreflang"]).toBe("de");
    expect(link?.attrs["aria-label"]).toBe(`${en.originalGerman}: A1`);
    expect(first(done?.line ?? "", '.entry__original a span[aria-hidden="true"]')).not.toBeNull();
    expect(tx(done?.line ?? "", ".entry__original a")).toBe(`${en.originalGerman} →`);
    // a row off a numbered road is named by its kind
    const kind = messageTextHtml("en", sit({ road: null, descriptionTranslation: tr("done", "x") }), "/de/place/koeln#m-1");
    expect(first(kind?.line ?? "", ".entry__original a")?.attrs["aria-label"]).toBe(`${en.originalGerman}: ${BLOCKS_COPY.en.entries.kinds.closure}`);
  });

  it("says the text is German only while pending, for none and with no translation — linked, never quoted", () => {
    const en = BLOCKS_COPY.en.entries;
    for (const t of [tr("pending", null), tr("none", null), null, tr("done", "  ")]) {
      const r = messageTextHtml("en", sit({ descriptionTranslation: t }), "/de/place/koeln#pr-1");
      expect(r?.line).not.toContain("Vollsperrung");
      expect(all(r?.line ?? "", "q")).toHaveLength(0);
      expect(tx(r?.line ?? "", "a")).toBe(`${en.germanOnlyText} →`);
      expect(first(r?.line ?? "", "a")?.attrs["aria-label"]).toBe(`${en.germanOnlyText}: A1`);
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

  it("anchors a message as prod 0.11.7 did: m- and FNV-1a over its event key", () => {
    expect(messageAnchor("")).toBe("m-811c9dc5");
    expect(messageAnchor("a")).toBe("m-e40c292c");
    expect(messageAnchor("autobahn:A1#1")).toMatch(/^m-[0-9a-f]{8}$/u);
    expect(messageAnchor("autobahn:A1#1")).not.toBe(messageAnchor("autobahn:A1#2"));
  });
});

describe("listRoadConditions' place (placeParam)", () => {
  it("names the place, trimmed and cut to the contract's maxLength at a whole character; nothing without a name", () => {
    expect(PLACE_SCHEMA?.maxLength).toBeTypeOf("number");
    expect(ROAD_PLACE_MAX).toBe(PLACE_SCHEMA?.maxLength);
    expect(placeParam("Köln")).toEqual({ place: "Köln" });
    expect(placeParam(undefined)).toEqual({});
    expect(placeParam("  ")).toEqual({});
    const long = placeParam(`${"ü".repeat(ROAD_PLACE_MAX - 1)}🚗x`).place ?? "";
    expect([...long]).toHaveLength(ROAD_PLACE_MAX);
  });
});

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});

const KEY = "autobahn:A1#4711";
const ANCHOR = messageAnchor(KEY);

describe("the place page's road card", () => {
  /** Köln's page, its first road row a message with an event key (and its translation on a page in another language). */
  const page = async (lang: "de" | "en") => {
    const r = roads();
    const [s0] = r.data.situations;
    if (s0 === undefined) throw new Error("no recorded situation");
    r.data.situations[0] = { ...s0, eventKey: KEY, description: SHORT, ...(lang === "de" ? {} : { descriptionTranslation: tr("done", "Full closure after an accident.") }) };
    // the place each road read was asked with: the bundle's card read the API makes for it
    const places: (string | null)[] = [];
    const m = createApiMock({
      fields: ["StopBoard.slug"],
      respond: {
        listRoadConditions: (url) => {
          places.push(url.searchParams.get("place"));
          return ok(r);
        },
      },
    });
    mocks.push(m);
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const a = await slugCardsFromApi(lang, "koeln", { cache });
    if (a.kind !== "place") throw new Error(`no place: ${a.kind}`);
    return { m, places, html: a.place.html, headline: typeof s0["headline"] === "string" ? s0["headline"] : "", kind: typeof s0["kind"] === "string" ? s0["kind"] : "" };
  };

  it("every road read names the place", async () => {
    const { m, places } = await page("de");
    expect(places.length).toBeGreaterThan(0);
    expect(new Set(places)).toEqual(new Set(["Köln"]));
    // the page reads no road read of its own: the bundle asks for the town, and the API names it
    expect(m.calls.some((c) => c.operationId === "listRoadConditions")).toBe(false);
    expect(m.calls.filter((c) => c.operationId === "listPlaceCards").map((c) => c.url.searchParams.get("city"))).toEqual(["Köln"]);
  });

  it("the English page prints the translation, linked to the same message on the German page, with the note", async () => {
    const { html } = await page("en");
    const row = first(html, `#pcard-roads #${ANCHOR}`);
    if (row === null) throw new Error("no road row at the event's anchor");
    expect(tx(row, ".entry__wording q")).toBe("Full closure after an accident.");
    expect(first(row, ".entry__original a")?.attrs["href"]).toBe(`/de/place/koeln#${ANCHOR}`);
    expect(all(html, "#pcard-roads .pcard__note").map((p) => text(p)).some((t) => t.startsWith(BLOCKS_COPY.en.entries.translatedNote))).toBe(true);
    // a row with no event key keeps its place's anchor (`pr-<its place in the read>`); which rows the card lists is
    // prod 0.11.7's choice (nearest first, at most five), so the read's second row need not be among them
    expect(all(html, "#pcard-roads li[id^='pr-']").length).toBeGreaterThan(0);
  });

  it("the German page quotes the description alone, the headline in the row's what line", async () => {
    const { html, headline, kind } = await page("de");
    const row = first(html, `#pcard-roads #${ANCHOR}`);
    if (row === null) throw new Error("no road row at the event's anchor");
    expect(tx(row, ".entry__wording q")).toBe(SHORT);
    const kinds: Readonly<Record<string, string>> = BLOCKS_COPY.de.entries.kinds;
    expect(headline).not.toBe("");
    expect(tx(row, ".entry__what")).toBe(`${kinds[kind] ?? kinds["other"] ?? ""} · ${headline}`);
  });
});
