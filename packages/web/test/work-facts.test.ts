/**
 * What a city or Land states of its roadworks (viafrei-api#546, `workFacts` of API 2.28.0) in a road row: each figure with
 * its own unit, the hours as hours of work, the reason shortened in the row and whole on opening, the publisher's page
 * under its publisher's name. Every row here is SYNTHETIC.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { entryHtml } from "../src/features/situation/entry.js";
import { translatedNoteHtml } from "../src/features/situation/message.js";
import type { Situation } from "../src/features/situation/situation.js";
import { explanationOf, limitsUnsaidHtml, workFactsHtml, workTranslations } from "../src/blocks/work-facts.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { exampleOf } from "./api-mock.js";

const NOW = new Date("2026-12-25T08:00:00Z");
const none = { remainingWidthM: null, maxWeightT: null, speedLimitKmh: null, hoursText: null, from: null, to: null, closedPaths: null, explanation: null, publisherPage: null };
const row = (workFacts: unknown, o: Partial<Situation> = {}): Situation => ({
  id: "w1", kind: "roadworks", severity: "low", headline: "", description: null, textLanguage: "de", blocked: false, closureScope: null, position: null, directionText: null, location: null, distanceM: 100,
  validity: { from: "2026-12-01T08:00:00Z", until: null }, delayMin: null, lanes: null, sourceFamily: "musterstadt", ...o, workFacts,
}) as unknown as Situation;
const facts = (o: object, more: Partial<Situation> = {}, publisher: string | null = "Musterstadt", lang: "de" | "en" = "de"): string => text(first(`<p>${workFactsHtml(lang, row({ ...none, ...o }, more), publisher, NOW)}</p>`, "p")!);

describe("the facts of roadworks", () => {
  it("each figure with its own unit, the limits first, the hours as the publisher's hours of work", () => {
    expect(facts({ remainingWidthM: 3.25, maxWeightT: 3.5, speedLimitKmh: 30, closedPaths: ["carriageway", "footway", "cycleway"], hoursText: "Mo,Di:  6:00-18:00", from: "Ring", to: "12" }, { lengthM: 909 }))
      .toBe("Restbreite 3,25 m · höchstens 3,5 t · Tempo 30 · Fahrbahn gesperrt · Gehweg gesperrt · Radweg gesperrt · 909 m lang · von Ring bis 12 · Arbeitszeiten laut Herausgeber: Mo,Di: 6:00-18:00");
    for (const o of [{ from: "Ring" }, { to: "Ring" }]) expect(facts(o)).toBe("bei Ring");
  });
  it("what is not published is not said: null, a nought, a path without a word, no facts at all", () => {
    expect(facts({})).toBe("");
    expect(facts({ remainingWidthM: 0, maxWeightT: 0, speedLimitKmh: 0, closedPaths: ["towpath", 7, "toString"], hoursText: " ", from: "", publisherPage: "" }, { lengthM: 0 })).toBe("");
    for (const f of [undefined, null, "x"]) expect(workFactsHtml("de", row(f, { lengthM: 50 }), "M", NOW)).toBe("");
  });
  it.each(LIVE_LANGS)("%s: works still to come never read as closed now, those over close nothing", (lang) => {
    const f = { ...none, closedPaths: ["carriageway", "footway", "cycleway"], maxWeightT: 7 };
    const w = BLOCKS_COPY[lang].entries.workFacts;
    const at = (from: string, until: string | null): string => text(first(`<p>${workFactsHtml(lang, row(f, { validity: { from, until } }), null, NOW)}</p>`, "p")!);
    const weight = fill(w.weight, { n: 7 });
    const list = (p: typeof w.paths): string => [weight, p.carriageway, p.footway, p.cycleway].join(" · ");
    expect(at("2027-04-10T06:00:00Z", "2027-05-01T06:00:00Z")).toBe(list(w.pathsToCome));
    expect(at(NOW.toISOString(), null)).toBe(list(w.paths));
    expect(at("2026-12-01T00:00:00Z", NOW.toISOString())).toBe(weight);
    expect(new Set([...Object.values(w.paths), ...Object.values(w.pathsToCome)]).size).toBe(6);
  });
  it.each(LIVE_LANGS)("%s: a width or weight not stated is not published, which is no \"no limit\": once under a list with facts", (lang) => {
    const said = `<p class="pcard__note">${BLOCKS_COPY[lang].entries.workFacts.unsaid}</p>`;
    expect(limitsUnsaidHtml(lang, [row(undefined), row(none), row(none)])).toBe(said);
    for (const rows of [[], [row(undefined), row(null)]]) expect(limitsUnsaidHtml(lang, rows)).toBe("");
    const roads = { data: { situations: [row(none, { road: "B1" }), row(none, { id: "w2", road: "B1" })] }, meta: { ...exampleOf<{ meta: object }>("listRoadConditions").meta, notesByFamily: {} }, heldMs: 0, stale: false };
    const html = renderPlaceCards(lang, { roads, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null } as unknown as PlaceCardReads, { label: "Ort", slug: "ort", now: NOW });
    expect(html.split(said)).toHaveLength(2);
  });
  it("the publisher's page is a link under its publisher's name; none without a name or for another scheme", () => {
    const a = first(workFactsHtml("de", row({ ...none, publisherPage: "https://alpha.example/werk?a=1&b=2" }), "Musterstadt", NOW), "a")!;
    expect([a.attrs["href"], text(a)]).toEqual(["https://alpha.example/werk?a=1&b=2", "Musterstadt: Seite zu dieser Baustelle"]);
    expect(facts({ publisherPage: "https://alpha.example/" }, {}, null)).toBe("");
    expect(facts({ publisherPage: "javascript:alert(1)" })).toBe("");
  });
  it("in every language its own words, no slot left open; the hours translated where the API gives them, else marked as German", () => {
    const f = { ...none, remainingWidthM: 3, maxWeightT: 7, speedLimitKmh: 30, closedPaths: ["carriageway", "footway", "cycleway"], hoursText: "werktags", from: "A", to: "B", publisherPage: "https://alpha.example/" };
    const said = LIVE_LANGS.map((l) => text(first(`<p>${workFactsHtml(l, row(f, { lengthM: 50 }), "M", NOW)}</p>`, "p")!));
    expect(new Set(said).size).toBe(LIVE_LANGS.length);
    for (const x of said) expect(x).not.toMatch(/[{}\u0000-\u0002]/u);
    const t = { language: "en", machine: true, state: "done", text: "on weekdays" };
    expect(facts({ hoursText: "werktags", hoursTextTranslation: t }, {}, null, "en")).toBe("hours of work as published: on weekdays");
    for (const x of [undefined, null, { ...t, state: "pending", text: null }, { ...t, language: "fr" }]) expect(facts({ hoursText: "werktags", hoursTextTranslation: x }, {}, null, "en")).toBe("hours of work as published: werktags (in German)");
  });
});

describe("a road row", () => {
  const long = `Hier wird die Leitung erneuert und der Belag ersetzt. ${"Wort ".repeat(60)}Ende`;
  const entry = (lang: "de" | "en", s: Situation): string => entryHtml(lang, { situation: s, sources: ["Musterstadt", "Zweite"] }, NOW);
  it("holds the facts and the reason, shortened, whole on opening", () => {
    const html = entry("de", row({ ...none, remainingWidthM: 3, explanation: long, publisherPage: "https://alpha.example/" }));
    expect(text(first(html, ".entry")!)).toContain("Restbreite 3 m");
    expect(html).toContain("Musterstadt</span>: Seite zu dieser Baustelle");
    expect(all(html, "q").map(text)).toContain("Hier wird die Leitung erneuert und der Belag ersetzt. …");
    expect(text(first(html, "details")!)).toContain("Ende");
    expect(all(entry("de", row({ ...none, explanation: "Kurz." })), "details")).toHaveLength(0);
    expect(all(entry("de", row({ ...none, explanation: "Kurz." })), "q").map(text)).toEqual(["Kurz."]);
  });
  it("says a reason that is the description once, and none where none is published", () => {
    expect(explanationOf(row({ ...none, explanation: "Neuer  Belag" }, { description: "Neuer Belag" }))).toBeNull();
    for (const f of [undefined, none, { ...none, explanation: " " }]) expect(explanationOf(row(f))).toBeNull();
    expect(explanationOf(row({ ...none, explanation: "Neu" }, { road: "B9" }))).toEqual({ description: "Neu", descriptionTranslation: null, road: "B9", kind: "roadworks" });
  });
  it("on a page in another language the reason is translated or said to be German only, and the note under the list names the engine", () => {
    const t = { language: "en", machine: true, state: "done" as const, text: "New surface" };
    const s = row({ ...none, explanation: "Neuer Belag", explanationTranslation: t });
    expect(all(entry("en", s), 'q[lang="en"]').map(text)).toEqual(["New surface"]);
    expect(entry("en", s)).not.toContain("Neuer Belag");
    const bare = entry("en", row({ ...none, explanation: "Neuer Belag" }));
    expect(bare).toContain(BLOCKS_COPY.en.entries.germanOnlyText);
    expect(bare).not.toContain("Neuer Belag");
    expect(workTranslations(s)).toEqual([t]);
    expect(translatedNoteHtml("en", [s])).toContain("Opus-MT");
    expect(translatedNoteHtml("en", [row({ ...none, hoursTextTranslation: { ...t, machine: false } })])).toBe(BLOCKS_COPY.en.entries.translatedNote);
    expect(translatedNoteHtml("en", [row(none)])).toBeNull();
    expect(fill(BLOCKS_COPY.en.entries.workFacts.width, { n: 3 })).toBe("3 m of width left");
  });
});
