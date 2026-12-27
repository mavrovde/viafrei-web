/** The place's traffic light: which reasons it names, the colour they give, and the line it says with none. */
import { all } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { firstReason, placeAmpelHtml } from "../src/blocks/place-cards.js";
import type { BlockRead } from "../src/blocks/common.js";
import { answer, each, hours, NOON, report, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const why = (reason: unknown, lamp: unknown = "amber", count: unknown = 2): Row => ({ reason, lamp, count });
const roads = (lamp: string, lampReasons: readonly unknown[] = [], o: Parameters<typeof answer>[2] = {}, situations: readonly unknown[] = []): BlockRead => answer({ lamp, lampReasons, situations }, ["autobahn"], o);
const weather = (lamp: string, warnings: readonly unknown[] = [], o: Parameters<typeof answer>[2] = {}): BlockRead => answer({ lamp, warnings }, ["dwd_warnings", "dwd_radar"], o);
const fresh = (...entries: readonly Row[]) => ({ meta: { freshness: entries } });
const old = (family: string, dataAsOf: string | null = hours(-3)): Row => ({ family, dataAsOf, stale: true });

const GREEN = weather("green");
const ampel = (r: BlockRead | null, w: BlockRead | null = GREEN): string => placeAmpelHtml("de", "Kassel", r, w, NOON);
/** Each reason with its colour and the card it links to. */
const reasons = (html: string): string[] =>
  [...html.matchAll(/<li class="ampel__reason ampel__reason--(\w+)( ampel__reason--in-\w+)?">([\s\S]*?)<\/li>/gu)].map((m) => `${m[1]!}: ${words(m[3]!)}${/href="(#[^"]*)"/u.exec(m[3]!)?.[1]?.replace(/^/u, " -> ") ?? ""}${m[2] === undefined ? "" : ` [${m[2].slice(" ampel__reason--in-".length)}]`}`);
const colour = (html: string): string => /class="pcard pcard--\w+ ampel ampel--(\w+)/u.exec(html)?.[1] ?? "";
const line = (html: string): string => each(html, "p", 'id="pampel-line"')[0] ?? "";

const UNREAD = "yellow: Sicht eingeschränkt: die Verkehrsmeldungen für diesen Ort sind derzeit nicht lesbar";
const IN_ROADS = " -> #pcard-roads [roads]";

describe("the roads' reasons", () => {
  it.each<[string, BlockRead | null, string, string[]]>([
    ["none", roads("green"), "green", []],
    ["a read that failed", null, "yellow", [UNREAD]],
    ["an answer without a lamp", roads("blue"), "yellow", [UNREAD]],
    ["an answer that is none", answer(null), "yellow", [UNREAD]],
    ["each code in the motorway pages' words, a code without one as a warning", roads("red", [why("road_closed", "red", 1), why("ramp_closed"), why("jam"), why("narrowing"), why("weather_warning"), why("new_code")]), "red",
      ["red: Vollsperrung · 1 ×", "yellow: Auf- oder Abfahrt gesperrt · 2 ×", "yellow: Stau · 2 ×", "yellow: Baustelle mit Einengung · 2 ×", "yellow: Warnmeldung · 2 ×", "yellow: Warnmeldung · 2 ×"].map((x) => x + IN_ROADS)],
    ["a source out of sight, without the count of sources", roads("amber", [why("limited_sight")]), "yellow", [`yellow: Sicht eingeschränkt${IN_ROADS}`]],
    ["what is no reason is left out", roads("amber", [null, "jam", why(5), why("jam", "blue"), why("jam", "amber", "2"), why("jam", "amber", 0), why("jam", "amber", 1)]), "yellow", [`yellow: Stau · 1 ×${IN_ROADS}`]],
  ])("%s", (_, r, lamp, list) => {
    const html = ampel(r);
    expect([colour(html), reasons(html)]).toEqual([lamp, list]);
  });

  const STALE = `yellow: Sicht eingeschränkt: Meldungen der Autobahn GmbH möglicherweise veraltet (Stand 09:00)${IN_ROADS}`;
  it.each<[string, string, readonly Row[], string, string[]]>([
    ["over a green lamp", "green", [], "yellow", [STALE]],
    ["under a red lamp, after its reasons", "red", [why("jam", "red")], "red", [`red: Stau · 2 ×${IN_ROADS}`, STALE]],
    ["said once, in its own words", "amber", [why("limited_sight")], "yellow", [STALE]],
  ])("old reports with their Stand: %s", (_, lamp, list, shown, texts) => {
    const html = ampel(roads(lamp, list, fresh(old("autobahn"))));
    expect([colour(html), reasons(html)]).toEqual([shown, texts]);
  });
  it("a kept answer that names no time says when it was written", () => {
    expect(reasons(ampel(roads("green", [], { stale: true })))).toEqual([STALE.replace("09:00", "12:00")]);
  });
  it("a closure begun since the answer was written turns it red; without an answer nothing is judged", () => {
    const begun = report("closures", { kind: "closure", blocked: true, validity: { from: hours(-1), until: null } }).s;
    const r = roads("green", [], { meta: { generatedAt: hours(-2) } }, [begun]);
    expect([colour(ampel(r)), reasons(ampel(r))]).toEqual(["red", [`red: Vollsperrung · 1 ×${IN_ROADS}`]]);
  });
});

describe("the weather's reasons", () => {
  const IN = " -> #pcard-warnings [warnings]";
  const ROADS = roads("green");
  const of = (w: BlockRead | null): [string, string[]] => [colour(ampel(ROADS, w)), reasons(ampel(ROADS, w))];
  it.each<[string, BlockRead | null, string, string[]]>([
    ["a read that failed", null, "yellow", ["yellow: Unwetter: Gerade nicht lesbar — wir zeigen hier nichts, statt etwas Falsches."]],
    ["an answer without a lamp", weather("blue"), "yellow", ["yellow: Unwetter: Gerade nicht lesbar — wir zeigen hier nichts, statt etwas Falsches."]],
    ["an answer that is none", answer(null), "yellow", ["yellow: Unwetter: Gerade nicht lesbar — wir zeigen hier nichts, statt etwas Falsches."]],
    ["one warning", weather("red", [{}]), "red", [`red: Warnmeldung · 1 amtliche Warnung${IN}`]],
    ["several", weather("amber", [{}, {}]), "yellow", [`yellow: Warnmeldung · 2 amtliche Warnungen${IN}`]],
    ["a warning that lights no lamp", weather("green", [{}]), "green", []],
    ["old warnings keep it from green", weather("green", [], fresh(old("dwd_warnings"))), "yellow", [`yellow: Wetterwarnungen (DWD): veraltet · Stand 09:00${IN}`]],
    ["old warnings under a red lamp", weather("red", [{}], fresh(old("dwd_warnings"))), "red", [`red: Warnmeldung · 1 amtliche Warnung${IN}`, `yellow: Wetterwarnungen (DWD): veraltet · Stand 09:00${IN}`]],
    ["old warnings without a time", weather("green", [], fresh(old("dwd_warnings", null))), "yellow", [`yellow: Wetterwarnungen (DWD): veraltet${IN}`]],
    ["no warning, an old road forecast", weather("amber", [], fresh({ family: "dwd_warnings", dataAsOf: hours(0), stale: false }, old("dwd_road_forecast"))), "yellow", ["yellow: Vorhersage für die Fahrbahn: veraltet · Stand 09:00"]],
    ["no warning, another old source of no known time", weather("amber", [], fresh(old("dwd_radar", null))), "yellow", ["yellow: Wetterwarnungen (DWD): veraltet"]],
    ["no warning and no old source", weather("amber"), "yellow", ["yellow: Wetterwarnungen (DWD): Sicht eingeschränkt"]],
  ])("%s", (_, w, lamp, list) => expect(of(w)).toEqual([lamp, list]));

  it("the warnings' credit stands with their count alone, without the radar's", () => {
    const credits = (w: BlockRead): string[] => each(ampel(ROADS, w), "p", 'class="credit[^"]*"');
    expect(credits(weather("red", [{}]))).toHaveLength(1);
    expect(credits(weather("red", [{}]))[0]).not.toContain("dwd_radar");
    expect([credits(weather("green", [{}])), credits(weather("green", [], fresh(old("dwd_warnings")))), credits(weather("amber"))]).toEqual([[], [], []]);
    expect(ampel(ROADS, null)).not.toContain("undefined");
  });
  it("a note no source carries is left to the warnings card", () => {
    expect(ampel(ROADS, weather("red", [{}], { meta: { notes: { condition: ["Allgemeiner Hinweis"], purpose: [] } } }))).not.toContain("Allgemeiner Hinweis");
  });
});

describe("the light as a whole", () => {
  it.each<[string, string, string]>([["red", "amber", "red"], ["amber", "red", "red"], ["amber", "green", "yellow"], ["green", "amber", "yellow"], ["green", "green", "green"]])("the worse of the two: roads %s, weather %s", (r, w, shown) => {
    const html = ampel(roads(r), weather(w));
    expect(colour(html)).toBe(shown);
    expect(each(html, "text", "is-on")).toEqual([{ red: "Rot", yellow: "Gelb", green: "Grün" }[shown]]);
  });
  it("its three lamps stand one under the other and do not overlap", () => {
    const cy = [...ampel(roads("green")).matchAll(/<circle class="ampel__lamp ampel__lamp--(\w+)[^>]* cy="(-?[\d.]+)" r="(\d+)"/gu)].map((m) => ({ lamp: m[1], y: Number(m[2]), r: Number(m[3]) }));
    expect(cy.map((x) => x.lamp)).toEqual(["red", "yellow", "green"]);
    for (const [i, x] of cy.entries()) expect(x.y - x.r).toBeGreaterThan(i === 0 ? 0 : cy[i - 1]!.y + cy[i - 1]!.r);
  });
  it("with no reason it says so, at the older answer's time, and gives no list", () => {
    const html = placeAmpelHtml("de", "Kassel", { ...roads("green"), meta: { ...roads("green").meta, generatedAt: hours(-1) } }, GREEN, NOON);
    expect(line(html)).toBe("Grün — Nach unseren Quellen (Stand 11:00) nichts gemeldet — keine Garantie für freie Fahrt.");
    expect(all(html, "ol")).toEqual([]);
    expect(line(ampel(roads("green", [why("jam")])))).toBe("Grün");
    expect(all(ampel(roads("green", [why("jam")])), "ol")).toHaveLength(1);
  });
  it("over a closure that has not begun it speaks of what is in force", () => {
    const later = report("closures", { kind: "closure", blocked: true, validity: { from: hours(5), until: null } }).s;
    expect(line(ampel(roads("green", [], {}, [later])))).toContain("nichts in Kraft gemeldet");
  });
  it("its map only at a known point, folded, with the roads' Stand", () => {
    const at = (r: BlockRead | null): string => placeAmpelHtml("de", "Kassel", r, GREEN, NOON, { lat: 51.3, lon: 9.5 });
    expect(ampel(roads("green"))).not.toContain("ampel__mapfold");
    expect(words(at(roads("green", [], fresh({ family: "autobahn", dataAsOf: hours(-2) }))))).toContain("Stand 10:00");
    expect(words(/<figure[\s\S]*<\/figure>/u.exec(at(roads("green")))?.[0] ?? "")).toContain("Stand 12:00");
    const unread = /<figure[\s\S]*<\/figure>/u.exec(at(null))?.[0] ?? "";
    expect(all(unread, "svg")).toHaveLength(1);
    expect(words(unread)).not.toContain("Stand");
  });
  it("its first reason, the roads' before the weather's, and what the weather's rests on", () => {
    const first = (r: BlockRead, w: BlockRead) => firstReason("de", r, w, NOON);
    expect(first(roads("amber", [why("jam")]), weather("red", [{}]))?.text).toBe("Stau · 2 ×");
    const wx = first(roads("green"), weather("red", [{}]));
    expect(wx?.text).toBe("Warnmeldung · 1 amtliche Warnung");
    expect(wx?.credits).toHaveLength(1);
    expect(first(roads("green"), GREEN)).toBeUndefined();
  });
});
