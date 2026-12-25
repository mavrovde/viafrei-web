/**
 * The stops card's service alerts (0.11.7's `stationsPiece`: the "⚠" first-alert note, "Alle Meldungen (N)" with each
 * alert's lines, the stops it names and its end, "Weitere Meldungen: n", each shown alert credited). Written from the
 * v0.11.7 fixture's three alerts (`ALERT_ROWS`) in the API's `StopBoard.alerts` shape.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { alertsOf, cutHeadline, stopAlertsHtml } from "../src/blocks/place-alerts.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { NOW } from "../e2e/fixture-world.js";
import { snapshotOf } from "./api-mock.js";

type Env = { data: unknown; meta: BlockRead["meta"] };
const sources = snapshotOf<Env>("listSources");
if (sources === undefined) throw new Error("no recorded listSources");
const ALERT_CREDITS = sources.meta.attribution.filter((a) => a.family === "service_alerts_gtfsrt" || a.family === "service_alerts_siri_sx");
const stops = snapshotOf<Env>("listStopBoards");
if (stops === undefined) throw new Error("no recorded listStopBoards");

const LONG = " Fahrgäste nutzen bitte die Ersatzhaltestellen, die vor Ort ausgeschildert sind; Fahrräder können in den Ersatzbussen nicht mitgenommen werden.";
const inDays = (d: number): string => new Date(NOW.getTime() + d * 86_400_000).toISOString();
const A1 = { header: `S11: Bauarbeiten zwischen Köln Hbf und Köln-Dellbrück, Ersatzverkehr mit Bussen.${LONG}`, lines: ["S11"], until: inDays(5), sourceFamilies: ["service_alerts_gtfsrt", "service_alerts_siri_sx"], namesStop: false };
const A2 = { header: `Köln Hbf: Aufzug zu Gleis 4/5 außer Betrieb.${LONG}`, lines: [], until: inDays(2), sourceFamilies: ["service_alerts_gtfsrt"], namesStop: true };
const A3 = { header: `RE9: Zugausfälle zwischen Köln Messe/Deutz und Siegen Hbf.${LONG}`, lines: ["RE9"], until: null, sourceFamilies: ["service_alerts_gtfsrt"], namesStop: false };
const board = (name: string, alerts: readonly unknown[]): Record<string, unknown> => ({ name, departures: [], lines: [], alerts });
const read = (boards: readonly unknown[], extra: Record<string, unknown> = {}): BlockRead => ({
  data: { ...(stops.data as object), stops: boards, ...extra },
  meta: { ...stops.meta, attribution: [...stops.meta.attribution, ...ALERT_CREDITS], notesByFamily: {} },
  heldMs: 0,
  stale: false,
});
const THREE = [board("Köln Hbf", [A1, A2]), board("Köln Hansaring", [A1]), board("Köln Messe/Deutz", [A3])];

describe("the stops card's alerts (0.11.7's stationsPiece)", () => {
  it("are one per message across the stops, the stops it names joined, one chosen by its lines naming none", () => {
    const got = alertsOf(read(THREE).data);
    expect(got.map((a) => [a.header.slice(0, 3), a.stops, a.lines])).toEqual([
      ["S11", [], ["S11"]],
      ["Köl", ["Köln Hbf"], []],
      ["RE9", [], ["RE9"]],
    ]);
    expect(got[0]?.families).toEqual(["service_alerts_gtfsrt", "service_alerts_siri_sx"]);
  });

  it("lead with the first alert in one line and fold all three under Alle Meldungen (3) with lines, stops and end", () => {
    const { html, families } = stopAlertsHtml("de", read(THREE), NOW);
    const note = text(first(html, "p.pcard__note")!);
    expect(note).toBe(`⚠ ${cutHeadline(A1.header, 90)}`);
    expect(note.length).toBeLessThan(100);
    expect(text(first(html, "summary.pcard__moresum")!)).toBe("Alle Meldungen (3)");
    const items = all(html, "details.pcard__more li").map(text);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatch(/ · Linie S11 · bis /u);
    expect(items[1]).toMatch(/ · an Köln Hbf · bis /u);
    expect(items[2]).toMatch(/ · Linie RE9$/u);
    expect(html).not.toContain("Weitere Meldungen");
    expect(families).toEqual(["service_alerts_gtfsrt", "service_alerts_siri_sx"]);
  });

  it("list every alert the answer carries, and name only the part of alertsTotal past them", () => {
    const four = { header: "S6: Halt entfällt", lines: ["S6"], until: null, sourceFamilies: ["service_alerts_gtfsrt"], namesStop: false };
    const { html } = stopAlertsHtml("de", read([...THREE, board("Köln Hansaring", [four])], { alertsTotal: 7 }), NOW);
    expect(text(first(html, "summary.pcard__moresum")!)).toBe("Alle Meldungen (7)");
    expect(all(html, "details.pcard__more li")).toHaveLength(4);
    expect(all(html, "details.pcard__more p.pcard__note").map(text)).toEqual(["Weitere Meldungen: 3"]);
    // an answer whose alertsTotal is the alerts it gave names no more
    const exact = stopAlertsHtml("de", read([...THREE, board("Köln Hansaring", [four])], { alertsTotal: 4 }), NOW).html;
    expect(all(exact, "details.pcard__more li")).toHaveLength(4);
    expect(exact).not.toContain("Weitere Meldungen");
  });

  it("credit every listed alert's families, a fourth's own one too, and none of an alert past the listed twelve", () => {
    const only = (header: string, family: string): Record<string, unknown> => ({ header, lines: [], until: null, sourceFamilies: [family], namesStop: false });
    const four = [only("A eins", "service_alerts_gtfsrt"), only("B zwei", "service_alerts_gtfsrt"), only("C drei", "service_alerts_gtfsrt"), only("D vier", "service_alerts_siri_sx")];
    expect(stopAlertsHtml("de", read([board("Köln Hbf", four)], { alertsTotal: 4 }), NOW).families).toEqual(["service_alerts_gtfsrt", "service_alerts_siri_sx"]);
    const twelve = Array.from({ length: 12 }, (_, i) => only(`Meldung ${String(i + 1)}`, "service_alerts_gtfsrt"));
    const past = stopAlertsHtml("de", read([board("Köln Hbf", [...twelve, only("Meldung 13", "service_alerts_siri_sx")])], { alertsTotal: 13 }), NOW);
    expect(all(past.html, "details.pcard__more li")).toHaveLength(12);
    expect(past.families).toEqual(["service_alerts_gtfsrt"]);
    expect(all(past.html, "details.pcard__more p.pcard__note").map(text)).toEqual(["Weitere Meldungen: 1"]);
  });

  it("say a short German alert in its note alone, with no fold; elsewhere the facts in the page's words", () => {
    const short = { header: "Aufzug Gleis 1 defekt", lines: [], until: null, sourceFamilies: ["service_alerts_gtfsrt"], namesStop: false };
    const de = stopAlertsHtml("de", read([board("Köln Hbf", [short])]), NOW).html;
    expect(all(de, "details")).toEqual([]);
    expect(text(first(de, "p.pcard__note")!)).toBe("⚠ Aufzug Gleis 1 defekt");
    const en = stopAlertsHtml("en", read(THREE), NOW).html;
    expect(text(first(en, "p.pcard__note")!)).toMatch(/^⚠ Disruption · line S11 · until /u);
    expect(en).not.toContain("S11: Bauarbeiten");
    expect(text(first(en, "summary.pcard__moresum")!)).toBe("All notices (3)");
  });

  it("name a stop only for an alert that says it names it (namesStop true)", () => {
    const named = { ...A3, namesStop: true };
    expect(alertsOf(read([board("Köln Messe/Deutz", [named])]).data)[0]?.stops).toEqual(["Köln Messe/Deutz"]);
    expect(alertsOf(read([board("Köln Messe/Deutz", [{ header: A3.header, lines: A3.lines, until: null, sourceFamilies: [] }])]).data)[0]?.stops).toEqual([]);
  });

  it("write nothing for an answer without alerts", () => {
    expect(stopAlertsHtml("de", read([board("Köln Hbf", [])]), NOW)).toEqual({ html: "", families: [] });
  });

  it("stand on the stops card in every language, each shown alert's publisher credited in its foot", () => {
    for (const lang of LIVE_LANGS) {
      const recorded = ((stops.data as { stops: readonly Record<string, unknown>[] }).stops).map((st, i) => ({ ...st, alerts: [[A1, A2], [A1], [A3]][i] ?? [] }));
      const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: read(recorded), speed: null };
      const page = renderPlaceCards(lang, reads, { label: "Köln", slug: "koeln", now: NOW });
      const from = page.indexOf('id="pcard-stations"');
      const card = page.slice(from, page.indexOf("</article>", from));
      expect(card, lang).toContain(fill(BLOCKS_COPY[lang].place.stations.alertsAll, { n: 3 }));
      const foot = card.slice(card.indexOf('class="pcard__foot"'));
      for (const a of ALERT_CREDITS) expect(foot, `${lang} ${a.family}`).toContain(String((a as { publisher?: string }).publisher ?? a.family));
    }
  });
});
