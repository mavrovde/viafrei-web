/**
 * What viafrei-api 2.26.0 states beyond 2.24: what a town says of its speed checks (counts with their period, the reason,
 * the office, its page: viafrei-api#547), a loading bay's length and its rule for vehicles without emissions, and the
 * phase of the works a row's words are of, with an open start (#548, #553). Rows, families and credits are SYNTHETIC.
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { berlinWhen, type BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { aroundAmpelHtml } from "../src/features/motorway/around-ampel.js";
import type { Around, AroundItem } from "../src/features/motorway/around.js";
import { greenText, lampedNow } from "../src/features/situation/lamp.js";
import { phaseNow, phaseOf } from "../src/features/situation/phase.js";
import type { Situation } from "../src/features/situation/situation.js";
import { whenText } from "../src/features/situation/when.js";
import { whenOfRow } from "../src/blocks/motorway-first.js";
import { speedCard } from "../src/features/motorway/speed.js";
import { plannedSituation } from "../src/features/motorway/planned.js";
import { messagesCard } from "../src/features/motorway/messages.js";
import { announcementsOf, closuresOf } from "../src/blocks/news-traffic.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { roadContextHtml } from "../src/blocks/road-context.js";
import { longClosures } from "../src/features/state/situations.js";
import { countsText, ownPageOf, speedFactsHtml, speedFactsOf, speedNotesHtml } from "../src/blocks/speed-facts.js";
import { TAGS } from "../src/lib/dates.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { exampleOf, snapshotOf } from "./api-mock.js";

type Row = Record<string, unknown>;
const NOW = new Date("2026-12-25T06:00:00Z");
const s = snapshotOf<{ data: { osm: Row[] }; meta: BlockRead["meta"] }>("listSpeedCameras")!;
const credit = { ...s.meta.attribution[0]!, family: "town_a", domain: "roads", publisher: "Stadt A", text: "Stadt A (Testzeile)", shareAlike: false, shareAlikeOffer: null } as BlockRead["meta"]["attribution"][number];
const meta = { ...s.meta, attribution: [credit, ...s.meta.attribution], notesByFamily: {} };
const YEAR = { from: "2024-01-01", to: "2024-12-31", cases: 5000, checks: null, vehicles: null, violations: null };
const office = { phone: "0000/1", email: "amt@town.example" };
const site = (id: string, o: Row = {}): Row => ({ ...s.data.osm[0]!, id, kind: "measuring_site", enforces: "speed", street: `Weg ${id}`, locationLabel: null, limitKmh: null, lorryLimitKmh: null, firstDay: null, lastDay: null, dataAsOf: "2026-11-01", staleYear: null, direction: null, location: null, sourceFamily: "town_a", municipality: "Beispielstadt", basis: "list", reason: null, counts: null, office: null, publisherUrl: null, ...o });
const read = (official: Row[], osm: Row[] = []): BlockRead => ({ data: { official, officialTotal: official.length, osm, osmTotal: osm.length }, meta, heldMs: 0, stale: false });
const NONE: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const placeCard = (rows: Row[], lang: Lang = "de"): string => {
  const html = renderPlaceCards(lang, { ...NONE, speed: read([], s.data.osm.slice(0, 1)), speedTown: read(rows) }, { label: "Beispielstadt", slug: "beispielstadt", now: NOW });
  const at = html.lastIndexOf("<article", html.indexOf('id="pcard-speed"'));
  return html.slice(at, html.indexOf("</article>", at));
};

describe("what a town states of its speed checks", () => {
  it.each(LIVE_LANGS)("%s: counts, reason, caution, page and office, on the place page and a motorway's", (lang) => {
    const w = BLOCKS_COPY[lang].place.speed;
    const rows = [site("1", { counts: YEAR, basis: "yearly_statistic", office, publisherUrl: "https://town.example/a" }), site("2", { reason: "Schulweg", office, publisherUrl: "https://town.example/a" })];
    for (const html of [placeCard(rows, lang), speedCard(lang, read(rows), NOW)]) {
      const li = all(html, "li").map(text);
      expect(li.find((l) => l.includes("Weg 1"))).toContain(`${w.counts.cases}: ${new Intl.NumberFormat(TAGS[lang]).format(5000)} (2024)`);
      expect(li.find((l) => l.includes("Weg 2"))).toContain(w.reason);
      if (lang !== "de") expect(all(html, 'q[lang="de"]').map(text)).toContain("Schulweg");
      const notes = all(html, ".pcard__note").map(text);
      expect(notes).toContain(w.past);
      expect(notes).toContain(`${w.page} (Beispielstadt)`);
      expect(notes).toContain(`${w.office} (Beispielstadt): 0000/1, amt@town.example`);
      // the office and the shared page once for the list, not in every row; the usage notice stays the lead
      expect(html.split("0000/1")).toHaveLength(2);
      expect(html.split("https://town.example/a")).toHaveLength(2);
      expect(html.indexOf(w.past)).toBeGreaterThan(html.indexOf("Weg 2"));
    }
  });
  it("a count never stands without its period; a value not published is not said", () => {
    expect(countsText("de", YEAR)).toBe("Fälle: 5.000 (2024)");
    expect(countsText("de", { from: "2026-01-26", to: "2026-11-26", checks: 1, vehicles: 2000, violations: 0, cases: null })).toBe("Kontrollen: 1, gemessene Fahrzeuge: 2.000, Verstöße: 0 (26. Januar 2026 – 26. November 2026)");
    for (const o of [{ to: "2024-12-30" }, { from: "2024-01-02" }, { from: "2023-01-01" }]) expect(countsText("de", { ...YEAR, ...o })).toContain(" – ");
    expect(countsText("de", { ...YEAR, from: "2024-05-01", to: "2024-05-01" })).toBe("Fälle: 5.000 (1. Mai 2024)");
    for (const v of [null, undefined, {}, { ...YEAR, cases: null }, { ...YEAR, from: null }, { ...YEAR, to: null }, { ...YEAR, from: "x 2024-01-01" }, { ...YEAR, to: "2024-12-31x" }, { ...YEAR, from: "2024-01-01x" }]) expect(countsText("de", v)).toBeNull();
  });
  it("a town's one page stands once below the list, beside a neighbour town without one too; a town with several has each on its row; what is no web address is no link", () => {
    const [a, b, bad] = ["https://a.example/", "http://b.example/", "javascript:alert(1)"].map((publisherUrl, i) => site(String(i), { publisherUrl }));
    const none = site("9", { municipality: "Nebenort" });
    const below = (rows: Row[]): string[] => all(speedNotesHtml("de", rows), "p").map(text);
    for (const rows of [[a!], [a!, a!], [a!, none], [a!, site("8")], [a!, bad!]]) {
      expect(below(rows)).toEqual(["Seite der Stadt (Beispielstadt)"]);
      expect(rows.map(ownPageOf(rows))).toEqual(rows.map(() => null));
    }
    expect(below([a!, { ...a!, municipality: "Nebenort" }, { ...a!, municipality: null }])).toEqual(["Seite der Stadt (Beispielstadt)", "Seite der Stadt (Nebenort)", "Seite der Stadt"]);
    expect(below([a!, b!])).toEqual([]);
    expect([a!, b!, bad!, none].map(ownPageOf([a!, b!, bad!, none]))).toEqual(["https://a.example/", "http://b.example/", null, null]);
    expect(speedFactsHtml("de", speedFactsOf("de", a!, "https://a.example/")).join("")).toContain('href="https://a.example/"');
    expect(speedFactsHtml("de", speedFactsOf("de", a!, null))).toEqual([]);
    expect(below([bad!])).toEqual([]);
  });
  it("two towns' offices stand apart, one without a town by itself; the caution only beside figures of the past", () => {
    const notes = (rows: Row[]): string[] => all(speedNotesHtml("de", rows), "p").map(text);
    expect(notes([site("1", { office }), site("2", { office }), site("3", { office: { phone: null, email: "x@town.example" }, municipality: null }), site("4", { office: { phone: null, email: null } })])).toEqual(["Auskunft der Stadt (Beispielstadt): 0000/1, amt@town.example", "Auskunft der Stadt: x@town.example"]);
    for (const [basis, n] of [["yearly_statistic", 1], ["check_log", 1], ["list", 0], ["announcement", 0]] as const) expect(notes([site("1", { basis })]), basis).toHaveLength(n);
  });
  it("the reason is quoted as text, never as markup, on the German page too", () => {
    expect(speedFactsHtml("de", speedFactsOf("de", { reason: "<b>Lärm</b>" }, null))).toEqual(["Grund laut Stadt: „&lt;b&gt;Lärm&lt;/b&gt;“"]);
  });
});

describe("loading bays and traffic cameras", () => {
  const item = (o: Row): Row => ({ name: "Hafenweg", ref: null, detail: null, variant: "load_deliver", facts: null, distanceM: 200, location: null, sourceFamily: "town_a", publishedSeenAt: null, ...o });
  const block = (items: Row[], lang: Lang = "de", cameras: Row[] = []): string => roadContextHtml(lang, { ...read([]), data: { kinds: items.length === 0 ? [] : [{ kind: "loading_zone", total: items.length, radiusM: 500, variants: null, items }], cameras: { radiusM: 5000, total: cameras.length, items: cameras } } }, NOW);
  it("a bay named by its kind and its rule says the rule once", () => {
    const rule = "Absolutes Halteverbot 0-24 Uhr";
    const html = block([item({ name: `Lade- und Lieferbereich (auch temporär): ${rule}`, detail: rule })]);
    expect(html.split(rule)).toHaveLength(2);
    expect(html).toContain(">Lade- und Lieferbereich (auch temporär)</span>");
    // a name that is the rule and nothing more stays; one that only holds it inside stays whole
    expect(block([item({ name: rule, detail: rule })])).toContain(`>${rule}</span>`);
    expect(block([item({ name: `${rule} Markt`, detail: rule })])).toContain(`>${rule} Markt</span>`);
    expect(block([item({ name: null, detail: rule })]).split(rule)).toHaveLength(2);
  });
  it.each(LIVE_LANGS)("%s: length and the rule for vehicles without emissions, only where published; the cameras' block says that we hold no picture", (lang) => {
    const l = BLOCKS_COPY[lang].place.city.context.loading;
    const said = block([item({ facts: { length_m: 12, emission_free_only: true } })], lang);
    expect(said).toContain(fill(l.length, { m: "12" }));
    expect(said).toContain(l.emissionFree);
    for (const facts of [null, { length_m: null, emission_free_only: null }, { emission_free_only: false }]) {
      const none = block([item({ facts })], lang);
      expect(none).not.toContain(l.emissionFree);
      expect(none).not.toMatch(/\d+ m[ )<;]*(?:lang|long)/u);
      expect(none).toContain("Hafenweg");
    }
    const words = BLOCKS_COPY[lang].place.city.context.noPicture;
    expect(said).not.toContain(words);
    expect(all(block([], lang, [{ id: "c1", label: "Nordbrücke", distanceM: 900, location: null, sourceFamily: "town_a", publishedSeenAt: null }]), ".pcard__note").map(text)).toContain(words);
  });
});

describe("a phase whose start the publisher leaves open", () => {
  const base = { ...exampleOf<{ data: Situation }>("getRoadSituation").data, kind: "closure", blocked: true, validity: { from: "2026-12-01T08:00:00Z", until: "2027-03-01T08:00:00Z" } } as Situation;
  const till = (until: string, state = "in_force"): Situation => ({ ...base, wordsPhase: { from: null, until, state } });
  const w = BLOCKS_COPY.de.entries.when;
  it("says its end alone, never the whole work's start as its own", () => {
    expect(phaseOf(till("2026-12-30T08:00:00Z"))).toEqual({ from: null, until: new Date("2026-12-30T08:00:00Z") });
    const now = whenText("de", till("2026-12-30T08:00:00Z"), NOW);
    expect(now).toMatch(/^bis Mi\., 30\. Dez\., 09:00 · läuft jetzt, endet in 5 Tagen · Arbeiten insgesamt: Di\., 1\. Dez\./u);
    const over = whenText("de", till("2026-12-20T08:00:00Z", "ended"), NOW);
    expect(over).toContain(w.phaseEnded);
    expect(over).not.toContain(w.running);
    expect(String(whenOfRow("de", "closures", till("2026-12-30T08:00:00Z"), NOW))).toBe(`bis ${berlinWhen("de", new Date("2026-12-30T08:00:00Z"), NOW)}`);
    expect(closuresOf({ situations: [{ ...till("2026-12-30T08:00:00Z"), sourceFamily: "autobahn" }] })[0]?.since).toBeNull();
  });
  it("a planned closure's entry carries the phase", () => {
    const wordsPhase = { from: "2027-01-10T07:00:00Z", until: null, state: "not_begun" };
    const s = plannedSituation({ title: "A7 | AS X - AS Y", subtitle: null, from: base.validity.from, to: base.validity.until, wordsPhase }, 0);
    expect(s.wordsPhase).toEqual(wordsPhase);
    expect(whenText("de", s, NOW)).toMatch(/^ab So\., 10\. Jan\. 2027, 08:00, Ende nicht gemeldet · beginnt in 16 Tagen · Arbeiten insgesamt/u);
  });
});

// The page is written at every request over an answer kept for minutes: the clock decides, not the answer's `state`.
describe("a phase that begins or ends while its answer is kept", () => {
  const START = "2026-12-25T06:00:00Z", END = "2026-12-25T08:00:00Z";
  const READ = new Date("2026-12-25T05:55:00Z");
  const wordsPhase = { from: START, until: END, state: "not_begun" };
  const s = { ...exampleOf<{ data: Situation }>("getRoadSituation").data, kind: "closure", blocked: true, closureScope: "carriageway", validity: { from: "2026-12-01T08:00:00Z", until: "2027-03-01T08:00:00Z" }, wordsPhase } as unknown as Situation;
  const reasons = [{ reason: "narrowing", lamp: "amber", count: 2 }];
  const w = BLOCKS_COPY.de.entries.when;
  it.each([["05:59", "to come"], ["06:00", "runs"], ["06:05", "runs"], ["07:59", "runs"], ["08:00", "over"]] as const)("read before its start, delivered at %s: %s", (at, is) => {
    const now = new Date(`2026-12-25T${at}:00Z`);
    const own = whenText("de", s, now).split(" · Arbeiten insgesamt")[0]!;
    expect([own.includes(w.running), own.includes("beginnt"), own.includes(w.phaseEnded)]).toEqual([is === "runs", is === "to come", is === "over"]);
    const read = { lamp: "amber", lampReason: "narrowing", lampReasons: reasons, situations: [s] };
    if (is === "runs") expect(lampedNow(read, now, READ)).toMatchObject({ lamp: "red", lampReason: "road_closed", lampReasons: [{ reason: "road_closed", lamp: "red", count: 1 }, ...reasons] });
    else expect(lampedNow(read, now, READ)).toBe(read);
    expect(String(whenOfRow("de", "closures", s, now))).toMatch(is === "to come" ? /^ab / : /bis /u);
  });
  it.each([["07:59", "in_force"], ["08:00", "reached"], ["08:02", "reached"], ["20:00", "ended"]] as const)("read while it ran, delivered at %s: %s; the closure stands until the whole works end", (at, is) => {
    const now = new Date(`2026-12-25T${at}:00Z`);
    const x = { ...s, road: "A7", sourceFamily: "autobahn", validity: { from: "2026-12-01T08:00:00Z", until: "2026-12-25T20:00:00Z" }, wordsPhase: { ...wordsPhase, from: "2026-12-20T06:00:00Z", state: "in_force" } } as Situation;
    expect(phaseNow(x, now)).toBe(is);
    const own = whenText("de", x, now).split(" · Arbeiten insgesamt")[0]!;
    expect([own.includes(w.running), own.includes(w.phaseNextUnread), own.includes(w.phaseEnded)]).toEqual([is === "in_force", is === "reached", is === "ended"]);
    const kept = is !== "ended";
    expect(longClosures({ ...read([]), data: { situations: [x] } }, now)).toHaveLength(kept ? 1 : 0);
    expect(announcementsOf(closuresOf({ situations: [x] }), now)).toHaveLength(kept ? 1 : 0);
    if (is === "reached") expect(whenOfRow("de", "closures", x, now)).toBeNull();
    for (const lang of LIVE_LANGS) if (is === "reached") expect(whenText(lang, x, now), lang).toContain(BLOCKS_COPY[lang].entries.when.phaseNextUnread);
  });
  it("a green lamp over a closure that is not in force: nothing in force is reported; else nothing is", () => {
    const now = new Date(END);
    const ended = { ...s, wordsPhase: { ...wordsPhase, state: "ended" } };
    const plain = (from: string, until: string | null): object => ({ ...s, wordsPhase: undefined, validity: { from, until } });
    for (const lang of LIVE_LANGS) {
      const c = BLOCKS_COPY[lang].mw.ampel;
      expect(c.greenListed, lang).not.toBe(c.green);
      expect(c.greenListed, lang).toContain("{t}");
      for (const x of [ended, plain("2026-12-26T00:00:00Z", null), plain(START, END)]) expect(greenText(lang, [{ blocked: false }, x], now), lang).toBe(c.greenListed);
      for (const x of [null, "x", {}, { blocked: true }, { ...ended, blocked: false }, { ...ended, closureScope: "ramp" }, plain(START, null), { ...s, wordsPhase: { ...wordsPhase, state: "in_force" }, validity: { from: START, until: null } }]) expect(greenText(lang, [x], now), lang).toBe(c.green);
      for (const x of [undefined, [], {}]) expect(greenText(lang, x, now), lang).toBe(c.green);
    }
  });
  it("what the times do not decide is the API's state", () => {
    const at = (p: object, until: string | null = null): unknown => phaseNow({ wordsPhase: p, validity: { until } }, new Date(END));
    expect(at({ from: START, until: null, state: "ended" })).toBe("ended");
    expect(at({ from: START, until: null, state: "not_begun" })).toBe("in_force");
    expect(at({ from: START, until: "2026-12-26T00:00:00Z", state: "ended" })).toBe("in_force");
    expect(at({ from: "2026-12-26T00:00:00Z", until: null, state: "in_force" })).toBe("in_force");
    expect(at({ from: "2026-12-26T00:00:00Z", until: null, state: "not_begun" })).toBe("not_begun");
    expect(at({ from: START, until: null, state: "in_force" }, END)).toBe("ended");
    for (const o of [{}, { validity: null }, { wordsPhase: { from: null, until: null, state: "in_force" } }]) expect(phaseNow(o, NOW)).toBeNull();
  });
  it("only a closure of the carriageway the answer gave as still to come turns the lamp red, and it joins those counted", () => {
    const now = new Date("2026-12-25T06:05:00Z");
    const lamp = (x: object, lampReasons: object[] = []): unknown => (lampedNow({ lamp: "amber", lampReasons, situations: [x] }, now, READ) as { lamp: unknown }).lamp;
    expect(lamp(s)).toBe("red");
    expect(lamp({ ...s, wordsPhase: { ...wordsPhase, until: null } })).toBe("red");
    for (const o of [{ blocked: false }, { closureScope: "ramp" }, { wordsPhase: undefined }, { wordsPhase: null }, { wordsPhase: { ...wordsPhase, state: "in_force" } }, { wordsPhase: { ...wordsPhase, from: null } }]) expect(lamp({ ...s, ...o }), JSON.stringify(o)).toBe("amber");
    expect(lampedNow({ lamp: "red", lampReasons: [{ reason: "road_closed", lamp: "red", count: 3 }], situations: [s, s] }, now, READ)).toMatchObject({ lampReasons: [{ count: 5 }] });
    for (const x of [null, undefined, "x", {}, { lampReasons: [], situations: [null] }, { situations: [s] }, { lampReasons: [] }]) expect(lampedNow(x, now, READ)).toBe(x);
  });
  it("a Land's long closures: a phase counts from its own start and until its own end", () => {
    const at = (from: string | null, until: string | null): Row => ({ ...s, id: `${String(from)}/${String(until)}`, road: "A7", sourceFamily: "town_a", wordsPhase: { from, until, state: "in_force" } });
    const rows = [at("2026-12-20T06:00:00Z", null), at("2026-12-20T06:00:00Z", "2026-12-26T06:00:00Z"), { ...at("2026-12-20T06:00:00Z", "2026-12-24T06:00:00Z"), wordsPhase: { from: "2026-12-20T06:00:00Z", until: "2026-12-24T06:00:00Z", state: "ended" } }, at("2026-12-25T05:00:00Z", null), at(null, "2026-12-26T06:00:00Z")];
    expect(longClosures({ ...read([]), data: { situations: [...rows, { ...s, id: "whole", road: "A7", wordsPhase: undefined }] } }, NOW).map((x) => x.id)).toEqual(["whole", "2026-12-20T06:00:00Z/2026-12-26T06:00:00Z", "2026-12-20T06:00:00Z/null"]);
  });
  it("a message along the motorway says the phase's time beside its words", () => {
    const m = { kind: "roadworks", title: "Bauarbeiten", place: null, detail: "Phase 1", junction: null, since: "2026-12-01T08:00:00Z", until: null, sourceFamily: "town_a", authorFamily: null, creditedFamilies: [], copies: 1, location: null };
    const card = (o: Row): string => messagesCard("de", "A7", { ...read([]), data: { messages: { state: "ok", items: [{ ...m, ...o }], policeSight: [] } } }, NOW);
    expect(card({ wordsPhase })).toContain(whenText("de", { validity: { from: m.since, until: null }, wordsPhase }, NOW));
    expect(card({})).not.toContain("Arbeiten insgesamt");
    expect(card({})).toContain("1. Dez.");
  });
});

it("the position's Ampel: a kept answer's closure whose phase has begun since is red; one that is over leaves the green line saying in force", () => {
  const [begins, ends] = ["2026-12-20T06:00:00Z", "2026-12-25T08:00:00Z"];
  const item = (state: string): AroundItem => ({ kind: "closure", id: "x", along: 0, name: null, metres: 300, side: null, j: null, lat: 50, lon: 8, jam: null,
    situation: { blocked: true, closureScope: "carriageway", validity: { from: begins, until: null }, wordsPhase: { from: begins, until: ends, state } } as unknown as Situation });
  const card = (state: string, at: string): string => aroundAmpelHtml("de", { road: "A7", onRoad: true, radiusKm: 10, items: [item(state)], lamp: { lamp: "green", reasons: [] } } as unknown as Around, null, new Date(at), new Date(at), new Date("2026-12-19T06:00:00Z"), false);
  expect(card("not_begun", begins)).toMatch(/ampel--red.*Vollsperrung/su);
  expect(card("not_begun", "2026-12-20T05:59:00Z")).toContain("nichts in Kraft gemeldet");
  expect(card("ended", ends)).toMatch(/ampel--green.*nichts in Kraft gemeldet/su);
});
