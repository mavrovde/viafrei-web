/**
 * What viafrei-api 2.24.0 states beyond 2.23: a source's legal details (`listSources`), kinds of road context the site has
 * no rule for, the sources that did not answer (`missingSources`), and, prepared, the own time of the phase whose words a
 * row shows (viafrei-api#553). Every field is optional: an answer without it renders as before. SYNTHETIC rows throughout.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { cityTrafficHtml } from "../src/blocks/city-traffic.js";
import { lacksSources, leavesOut, type BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { phaseOf } from "../src/features/situation/phase.js";
import type { Situation } from "../src/features/situation/situation.js";
import { whenText } from "../src/features/situation/when.js";
import { closuresOf } from "../src/blocks/news-traffic.js";
import { whenOfRow } from "../src/blocks/motorway-first.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { roadsSummary } from "../src/features/place/roads.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { roadContextHtml } from "../src/blocks/road-context.js";
import type { StateReads } from "../src/features/state/read.js";
import { trafficCard } from "../src/features/state/traffic.js";
import { renderTile } from "./gap-tiles.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { LEGAL_COPY, sourceEntryHtml } from "../src/site/source-entry.js";
import { holdSourceRows, listedSources, sourceCredit, sourceRowsOf } from "../src/site/source-list.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { createApiCache } from "../src/api/cache.js";
import { answer, frankfurtContext, hamburgTraffic, type Answer } from "./city-answers.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-12-24T09:00:00Z");
const DE = BLOCKS_COPY.de;
type Json = Record<string, unknown>;
const blockRead = (a: { readonly data: unknown; readonly meta: unknown }): BlockRead => ({ data: a.data, meta: { notesByFamily: {}, warnings: [], ...(a.meta as object) } as unknown as BlockRead["meta"], heldMs: 0, stale: false });
const read = (op: string, data: Json = {}, meta: Json = {}): BlockRead => {
  const s = snapshotOf<{ data: Json; meta: Json }>(op)!;
  return blockRead({ data: { ...s.data, ...data }, meta: { ...s.meta, ...meta } });
};
const PARTIAL = { warnings: [{ code: "partial", detail: "The entries of these sources may be missing, because how they are answered cannot be read at the moment: x." }] };
/** The same code for a source the key may not read: withheld, which is no failure to answer. */
const WITHHELD = { warnings: [{ code: "partial", detail: "A source family that could answer was withheld under the key's licence terms." }] };

describe("a source's legal details as listSources states them", () => {
  const recorded = JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/listSources.json", import.meta.url), "utf8")) as { data: Json[]; meta: Json };
  const NEW = { family: "zz_new", publisher: "Testfeed", attribution: "Testdaten: Stadt Musterstadt", licence: "Eigene Bedingungen", licenceUrl: "https://example.org/terms", shareAlike: false, termsUrl: "https://example.org/terms", sourceUrl: "https://example.org/data", shown: true };
  const FULL = { ...NEW, licenceTextUrl: null, licenceUrlKind: "source_terms", publisherName: "Stadt Musterstadt", sourceName: "Baustellen", databaseName: "Baustellenkataster", changesNote: null, exportUrl: null, termsCheckedAt: "2026-12-01", summaryText: "Datenbasis: Stadt Musterstadt, zusammengefasst", creditParts: [{ family: "zz_part", attribution: "Ortscodes: Testamt" }, { family: "zz_gone", attribution: null }], conditions: [] as Json[] };
  const entry = (row: Json, lang: (typeof LIVE_LANGS)[number] = "de"): string => {
    holdSourceRows(sourceRowsOf({ ...recorded, data: [...recorded.data, row] }));
    return sourceEntryHtml(lang, listedSources().find((s) => s.credit.id === "zz_new")!);
  };
  const facts = (html: string): Readonly<Record<string, readonly string[]>> => {
    const out: Record<string, string[]> = {};
    const labels = all(html, "dl.credit__facts dt");
    all(html, "dl.credit__facts dd").forEach((dd, i) => (out[text(labels[i]!)] ??= []).push(text(dd)));
    return out;
  };
  afterEach(() => holdSourceRows(null));

  it("every detail stands under its label, in every language", () => {
    for (const lang of LIVE_LANGS) {
      const c = LEGAL_COPY[lang];
      const f = facts(entry(FULL, lang));
      expect(f[c.publisher], lang).toEqual(["Stadt Musterstadt"]);
      expect(f[c.database], lang).toEqual(["Baustellenkataster"]);
      expect(f[c.licence], lang).toEqual(["Eigene Bedingungen"]);
      expect(f[c.parts], lang).toEqual(["Ortscodes: Testamt"]);
      expect(f[c.summary], lang).toEqual(["Datenbasis: Stadt Musterstadt, zusammengefasst"]);
      expect(f[c.checked], lang).toHaveLength(1);
    }
    expect(sourceCredit("zz_new")?.altered).toBe(FULL.summaryText);
  });
  it("links a licence's text only where the API says it is one; a class of use is no licence", () => {
    const html = entry({ ...FULL, licence: "CC BY 4.0", licenceTextUrl: "https://creativecommons.org/licenses/by/4.0/legalcode", licenceUrlKind: "licence_text" });
    expect(html).toContain("/by/4.0/legalcode");
    expect(sourceCredit("zz_new")?.licence?.url).toContain("legalcode");
    for (const licenceUrlKind of ["rights_class", "provider_page", null]) expect(facts(entry({ ...FULL, licenceUrlKind }))[LEGAL_COPY.de.licence]).toEqual([`Eigene Bedingungen · ${LEGAL_COPY.de.noText}`]);
    // a restriction the label states is shown, and never that there is no licence
    for (const licence of ["LICENSE_RESTRICTED_USE_FREE_OF_CHARGE", "open data (Autobahn GmbH)"]) for (const lang of LIVE_LANGS) expect(facts(entry({ ...FULL, licence, licenceUrlKind: "rights_class" }, lang))[LEGAL_COPY[lang].licence], lang).toEqual([`${licence} · ${LEGAL_COPY[lang].noText}`]);
    // the source's own terms are linked by their name and are no licence text beside the credit line
    entry(FULL);
    expect(sourceCredit("zz_new")?.licence).toBeNull();
  });
  it("prints a condition's text word for word, the page's language beside the German, and our words for one without a text", () => {
    const row = { ...FULL, conditions: [
      { kind: "verbatim_note", text: "Nur so zeigen.", textLanguage: "de", url: "https://example.org/note" },
      { kind: "verbatim_note", text: "Show only so.", textLanguage: "en", url: null },
      { kind: "no_redistribution", text: null, textLanguage: null, url: null },
      { kind: "share_alike", text: null, textLanguage: null, url: "https://example.org/sa" },
      { kind: "constructor", text: null, textLanguage: null, url: null },
    ] };
    expect(facts(entry(row))[LEGAL_COPY.de.conditions]).toEqual(["Nur so zeigen.", LEGAL_COPY.de.noRedistribution]);
    expect(facts(entry(row, "tr"))[LEGAL_COPY.tr.conditions]).toEqual(["Nur so zeigen.", "Show only so.", LEGAL_COPY.tr.noRedistribution]);
    expect(entry(row)).toContain("https://example.org/note");
  });
  it("states share-alike once, in the API's words alone", () => {
    const url = "https://example.org/cc-by-sa";
    const said = { de: "Unsere daraus abgeleitete Fassung steht unter derselben Lizenz: CC BY-SA.", en: "Our version derived from it is available under the same licence: CC BY-SA." };
    const conditions = (["de", "en"] as const).map((l) => ({ kind: "share_alike", text: said[l], textLanguage: l, url }));
    const row = { ...FULL, licence: "CC BY-SA", shareAlike: true, conditions };
    const de = entry(row);
    expect(facts(de)[LEGAL_COPY.de.shareAlike]).toEqual([said.de]);
    expect(facts(de)[LEGAL_COPY.de.conditions]).toBeUndefined();
    expect(de).not.toContain("4.0");
    expect(facts(entry(row, "en"))[LEGAL_COPY.en.shareAlike]?.[0]).toContain(said.en);
    // a page in a language the API has no words in: the German and the site's own words, no English
    const tr = facts(entry({ ...row, licenceTextUrl: url }, "tr"))[LEGAL_COPY.tr.shareAlike]?.[0];
    expect(tr).toBe(`${said.de}${LEGAL_COPY.tr.adapted} CC BY-SA`);
    // without a licence text to name, the API's English stands beside the German
    expect(facts(entry(row, "tr"))[LEGAL_COPY.tr.shareAlike]?.[0]).toContain(said.en);
  });
  it("offers the share-alike copy where the API does", () => {
    expect(entry({ ...FULL, licence: "ODbL 1.0", licenceTextUrl: "https://opendatacommons.org/licenses/odbl/1-0/", shareAlike: true, exportUrl: "https://example.org/export" })).toContain("https://example.org/export");
  });
});

describe("a kind of road context the site has no rule for", () => {
  const withKind = (k: Json): BlockRead => {
    const a = frankfurtContext();
    const kinds = a.data["kinds"] as Json[];
    const item = (kinds[0]!["items"] as Json[])[0]!;
    return blockRead(answerOf({ ...a, data: { ...a.data, kinds: [{ kind: "taxi_rank", total: 7, radiusM: 500, variants: {}, items: [{ ...item, name: "Musterplatz", ref: null, detail: "24 Stunden", variant: null, facts: {} }], ...k }] } }));
  };
  const answerOf = (a: Answer): Answer => a;
  const block = (html: string): string => text(first(html, "#pcard-context-taxi_rank")!);
  it("stands under the API's name with its count, each entry by its name, credited", () => {
    const html = roadContextHtml("de", withKind({ name: "Taxistand", nameLanguage: "de" }), NOW);
    expect(block(html)).toBe("Taxistand: 7 im Umkreis von 500 m");
    expect(text(first(html, ".pcard__list li")!)).toContain("Musterplatz · 24 Stunden");
    expect(html).toContain("credit");
  });
  it("marks a name in another language, and quotes the publisher's German, marked so, on every page but the German one", () => {
    for (const lang of LIVE_LANGS.filter((l) => l !== "de")) {
      const html = roadContextHtml(lang, withKind({ name: "Taxistand", nameLanguage: "de" }), NOW);
      expect(first(html, "#pcard-context-taxi_rank span")!.attrs["lang"], lang).toBe("de");
      expect(block(html), lang).toMatch(/Taxistand.*7/u);
      expect(all(html, "q").map((q) => [q.attrs["lang"], text(q)]), lang).toEqual([["de", "24 Stunden"]]);
    }
  });
});

describe("the cycle network near a place", () => {
  const near = (kind: string, items: readonly Json[], k: Json = {}): BlockRead => {
    const a = frankfurtContext();
    const base = ((a.data["kinds"] as Json[])[0]!["items"] as Json[])[0]!;
    return blockRead({ ...a, data: { ...a.data, kinds: [{ kind, name: null, nameLanguage: null, total: 40, radiusM: 500, variants: {}, items: items.map((x) => ({ ...base, ref: null, detail: null, variant: null, facts: {}, ...x })), ...k }] } });
  };
  const rows = (html: string): string[] => all(html, ".pcard__list li").map(text);
  it("is named in every language in the page's own words, whatever language the API names it in", () => {
    for (const lang of LIVE_LANGS)
      for (const kind of ["cycle_route", "cycle_junction", "cycle_path"] as const) {
        const html = roadContextHtml(lang, near(kind, [{ name: "Beispielroute" }], { name: "Radweg", nameLanguage: "de" }), NOW);
        const head = first(html, `#pcard-context-${kind}`)!;
        expect(text(head), `${lang} ${kind}`).toContain(BLOCKS_COPY[lang].place.city.context.names[kind]);
        expect(text(head), `${lang} ${kind}`).toContain("40");
        expect(first(html, `#pcard-context-${kind} span`)!.attrs["lang"], `${lang} ${kind}`).toBeUndefined();
        expect(html).toContain("Beispielroute");
      }
    expect(new Set(LIVE_LANGS.map((l) => BLOCKS_COPY[l].place.city.context.names.cycle_route)).size).toBe(LIVE_LANGS.length);
  });
  it("shows the first page and folds only the later ones", () => {
    const html = roadContextHtml("de", near("cycle_junction", Array.from({ length: 12 }, (_, i) => ({ name: `Knotenpunkt ${String(i + 1)}`, ref: String(i + 1) }))), NOW);
    expect(rows(html)).toHaveLength(12);
    expect(all(html.slice(0, html.indexOf("<details")), "li")).toHaveLength(5);
  });
  it("names a route once, by its nearest section, and every junction", () => {
    const two = [{ name: "Route 1", distanceM: 300 }, { name: "Route 1", distanceM: 120 }, { name: "Route 2", distanceM: 400 }];
    expect(rows(roadContextHtml("de", near("cycle_route", two), NOW))).toEqual([expect.stringMatching(/^Route 1 \(2×\) · 100 m/u), expect.stringMatching(/^Route 2.*400/u)]);
    expect(rows(roadContextHtml("de", near("cycle_junction", two), NOW))).toHaveLength(3);
    // a path is named by its type: two of one name are two paths, and neither vanishes
    const paths = rows(roadContextHtml("de", near("cycle_path", [{ name: "Einrichtungsradweg", distanceM: 100 }, { name: "Einrichtungsradweg", distanceM: 300 }]), NOW));
    expect(paths).toEqual([expect.stringMatching(/^Einrichtungsradweg · 100 m/u), expect.stringMatching(/^Einrichtungsradweg · 300 m/u)]);
    // two ways of one network: told apart by the publisher's words, on every page
    const ways = near("cycle_route", [{ name: "Netz", detail: "Radfahrstreifen" }, { name: "Netz", detail: "Waldweg" }]);
    expect(rows(roadContextHtml("de", ways, NOW))).toHaveLength(2);
    expect(rows(roadContextHtml("en", ways, NOW))).toEqual([expect.stringContaining("Radfahrstreifen"), expect.stringContaining("Waldweg")]);
  });
  it("says in every language of which day an old file is, once", () => {
    const old = near("cycle_path", [{ name: "Radfahrstreifen", detail: "Stand 29.04.2024", facts: { data_of: "2024-04-29" } }]);
    for (const lang of LIVE_LANGS) expect(roadContextHtml(lang, old, NOW).match(/2024/gu), lang).toHaveLength(1);
  });
});

describe("why the city traffic is empty, and the street's name", () => {
  it("a source that measures here and holds no value says so", () => {
    const a = hamburgTraffic();
    const state = { ...(a.data["states"] as Json[])[0]!, listsAll: true, counts: [], segments: [], notFlowing: 0 };
    const html = cityTrafficHtml("de", blockRead({ ...a, data: { ...a.data, states: [state], counts: [] } }), NOW);
    expect(text(first(html, "#pcard-city-traffic")!)).toBe(DE.place.city.traffic.title);
    expect(html).toContain(DE.place.city.traffic.noneListed);
    expect(html).toContain("credit");
  });
  it("a segment is named by its street where the source names it", () => {
    const a = hamburgTraffic();
    const state = (a.data["states"] as Json[])[0]!;
    const seg = { ...(state["segments"] as Json[])[0]!, street: "Musterallee" };
    expect(cityTrafficHtml("tr", blockRead({ ...a, data: { ...a.data, states: [{ ...state, segments: [seg] }] } }), NOW)).toContain('translate="no">Musterallee');
  });
  it("says it in every language", () => {
    for (const lang of LIVE_LANGS) expect(cityTrafficHtml(lang, blockRead(answer({ radiusM: 1500, states: [], counts: [], countsTotal: 0 }, [])), NOW), lang).toMatch(/1[.,]5/u);
  });
});

describe("a source that did not answer: nothing is said to be absent", () => {
  it("is read from the road status and from the answer's warning", () => {
    expect(lacksSources(read("listRoadConditions"))).toBe(false);
    expect(lacksSources(read("listRoadConditions", {}, PARTIAL))).toBe(true);
    expect(lacksSources(read("listRoadConditions", {}, WITHHELD))).toBe(false);
    expect(lacksSources(read("getMotorwayConditions", { roadStatus: { missingSources: [] } }, WITHHELD))).toBe(false);
    expect(lacksSources(read("getMotorwayConditions", { roadStatus: { missingSources: ["x"] } }))).toBe(true);
    expect(lacksSources(read("getMotorwayConditions", { roadStatus: { missingSources: [] } }))).toBe(false);
  });
  it("a source left out for its licence is left out, under either code, and never said not to have answered", () => {
    const own = { warnings: [{ code: "withheld", detail: "x" }] };
    for (const w of [WITHHELD, own]) {
      expect(leavesOut(read("listRoadConditions", {}, w))).toBe(true);
      expect(lacksSources(read("listRoadConditions", {}, w))).toBe(false);
      expect(cityTrafficHtml("de", blockRead({ data: answer({ radiusM: 1500, states: [], counts: [], countsTotal: 0 }, []).data, meta: { ...read("listRoadConditions").meta, ...w } }), NOW)).toContain(DE.gap.partial);
    }
    expect(leavesOut(read("listRoadConditions"))).toBe(false);
    expect(leavesOut(read("listRoadConditions", {}, { warnings: [{ code: "data_stale", detail: "x" }] }))).toBe(false);
  });
  it("the motorway page: with nothing reported, the sentence and no \"none\"", async () => {
    const page = async (missingSources: readonly string[]): Promise<string> => {
      const s = snapshotOf<{ data: Json; meta: Json }>("getMotorwayConditions")!;
      const body = { ...s, data: { ...s.data, lamp: "green", lampReasons: [], situations: [], roadWide: { closures: 0, jams: 0, warnings: 0, roadworks: 0 }, roadStatus: { ...(s.data["roadStatus"] as Json), items: [], missingSources } } };
      const m = createApiMock({ respond: { getMotorwayConditions: () => ({ status: 200, body }) } });
      const api = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
      const r = await resolveMotorwayPage("de", "a7", undefined, new URLSearchParams(), { cache: api, catalogue: api });
      return r.state === "current" ? r.html : "";
    };
    const whole = text(first(await page([]), "#motorway")!);
    const cut = text(first(await page(["x"]), "#motorway")!);
    expect(whole).not.toContain(DE.gap.note);
    expect(whole).toContain("ist auf dieser Autobahn keine Sperrung oder Baustelle als geplant gemeldet");
    expect(cut).toContain(DE.gap.note);
    expect(cut).not.toMatch(/als geplant gemeldet|Keine aktuellen Meldungen|0 Sperrungen|Sperrungen keine/u);
  }, 30_000);
  it("the place page: the card and the first block", () => {
    const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
    const page = (meta: Json): string => renderPlaceCards("de", { ...none, weather: read("getWeatherRisk", { lamp: "green", warnings: [], roadForecast: [] }), roads: read("listRoadConditions", { lamp: "green", lampReasons: [], situations: [] }, meta) }, { label: "Köln", slug: "koeln", now: NOW });
    const clear = page({});
    const cut = page(PARTIAL);
    expect(clear).not.toContain(DE.gap.note);
    expect(text(first(cut, "#place-status")!)).toContain(DE.gap.note);
    expect(text(first(cut, "#pcard-roads")!)).toContain(DE.gap.note);
    expect(text(first(cut, "#pcard-roads")!)).not.toContain("keine Sperrung");
    expect(roadsSummary("de", { closures: 0, jams: 2, roadworks: 0 }, "5 km", true)).not.toMatch(/keine/u);
    expect(roadsSummary("de", { closures: 0, jams: 2, roadworks: 0 }, "5 km")).toMatch(/keine/u);
  });
  it("the Land page's roads", () => {
    const card = (meta: Json): string => text(first(trafficCard("de", "05", { roads: read("listStateRoadConditions", { situations: [], motorways: [], roads: [] }, meta), jams: read("listStateRoadConditions", { situations: [] }), facts: null, weather: null } as unknown as StateReads, NOW), "#state-traffic")!);
    expect(card(PARTIAL)).toContain(DE.gap.note);
    expect(card({})).not.toContain(DE.gap.note);
  });
  it.each(["reports", "jams"] as const)("the home's %s tile, with rows left out, with none and with an empty outcome", (tile) => {
    const recorded = snapshotOf<{ data: Json[] }>("listSources")!;
    const row = (family: string, shown: boolean): Json => ({ ...recorded.data[0], family, shown });
    holdSourceRows(sourceRowsOf({ ...recorded, data: [...recorded.data, row("x", true), row("x_withheld", false)] }));
    for (const lang of LIVE_LANGS) {
      const note = BLOCKS_COPY[lang].gap.note;
      // a family the API may not show, or does not list, is no source that failed to answer
      for (const kind of ["rows", "none", "empty"] as const) expect(renderTile(lang, tile, kind, ["x_withheld", "x_unlisted"]), lang).toBe(renderTile(lang, tile, kind, []));
      for (const kind of ["rows", "none", "empty"] as const) {
        expect(renderTile(lang, tile, kind, ["x"]), `${lang} ${kind}`).toContain(note);
        expect(renderTile(lang, tile, kind, []), `${lang} ${kind}`).not.toContain(note);
      }
    }
    expect(renderTile("de", tile, "empty", ["x"])).not.toContain("nichts zu melden");
    expect(renderTile("de", tile, "none", ["x"])).not.toMatch(/nichts zu melden|keine Staus/u);
    holdSourceRows(null);
  });
});

describe("the own time of the phase whose words a row shows", () => {
  const base = { ...(exampleOf<{ data: Situation }>("getRoadSituation").data), kind: "closure", blocked: true, validity: { from: "2026-12-01T08:00:00Z", until: "2027-03-01T08:00:00Z" } } as Situation;
  const at = (from: string, until: string | null): Situation => ({ ...base, wordsPhase: { from, until, state: "in_force" } });
  const w = DE.entries.when;
  it("absent, null or without a start: as before", () => {
    for (const wordsPhase of [undefined, null, {}, { from: null, until: null }, { from: "x" }]) expect(whenText("de", { ...base, ...(wordsPhase === undefined ? {} : { wordsPhase }) } as Situation, NOW)).toBe(whenText("de", base, NOW));
    expect(whenText("de", at("2026-12-01T08:00:00Z", "2027-03-01T08:00:00Z"), NOW)).toBe(whenText("de", base, NOW));
  });
  it("in force, yet to begin, ended: the phase's time first, the whole work's as such", () => {
    const [running] = [whenText("de", at("2026-12-20T08:00:00Z", "2026-12-30T08:00:00Z"), NOW)];
    expect(running).toMatch(/^So\., 20\. Dez\., 09:00 – Mi\., 30\. Dez\., 09:00 · läuft jetzt, endet in 6 Tagen · Arbeiten insgesamt: Di\., 1\. Dez\./u);
    const next = whenText("de", at("2026-12-28T08:00:00Z", "2026-12-30T08:00:00Z"), NOW);
    expect(next).toContain("beginnt in 4 Tagen");
    expect(next).not.toContain(w.running);
    const past = whenText("de", { ...at("2026-12-02T08:00:00Z", "2026-12-10T08:00:00Z"), wordsPhase: { from: "2026-12-02T08:00:00Z", until: "2026-12-10T08:00:00Z", state: "ended" } }, NOW);
    expect(past).toContain(w.phaseEnded);
    expect(past).not.toContain(w.running);
    for (const lang of LIVE_LANGS) expect(whenText(lang, at("2026-12-28T08:00:00Z", null), NOW), lang).toContain(BLOCKS_COPY[lang].entries.when.whole.replace("{span}", "").trim());
  });
  it("the first block says from when a phase that has not begun, and the news counts the phase", () => {
    expect(String(whenOfRow("de", "closures", at("2026-12-28T08:00:00Z", "2026-12-30T08:00:00Z"), NOW))).toMatch(/^ab /u);
    expect(String(whenOfRow("de", "closures", at("2026-12-20T08:00:00Z", "2026-12-30T08:00:00Z"), NOW))).toContain("30. Dez.");
    const row = { ...at("2026-12-20T08:00:00Z", "2026-12-30T08:00:00Z"), sourceFamily: "autobahn" };
    expect(closuresOf({ situations: [row] })[0]?.until).toEqual(phaseOf(row)?.until);
    expect(closuresOf({ situations: [{ ...row, wordsPhase: null }] })[0]?.until).toEqual(new Date("2027-03-01T08:00:00Z"));
    expect(fill(w.from, { a: "x" })).toBe("ab x");
  });
});
