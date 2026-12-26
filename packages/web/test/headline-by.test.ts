/**
 * A road message without its publisher's title (viafrei-api #105): an empty headline shows the page's own word for the
 * kind, a headline worded by ViaFrei (`headlineBy: "viafrei"`) its German word on the German page, its translation
 * where the API gives one, and the kind's word everywhere else. Neither is quoted as the publisher's words, and neither
 * makes two reports one. An answer without the new fields is shown as before.
 */
import { describe, expect, it } from "vitest";
import { all, parse, text as textOf, type El } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { entryHtml } from "../src/features/situation/entry.js";
import { ownHeadline, whatLine } from "../src/features/situation/headline.js";
import type { Situation } from "../src/features/situation/situation.js";
import { roadMapHtml } from "../src/features/motorway/map.js";
import { announcementsOf, closuresOf, renderNewsTraffic } from "../src/blocks/news-traffic.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { stateFirstHtml } from "../src/features/state/first.js";
import type { StateReads } from "../src/features/state/read.js";
import { longBlock } from "../src/features/state/traffic.js";
import { foldRoadSites, roadSiteKey } from "../src/lib/road-sites.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-12-22T11:00:00Z");
const text = (x: string | El): string => textOf(typeof x === "string" ? parse(x).root : x);
type Body = { data: Record<string, unknown>; meta: BlockRead["meta"] };
/** ViaFrei's words for one record type, as the API's table states them. */
const DIVERSION: Readonly<Partial<Record<Lang, string>>> = { en: "Diversion", ru: "Объезд", bg: "Отклонение на движението", uk: "Об'їзд", ro: "Deviere", tr: "Servis yolu" };
const sit = (o: Partial<Situation> = {}): Situation => ({
  id: "m-1", kind: "closure", direction: "north", directionText: null, location: { lat: 50.94, lon: 6.95 }, validity: { from: "2026-12-10T00:00:00Z", until: "2027-02-01T00:00:00Z" },
  lanes: null, delayMin: null, headline: "", headlineBy: null, description: null, textLanguage: "de", road: "A3", blocked: true, closureScope: "carriageway", position: null, sourceFamily: "autobahn", eventKey: null, ...o,
});
const own = (lang: Lang, o: Partial<Situation> = {}): Situation => sit({ headline: "Umleitung", headlineBy: "viafrei", ...(DIVERSION[lang] === undefined ? {} : { headlineTranslation: { language: lang, text: DIVERSION[lang] } }), ...o });
const meta = (): BlockRead["meta"] => {
  const m = structuredClone(snapshotOf<Body>("listRoadConditions")!.meta);
  // a row stands only beside its source's credit
  return { ...m, attribution: [...m.attribution, { ...m.attribution[0]!, family: "autobahn", text: "Die Autobahn GmbH des Bundes" }], generatedAt: NOW.toISOString(), notesByFamily: {}, freshness: [] };
};
const readOf = (situations: readonly Situation[]): BlockRead => ({ data: { ...structuredClone(snapshotOf<Body>("listRoadConditions")!.data), lamp: "amber", lampReasons: [], situations }, meta: meta(), heldMs: 0, stale: false });
/** No line of the page ends or starts on its separator, and none holds an empty quotation. */
const whole = (html: string): void => {
  expect(html).not.toMatch(/ · ?<\/(?:title|span|strong|li|p)>/u);
  expect(html).not.toMatch(/<q[^>]*>\s*<\/q>/u);
};

describe.each(LANGS)("the entry, %s", (lang) => {
  const kinds = BLOCKS_COPY[lang].entries.kinds;
  const entry = (s: Situation): string => entryHtml(lang, { situation: s, sources: [] }, NOW);
  const what = (s: Situation): string => text(all(entry(s), ".entry__what")[0]!);

  it("an empty headline is the page's word for the kind, and nothing is quoted", () => {
    for (const kind of ["closure", "roadworks", "jam"] as const) expect(what(sit({ kind }))).toBe(kinds[kind]);
    expect(all(entry(sit()), ".entry__wording")).toHaveLength(0);
    whole(entry(sit()));
  });

  it("ViaFrei's own headline stands beside the kind in the page's language, else the kind alone; it is never quoted", () => {
    const word = lang === "de" ? "Umleitung" : DIVERSION[lang];
    expect(what(own(lang))).toBe(word === undefined ? kinds.closure : `${kinds.closure} · ${word}`);
    expect(all(entry(own(lang)), ".entry__wording")).toHaveLength(0);
    // a German word never stands on another page, nor a translation of another language
    if (lang !== "de") expect(entry(own(lang))).not.toContain("Umleitung");
    expect(ownHeadline(lang, own(lang, { headlineTranslation: { language: "xx", text: "Nope" } }))).toBe(lang === "de" ? "Umleitung" : null);
  });

  it("a word that says the kind again, or no kind at all, is not added; it stands alone where the kind's word says none", () => {
    const t = { headlineTranslation: { language: lang, text: "Word" } };
    expect(whatLine(lang, own(lang, { kind: "roadworks", headline: "Baustelle", ...t }))).toBe(kinds.roadworks);
    expect(whatLine(lang, own(lang, { kind: "accident", headline: "Unfall", ...t }))).toBe(kinds.accident);
    expect(whatLine(lang, own(lang, { kind: "closure", headline: "Verkehrsmeldung", ...t }))).toBe(kinds.closure);
    expect(whatLine(lang, own(lang, { kind: "jam", headline: "Stau", ...t }))).toBe(lang === "de" ? "Stau" : "Word");
  });

  it("today's answer and a publisher's headline are unchanged", () => {
    const { headlineBy: _by, ...today } = sit({ headline: "A3 | Köln - Leverkusen" });
    void _by;
    expect(entry(today)).toBe(entry({ ...today, headlineBy: "publisher" }));
    expect(what(today)).toBe(kinds.closure);
    expect(all(entry(today), ".entry__wording")).toHaveLength(1);
  });
});

describe("the place's road card", () => {
  const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
  const card = (lang: Lang, s: Situation): El => all(renderPlaceCards(lang, { ...none, roads: readOf([{ ...s, road: "B55", sourceFamily: "traffic_koeln_events" }]), at: { lat: 50.94, lon: 6.95 } }, { label: "Köln", slug: "koeln", now: NOW }), "#pcard-roads")[0]!;
  const what = (e: El): string => text(all(e, ".entry__what")[0]!);

  it("without a title and a text: the kind, no empty message; with ViaFrei's word: the word, not as the publisher's message", () => {
    for (const lang of ["de", "en", "fr"] as const) {
      const kind = BLOCKS_COPY[lang].entries.kinds.closure;
      expect(what(card(lang, sit()))).toBe(kind);
      expect(all(card(lang, sit()), ".entry__wording")).toHaveLength(0);
      expect(what(card(lang, own(lang)))).toBe({ de: `${kind} · Umleitung`, en: `${kind} · Diversion`, fr: kind }[lang]);
      expect(all(card(lang, own(lang)), ".entry__wording")).toHaveLength(0);
    }
    // the publisher's text is still its message
    expect(text(all(card("de", own("de", { description: "Sperrung bis Freitag." })), ".entry__wording q")[0]!)).toBe("Sperrung bis Freitag.");
  });
});

describe("two reports without a publisher's title are not one", () => {
  const north = (m: number) => ({ lat: 50.9 + m / 111_195, lon: 6.9 });
  it("on the road cards: a shared word names no stretch, the publisher's text does", () => {
    const works = (id: string, m: number, description: string | null): Situation => own("de", { id, kind: "roadworks", headline: "Baustelle", description, location: north(m) });
    expect(roadSiteKey(works("a", 0, null))).toBeNull();
    expect(foldRoadSites([works("a", 0, null), works("b", 100, null)], (x) => x)).toHaveLength(2);
    expect(foldRoadSites([works("a", 0, "Köln-Mülheim - Leverkusen"), works("b", 100, "Leverkusen - Köln-Mülheim")], (x) => x)).toHaveLength(1);
    expect(foldRoadSites([works("a", 0, "Köln-Mülheim - Leverkusen"), works("b", 100, "Dellbrück - Refrath")], (x) => x)).toHaveLength(2);
  });

  const news = (id: string, family: string, o: Partial<Situation>, at = { lat: 50.9, lon: 6.9 }): Situation => sit({ id, sourceFamily: family, location: at, ...o });
  const kept = (a: Situation, b: Situation): number => announcementsOf(closuresOf({ situations: [a, b] }), NOW).length;
  it("in the long closures of the news: neither two empty headlines nor two of ViaFrei's words; copies a kilometre apart still are", () => {
    const FAR = { lat: 52.5, lon: 13.4 };
    expect(kept(news("a", "autobahn", {}), news("b", "autobahn", {}, FAR))).toBe(2);
    const word = { headline: "Umleitung", headlineBy: "viafrei" };
    expect(kept(news("a", "autobahn", word), news("b", "nms_events", word, FAR))).toBe(2);
    expect(kept(news("a", "autobahn", {}), news("b", "nms_events", {}))).toBe(1);
    const title = { headline: "A3 | a - b", headlineBy: "publisher" };
    expect(kept(news("a", "autobahn", title), news("b", "nms_events", title, FAR))).toBe(1);
  });

  it("the news entry: ViaFrei's word in the page's language, no 'German only' note, no empty line", () => {
    const html = (lang: Lang, s: Situation): string => renderNewsTraffic(lang, { pages: [readOf([s])] }, NOW);
    const words = (lang: Lang, s: Situation): string[] => all(html(lang, s), ".news-entry__text").map((x) => text(x));
    expect(words("de", own("de"))).toEqual(["Umleitung"]);
    expect(words("en", own("en"))).toEqual(["Diversion"]);
    expect(words("fr", own("fr"))).toEqual([]);
    expect(all(html("en", own("en")), ".news-entry__note")).toHaveLength(0);
    expect(words("de", sit())).toEqual([]);
    expect(all(html("de", sit()), ".news-entry")).toHaveLength(1);
  });
});

describe("the Land page", () => {
  it("a long closure without a title says the kind on the German page, with ViaFrei's word that word; no German elsewhere", () => {
    const line = (lang: Lang, s: Situation): string => text(longBlock(lang, readOf([s]), NOW));
    expect(line("de", sit())).toContain(`A3 · ${BLOCKS_COPY.de.entries.kinds.closure} · `);
    expect(line("de", own("de"))).toContain("A3 · Umleitung · ");
    expect(line("en", own("en"))).toContain("A3 · Diversion · ");
    expect(line("fr", own("fr"))).not.toContain("Umleitung");
    expect(line("de", sit({ headline: "A3 | a - b" }))).toContain("A3 · A3 | a - b · ");
  });

  it("two closures of a road without a title keep their own marks in the first block", () => {
    const keys = (a: Partial<Situation>, b: Partial<Situation> = a): (string | undefined)[] => {
      const r = readOf([sit({ id: "a", ...a }), sit({ id: "b", ...b })]);
      const roads = [{ road: "A3", closures: 2, jams: 0, warnings: 0, roadworks: 0 }];
      const reads = { roads: { ...r, data: { ...(r.data as object), roads } }, jams: null, weather: null, facts: null } as unknown as StateReads;
      return all(stateFirstHtml("de", "05", reads, NOW), "[data-vf-key]").map((x) => x.attrs["data-vf-key"]);
    };
    expect(new Set(keys({})).size).toBe(2);
    expect(new Set(keys({ headline: "Umleitung", headlineBy: "viafrei" })).size).toBe(2);
    // an answer without ids: the start tells them apart; with neither there is no mark
    const from = (t: string): Partial<Situation> => ({ id: "", validity: { from: t, until: null } });
    expect(keys(from("2026-12-10T00:00:00Z"), from("2026-12-11T00:00:00Z"))).toEqual(["closure|A3||2026-12-10T00:00:00.000Z", "closure|A3||2026-12-11T00:00:00.000Z"]);
    expect(keys(from(""))).toEqual([]);
    expect(keys({ headline: "A3 | a - b" })).toEqual(["closure|A3|A3 | a - b", "closure|A3|A3 | a - b"]);
  });
});

describe("the motorway's map", () => {
  it("a report without a title is named by its kind and stretch: no dangling separator in its mark's name", () => {
    const line = { type: "Feature", geometry: { type: "MultiLineString", coordinates: [[[6.16, 51.86], [6.95, 50.94], [8.32, 50.03]]] }, properties: { road: "A3" } };
    const lines: BlockRead = { ...readOf([]), data: { type: "FeatureCollection", features: [line] } };
    const junctions = [
      { id: "a", number: "1", name: "AS Elten", kind: "junction", state: "05", lat: 51.86, lon: 6.16 },
      { id: "b", number: "47", name: "Wiesbadener Kreuz", kind: "interchange", state: "06", lat: 50.03, lon: 8.32 },
    ];
    const names = (lang: Lang, s: Situation): string[] => {
      const html = roadMapHtml(lang, "A3", { lines, junctions, reports: [{ card: "closures", anchor: "mw-c0", s }], cond: readOf([s]) }, NOW);
      return all(html, 'a[href="#mw-c0"] title').map((x) => text(x));
    };
    const position = { junctionFrom: "Elten", junctionTo: "Emmerich" };
    for (const s of [sit(), own("de")]) {
      expect(names("de", s)).toEqual([names("de", sit())[0]]);
      expect(names("de", s)[0]).not.toMatch(/·|Umleitung/u);
      expect(names("de", { ...s, position })[0]).toMatch(/ · .*Elten.* – .*Emmerich/u);
    }
    expect(names("de", sit({ headline: "A3 | a - b" }))[0]).toMatch(/ · A3 \| a - b$/u);
  });
});
