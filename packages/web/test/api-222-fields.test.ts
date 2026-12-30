/**
 * The optional fields viafrei-api adds in 2.22.0: a shared work's second source (`alsoFrom`), ViaFrei's own word in
 * place of a publisher's (`nameBy` on a bridge, `headlineBy` on a timeline jam), and a city roadwork's place and parties
 * (`place`, `works`). SYNTHETIC values on the recorded answers. An answer without them is the goldens' business: every
 * page stays as it was.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { entryHtml } from "../src/features/situation/entry.js";
import type { Situation } from "../src/features/situation/situation.js";
import { bridgesCard } from "../src/features/motorway/bridges.js";
import { renderMotorwayAround } from "../src/features/motorway/around-block.js";
import { aroundJunctionsOf, aroundOf } from "../src/features/motorway/around.js";
import { familiesIn } from "../src/blocks/motorway-first.js";
import { fetchMotorwayPageFromApi } from "../src/features/motorway/read.js";
import { timelineHtml } from "../src/features/motorway/timeline.js";
import { renderNewsTraffic } from "../src/blocks/news-traffic.js";
import { roadMapHtml } from "../src/features/motorway/map.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { placeFirstHtml } from "../src/blocks/place-cards.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { placeMapHtml, roadMark } from "../src/blocks/place-map.js";
import { weekBlock } from "../src/features/state/week.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf, type ApiMock } from "./api-mock.js";

type Json = Record<string, unknown>;
const NOW = new Date("2026-12-01T18:45:00Z");
const credit = (family: string, name: string): Json => ({ family, domain: "roads", publisher: name, text: name, licence: "dl-de/by-2-0", licenceUrl: "", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null });
const CITY = credit("musterstadt_works", "Stadt Musterstadt Baustellen");
const LAND = credit("land_works", "Landesbetrieb Muster");
const read = (data: unknown, attribution: readonly Json[] = [CITY, LAND]): BlockRead =>
  ({ data, meta: { requestId: "r", generatedAt: NOW.toISOString(), language: "de", asOf: NOW.toISOString(), attribution, notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} }, heldMs: 0, stale: false }) as unknown as BlockRead;
const work = (x: Json = {}): Situation =>
  ({
    id: "w1", kind: "roadworks", direction: "unknown", directionText: null, location: { lat: 50.9413, lon: 6.958 }, validity: { from: "2026-11-01T08:00:00Z", until: "2026-12-24T16:00:00Z" },
    lanes: null, delayMin: null, headline: "Leitungsbau", headlineBy: "publisher", description: "Erneuerung der Wasserleitung", textLanguage: "de", road: null, eventKey: "k1", blocked: false, closureScope: null,
    position: null, sourceFamily: "musterstadt_works", state: null, town: null, ...x,
  }) as unknown as Situation;
const place = (lang: "de" | "en", rows: readonly Situation[]): string =>
  renderPlaceCards(lang, { roads: read({ lamp: "amber", lampReasons: [], situations: rows }), weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null, bays: null } as unknown as PlaceCardReads, { slug: null, label: "Musterstadt", now: NOW });
const srcOf = (html: string, sel: string): string => text(first(html, `${sel} .entry__src`) ?? { text: "" });

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});

describe("a work two publishers state (alsoFrom) names both", () => {
  const both = work({ alsoFrom: ["land_works", "land_works"] });

  it("on a place's roads card: in the row, the card's credits and the map's", () => {
    const html = place("de", [both]);
    expect(srcOf(html, "#pcard-roads")).toContain("gemeldet von Stadt Musterstadt Baustellen, Landesbetrieb Muster");
    expect(text(first(html, "#pcard-roads .pcard__foot") ?? { text: "" })).toContain("Landesbetrieb Muster");
    const one = place("de", [work()]);
    expect(srcOf(one, "#pcard-roads")).toContain("Stadt Musterstadt Baustellen");
    expect(one).not.toContain("Landesbetrieb Muster");
    const map = (s: Situation): string => placeMapHtml("de", { lat: 50.94, lon: 6.95 }, 5000, [roadMark("de", s, "a", "roads", read({}), NOW)!], null, NOW);
    expect(map(both)).toContain("Landesbetrieb Muster");
    expect(map(work())).not.toContain("Landesbetrieb Muster");
  });

  it("in the place page's first block and under the motorway's map", () => {
    const head = (s: Situation): string => placeFirstHtml("de", '<div class="ampel ampel--red"></div>', "Baustelle", read({ lamp: "red", lampReasons: [], situations: [s] }), [], NOW);
    expect(head(both)).toContain("Landesbetrieb Muster");
    expect(head(work())).not.toContain("Landesbetrieb Muster");
    const lines = read({ type: "FeatureCollection", features: [{ type: "Feature", properties: { road: "A3" }, geometry: { type: "MultiLineString", coordinates: [[[6.16, 51.86], [6.95, 50.94], [8.32, 50.03]]] } }] }, []);
    const map = (s: Situation): string => roadMapHtml("de", "A3", { lines, junctions: null, reports: [{ card: "roadworks", anchor: "mw-r0", s: s as never }], cond: read({}) }, NOW);
    expect(map(work())).toContain("Stadt Musterstadt Baustellen");
    expect(map(work())).not.toContain("Landesbetrieb Muster");
    expect(map(both)).toContain("Landesbetrieb Muster");
  });

  it("in a Land's week of roadworks", () => {
    const next = { road: "A3", validity: { from: "2026-12-03T08:00:00Z", until: null } };
    const html = weekBlock("de", "05", read({ situations: [work({ ...next, alsoFrom: ["land_works"] })] }), NOW);
    expect(srcOf(html, "li")).toContain("Stadt Musterstadt Baustellen, Landesbetrieb Muster");
    expect(text(first(html, "footer") ?? { text: "" })).toContain("Landesbetrieb Muster");
    expect(weekBlock("de", "05", read({ situations: [work(next)] }), NOW)).not.toContain("Landesbetrieb Muster");
  });

  it("on a motorway's page: in the row and the page's sources", async () => {
    const page = async (also: boolean): Promise<string> => {
      const e = snapshotOf<{ data: { situations: Json[] }; meta: { attribution: Json[] } }>("getMotorwayConditions")!;
      const row = e.data.situations.find((s) => s["kind"] === "closure")!;
      if (also) row["alsoFrom"] = ["land_works"];
      e.meta.attribution.push(LAND);
      const m = createApiMock({ respond: { getMotorwayConditions: () => ({ status: 200, body: e }) } });
      mocks.push(m);
      const r = await fetchMotorwayPageFromApi("de", "A3", createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), {}, () => NOW);
      if (r.kind !== "page") throw new Error(`no page: ${r.kind}`);
      return r.html;
    };
    const html = await page(true);
    expect(all(html, "#mwk-closures .entry__src").map(text).filter((t) => t.includes("Landesbetrieb Muster"))).toHaveLength(1);
    expect(text(first(html, "#mw-sources") ?? { text: "" })).toContain("Landesbetrieb Muster");
    expect(await page(false)).not.toContain("Landesbetrieb Muster");
    expect([...familiesIn([{ sourceFamily: "a", alsoFrom: ["b"] }])]).toEqual(["a", "b"]);
  });

  it("in the news of long closures, also under the same licence", () => {
    const closure = (x: Json): Json => ({ ...(work({ kind: "closure", road: "A3", sourceFamily: "autobahn", validity: { from: "2026-11-01T08:00:00Z", until: "2027-06-24T16:00:00Z" } }) as unknown as Json), ...x });
    const html = (x: Json): string => renderNewsTraffic("de", { pages: [read({ situations: [closure(x)] }, [credit("autobahn", "Autobahn GmbH"), LAND])] }, NOW);
    expect(text(first(html({ alsoFrom: ["land_works"] }), ".news-entry__foot") ?? { text: "" })).toMatch(/Autobahn GmbH[\s\S]*Landesbetrieb Muster/u);
    expect(html({})).not.toContain("Landesbetrieb Muster");
  });

  it("on the map around a position", () => {
    const base = exampleOf("getMotorwayAround", "a3").data;
    const a0 = aroundOf("A3", base, aroundJunctionsOf(exampleOf("listMotorways").data, "A3"))!;
    const html = (s: Situation): string =>
      renderMotorwayAround("de", { ...a0, items: [{ kind: "roadworks", id: null, along: 0, name: null, metres: 500, side: null, j: null, lat: a0.nearest.lat, lon: a0.nearest.lon, situation: s, jam: null }] }, { how: "manual", radius: { km: 5, fallback: false } }, read(null), NOW);
    expect(html(both)).toContain("Landesbetrieb Muster");
    expect(html(work())).not.toContain("Landesbetrieb Muster");
  });
});

describe("a word of ViaFrei's own never reads as the publisher's", () => {
  it("a bridge no publisher names is the page's own word in its language; a named one stays the name", () => {
    const html = (lang: "de" | "en" | "ru", x: Json): string => bridgesCard(lang, read({ bridges: { outcome: "ok", items: [{ sourceFamily: "land_works", name: "Brücke", state: "closed", text: null, location: null, ...x }] } }), NOW);
    const li = (lang: "de" | "en" | "ru", x: Json): string => text(first(html(lang, x), "#mw-b0")!).split(" · ")[0]!;
    const names = (x: Json): readonly string[] => all(html("en", x), "#mw-b0 span").filter((e) => e.attrs["translate"] === "no").map(text);
    expect(li("de", { nameBy: "viafrei" })).toBe("Brücke");
    expect(li("en", { nameBy: "viafrei" })).toBe("Bridge");
    expect(li("ru", { nameBy: "viafrei" })).toBe("Мост");
    expect(li("en", { name: "Rader Hochbrücke" })).toBe("Rader Hochbrücke");
    expect(names({ name: "Rader Hochbrücke" })).toEqual(["Rader Hochbrücke"]);
    expect(names({ nameBy: "viafrei" })).toEqual([]);
  });

  it("nor does one near a position: the kind's word stands alone", () => {
    const js = aroundJunctionsOf(exampleOf("listMotorways").data, "A3");
    const data = structuredClone(exampleOf("getMotorwayAround", "a3").data) as { items: Json[] };
    const row = data.items[0]!;
    const nameOf = (x: Json): string | null | undefined => aroundOf("A3", { ...data, items: [{ ...row, kind: "bridge", situation: null, name: "Brücke", ...x }] }, js)?.items[0]?.name;
    expect(nameOf({ nameBy: "viafrei" })).toBeNull();
    expect(nameOf({})).toBe("Brücke");
  });

  it("a jam of the hours without the operator's headline is the page's word for a jam", () => {
    const li = (lang: "de" | "en", item: Json): { readonly t: string; readonly names: number } => {
      const row = first(timelineHtml(lang, { hours: [{ hour: 8, observed: true, reached: true, jams: 1, items: [{ subtitle: null, ...item }] }] }, { gap: false }), ".timeline__panel li")!;
      return { t: text(row), names: all(row, "span").filter((e) => e.attrs["translate"] === "no").length };
    };
    expect(li("de", { headline: "Stau", headlineBy: "viafrei" })).toEqual({ t: "Stau", names: 0 });
    expect(li("en", { headline: "Stau", headlineBy: "viafrei" })).toEqual({ t: "Jam", names: 0 });
    expect(li("de", { headline: "A3 | AS X - AS Y" })).toEqual({ t: "A3 | AS X - AS Y", names: 1 });
  });
});

describe("a city roadwork's place and parties", () => {
  const works = [
    { role: "contractor", name: "Muster Tiefbau GmbH", kind: "company" },
    { role: "client", name: "Stadt Musterstadt", kind: "public" },
    { role: "client", name: "Stadtwerke Musterstadt", kind: "company" },
    { role: "neu", name: "Unbekannte Rolle", kind: "public" },
  ];
  const row = work({ place: "Musterstraße 12a bis 14", works });

  it("stand on the place's card: the place with its house number, the parties under their roles", () => {
    const de = first(place("de", [row]), "#pcard-roads .entry")!;
    expect(text(first(de, ".entry__where")!)).toBe("Musterstraße 12a bis 14");
    expect(text(de)).toContain("Auftraggeber: Stadt Musterstadt, Stadtwerke Musterstadt · Ausführung: Muster Tiefbau GmbH");
    expect(text(de)).not.toContain("Unbekannte Rolle");
    const without = place("de", [work()]);
    expect(without).not.toContain("entry__where");
    expect(without).not.toContain("Auftraggeber");
  });

  it("on another language's page the place stays as published, marked German; the roles are the page's words", () => {
    for (const lang of LIVE_LANGS) {
      const html = entryHtml(lang, { situation: row, sources: [] }, NOW);
      const names = all(html, "span").filter((e) => e.attrs["translate"] === "no");
      expect(names.filter((e) => e.attrs["lang"] === "de").map(text), lang).toEqual(["Musterstraße 12a bis 14"]);
      expect(names.map(text), lang).toEqual(expect.arrayContaining(["Stadt Musterstadt", "Stadtwerke Musterstadt"]));
      const c = BLOCKS_COPY[lang].entries.works;
      expect(text(first(html, ".entry")!), lang).toContain(c.client.replace("{names}", "Stadt Musterstadt, Stadtwerke Musterstadt"));
      expect(new Set(Object.values(c)).size, lang).toBe(4);
    }
  });

  it("a place the description repeats word for word is said once on the German page, and still named on the others", () => {
    const same = work({ headline: "", headlineBy: null, description: "Musterstraße 12a", place: "Musterstraße 12a" });
    expect(entryHtml("de", { situation: same, sources: [] }, NOW).match(/Musterstraße 12a/gu)).toHaveLength(1);
    expect(entryHtml("en", { situation: same, sources: [] }, NOW)).toContain("Musterstraße 12a");
  });

  it("a description that starts with the place says it once on the German page; one that only begins alike keeps it", () => {
    const count = (lang: "de" | "en", description: string): number => (entryHtml(lang, { situation: work({ headline: "", headlineBy: null, place: "Musterstraße 1", description }), sources: [] }, NOW).match(/Musterstraße 1(?!\d)/gu) ?? []).length;
    expect(count("de", "Musterstraße 1 · Erneuerung der Wasserleitung")).toBe(1);
    expect(count("en", "Musterstraße 1 · Erneuerung der Wasserleitung")).toBe(1);
    expect(count("de", "Musterstraße 12 · Erneuerung der Wasserleitung")).toBe(1);
    expect(count("de", "Erneuerung der Wasserleitung")).toBe(1);
  });

  it("names a public body or a company alone: never a person, nor a party of a kind it does not know", () => {
    const html = entryHtml("de", { situation: work({ works: [{ role: "client", name: "Erika Muster", kind: "person" }, { role: "contractor", name: "Muster Neu", kind: "neu" }, { role: "client", name: "Muster Ohne" }, { role: "client", name: "Stadt Musterstadt", kind: "public" }] }), sources: [] }, NOW);
    expect(html).not.toMatch(/Erika|Muster Neu|Muster Ohne|Ausführung/u);
    expect(text(first(html, ".entry")!)).toContain("Auftraggeber: Stadt Musterstadt");
  });

  it("text of the publisher is escaped, and a malformed field says nothing", () => {
    expect(entryHtml("de", { situation: work({ place: "<b>x</b>", works: [{ role: "client", name: "<i>y</i>", kind: "public" }] }), sources: [] }, NOW)).not.toMatch(/<b>|<i>/u);
    const plain = entryHtml("de", { situation: work(), sources: [] }, NOW);
    expect(entryHtml("de", { situation: work({ place: 7, works: "x", alsoFrom: "y" }), sources: [] }, NOW)).toBe(plain);
  });
});
