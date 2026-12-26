/**
 * The charging block (viafrei-web#13), the main app's `chargingBlockHtml` (#1118) on the charging page and the place
 * card: the power class chip, the availability words sentence for sentence (`chargingAvailabilityHtml`), the bay
 * beside the charger (#580, the proposed `ChargingSite.bay`), the register marker (#482) and an ended source's line in
 * place of the live state (#844, the proposed `ChargingSite.sourceEnded`). FIXTURE: every site here is SYNTHETIC.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { chargingBlockHtml } from "../src/features/charging/block.js";
import { powerClassOf } from "../src/features/charging/power.js";
import { CHARGING_DOTS_MAX } from "../src/features/charging/rules.js";
import { REGISTER_FAMILY, type Site, siteOf } from "../src/features/charging/site.js";
import { chargerBayHtml, chargingAvailabilityHtml, endedSourceLine } from "../src/features/charging/status.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";

const NOW = new Date("2026-12-01T18:45:00Z");
type P = { state?: string; at?: string; kw?: number; plugs?: string[] };
const point = (p: P) => ({ id: "x", current: "ac", maxPowerKw: p.kw ?? 22, ...(p.plugs === undefined ? {} : { connectors: p.plugs.map((type) => ({ type })) }), ...(p.state === undefined ? {} : { availability: { state: p.state, observedAt: p.at ?? "2026-12-01T18:30:00Z" } }) });
const site = (points: P[], extra: Record<string, unknown> = {}): Site => {
  const s = siteOf({ id: "beispiel:1", name: "Beispielplatz 1", operator: "Beispiel-Laden GmbH", location: { lat: 51.1, lon: 7.1 }, chargePoints: points.map(point), sourceFamily: "afir_beispiel", ...extra });
  if (s === null) throw new Error("no site");
  return s;
};
const tx = (html: string, sel: string): string => {
  const e = first(html, sel);
  return e === null ? "" : text(e);
};
const live = (lang: Lang, points: P[]): string => tx(`<div>${chargingAvailabilityHtml(lang, site(points).points, NOW)}</div>`, "div");

describe("the charging block's power class", () => {
  it("is AC up to 22 kW, DC above, HPC from 150 kW; a Type 2-only site up to 43.5 kW is AC; no power, no class", () => {
    expect(powerClassOf(11)).toBe("ac");
    expect(powerClassOf(22.2)).toBe("ac");
    expect(powerClassOf(50)).toBe("dc");
    expect(powerClassOf(149)).toBe("dc");
    expect(powerClassOf(150)).toBe("hpc");
    expect(powerClassOf(43, ["type2"])).toBe("ac");
    expect(powerClassOf(43, ["type2", "ccs2"])).toBe("dc");
    expect(powerClassOf(44, ["type2"])).toBe("dc");
    expect(powerClassOf(null)).toBeNull();
    expect(powerClassOf(0)).toBeNull();
  });

  it("prints the class beside the highest power, untranslated", () => {
    const html = chargingBlockHtml("de", site([{ kw: 50, plugs: ["CCS2"] }, { kw: 300, plugs: ["CCS2"] }]), NOW, "");
    expect(tx(html, ".evst__max")).toBe("bis 300 kW");
    expect(first(html, ".evst__class")?.attrs["translate"]).toBe("no");
    expect(tx(html, ".evst__class")).toBe("HPC");
  });

  it("reads the plugs from the API's labels: 43 kW with a CCS2 plug is DC, with Type 2 alone AC", () => {
    expect(tx(chargingBlockHtml("de", site([{ kw: 43, plugs: ["Typ 2", "CCS2"] }]), NOW, ""), ".evst__class")).toBe("DC");
    expect(tx(chargingBlockHtml("en", site([{ kw: 43, plugs: ["Type 2"] }]), NOW, ""), ".evst__class")).toBe("AC");
  });
});

describe("the charging block's availability words", () => {
  it("says free of the current points, with the stale and unknown tails and the time of the newest current status", () => {
    expect(live("de", [{ state: "available" }, { state: "occupied" }, { state: "stale", at: "2026-12-01T16:44:00Z" }, { state: "unknown" }])).toBe("1 von 2 frei, 1 mit Status von 17:44 (möglicherweise veraltet), 1 ohne Status (Stand 19:30)");
  });
  it("says the worst true state when nothing is free: occupied before out of order", () => {
    expect(live("de", [{ state: "occupied" }, { state: "out_of_order" }])).toBe("belegt (Stand 19:30)");
    expect(live("de", [{ state: "out_of_order" }])).toBe("außer Betrieb (Stand 19:30)");
    expect(live("en", [{ state: "reserved" }])).toBe("occupied (as of 19:30)");
  });
  it("says a stale-only status with its time, and no status at all as unknown, never free", () => {
    expect(live("de", [{ state: "stale", at: "2026-12-01T16:44:00Z" }, { state: "stale", at: "2026-12-01T17:08:00Z" }])).toBe("Status von 18:08 — möglicherweise veraltet");
    expect(live("de", [{ state: "unknown" }])).toBe("keine Statusdaten");
    expect(chargingAvailabilityHtml("de", site([{ state: "unknown" }]).points, NOW)).toContain("pcard__live--unknown");
  });
  it("draws a dot per point only where a point is current; a register row states nothing live and carries its marker", () => {
    const dots = chargingBlockHtml("de", site([{ state: "available" }, { state: "unknown" }]), NOW, "");
    expect(all(dots, ".evst__dot").map((d) => d.attrs["class"])).toEqual(["evst__dot evst__dot--free", "evst__dot evst__dot--none"]);
    const reg = chargingBlockHtml("de", site([{}, {}], { sourceFamily: REGISTER_FAMILY }), NOW, "");
    expect(first(reg, ".evst__live")).toBeNull();
    expect(tx(reg, ".evst__extra")).toBe(BLOCKS_COPY.de.place.charging.register);
  });
});

describe("the bay beside the charger and an ended source", () => {
  const bay = (sensors: number, free: number, occupied: number) => ({ sensors, free, occupied, unknown: sensors - free - occupied, asOf: new Date("2026-12-01T18:40:00Z") });
  const say = (lang: Lang, b: ReturnType<typeof bay>) => tx(`<div>${chargerBayHtml(lang, b, NOW)}</div>`, "div");
  it("says one sensor free, occupied or without a reading, several by their counts", () => {
    expect(say("de", bay(1, 1, 0))).toBe("Stellplatz laut Sensor frei (19:40)");
    expect(say("de", bay(1, 0, 1))).toBe("Stellplatz laut Sensor belegt (19:40)");
    expect(say("de", bay(1, 0, 0))).toBe("Stellplatz-Sensor: keine aktuelle Meldung");
    expect(say("de", bay(3, 1, 1))).toBe("Stellplätze laut Sensor: 1 frei, 1 belegt, 1 ohne Meldung (19:40)");
    expect(say("de", bay(2, 0, 0))).toBe("2 Stellplatz-Sensoren: keine aktuelle Meldung");
  });
  it("reads the proposed bay and ended fields, and the ended line takes the live state's place", () => {
    const s = site([{ state: "available" }], { bay: { sensors: 1, free: 1, occupied: 0, unknown: 0, asOf: "2026-12-01T18:40:00Z" }, sourceEnded: { lastPublishedAt: "2026-10-13T08:00:00Z" } });
    const html = chargingBlockHtml("de", s, NOW, "");
    expect(tx(html, ".evst__live")).toBe("zuletzt veröffentlicht am 13.10.2026, Quelle eingestellt");
    expect(first(html, ".evst__dots")).toBeNull();
    expect(tx(html, ".evst__extra")).toBe("Stellplatz laut Sensor frei (19:40)");
    expect(site([{}], { bay: { sensors: 0, free: 0, occupied: 0, unknown: 0, asOf: null } }).bay).toBeNull();
  });
  it.each([...LANGS])("%s says an ended source dated and undated, and every block word", (lang: Lang) => {
    const w = BLOCKS_COPY[lang].place.charging;
    expect(endedSourceLine(lang, null)).toBe(w.endedUndated);
    const dated = endedSourceLine(lang, new Date("2026-10-13T08:00:00Z"));
    expect(dated).not.toContain("{d}");
    expect(dated).toMatch(lang === "en" ? /13 Oct 2026/u : /13\.\s?10\.\s?2026|2026/u);
    for (const k of ["occupied", "outOfOrder", "unknownTail", "staleOnly", "staleTail", "at", "register", "chargerFree", "chargerOccupied", "chargerNone", "chargerMany", "chargerManyNone", "freeN", "occupiedN", "unknownN", "ended", "endedUndated"] as const) {
      expect(w[k].trim(), `${lang} ${k}`).not.toBe("");
    }
    expect(fill(w.chargerMany, { parts: "x", t: "y" })).toContain("x");
  });
});

describe("when the site's data was published (`ChargingSite.sourceVersion`)", () => {
  const block = (lang: Lang, sourceVersion: unknown, extra: Record<string, unknown> = {}): string => chargingBlockHtml(lang, site([{ state: "available" }], { sourceVersion, ...extra }), NOW, "");
  const line = (lang: Lang, v: unknown): string => tx(block(lang, v), ".evst__data");

  it("says it on a line of its own, a time as the Berlin moment and a date alone as that day, apart from the status time", () => {
    expect(line("de", "2026-12-22T13:00:43+00:00")).toBe("Standortdaten veröffentlicht am 22. Dezember 2026 um 14:00");
    expect(line("en", "2026-12-22T13:00:43+00:00")).toBe("Site data published on 22 December 2026 at 14:00");
    expect(line("de", "2026-12-08")).toBe("Standortdaten veröffentlicht am 8. Dezember 2026");
    expect(line("en", "2026-12-08")).toBe("Site data published on 8 December 2026");
    // the live status keeps its own time
    expect(tx(block("de", "2026-12-22T13:00:43+00:00"), ".evst__live")).toBe(tx(block("de", null), ".evst__live"));
  });

  it("a time late in the UTC day is the next Berlin day, in summer time too; nine decimals are read", () => {
    expect(line("de", "2026-12-21T23:01:09.8406739Z")).toContain("22. Dezember 2026 um 00:01");
    expect(line("de", "2026-07-01T22:30:00Z")).toContain("2. Juli 2026 um 00:30");
    expect(line("de", "2026-12-22T01:00:00.004406329Z")).toContain("22. Dezember 2026 um 02:00");
  });

  it.each([null, undefined, "", " ", 20261222, "v7", "2026-13-01", "2026-02-30", "2026-02-30T10:00:00Z", "2026-12-22T13:00:43", "2026-12-22T99:00:00Z", "2026-12-22 13:00", "<b>2026</b>"])("no line and no raw value for %j", (v) => {
    expect(block("de", v)).toBe(block("de", null));
    expect(first(block("de", v), ".evst__data")).toBeNull();
  });

  it("a register row's date stands with the register marker, not on a line of its own", () => {
    const html = block("de", "2026-12-08", { sourceFamily: REGISTER_FAMILY });
    expect(first(html, ".evst__data")).toBeNull();
    expect(tx(html, ".evst__extra")).toBe("laut Ladesäulenregister (8. Dezember 2026)");
    expect(tx(block("de", "v7", { sourceFamily: REGISTER_FAMILY }), ".evst__extra")).toBe("laut Ladesäulenregister");
  });

  it.each([...LANGS])("%s says it in its own words", (lang: Lang) => {
    const said = line(lang, "2026-12-22T13:00:43+00:00");
    expect(said).toMatch(/2026/u);
    expect(said).toMatch(/14[:.]00/u);
    expect(said).not.toMatch(/[{}]|T13/u);
    if (lang !== "en") expect(BLOCKS_COPY[lang].place.charging.siteData).not.toBe(BLOCKS_COPY.en.place.charging.siteData);
  });
});

describe("the charging block's counts beyond the usual", () => {
  it("at most CHARGING_DOTS_MAX dots, then +n; a site with no point has no power line, a site with no power names its points only", () => {
    const many = chargingBlockHtml("en", site(Array.from({ length: CHARGING_DOTS_MAX + 2 }, () => ({ state: "available", kw: 22 }))), NOW, "");
    expect(all(many, ".evst__dot")).toHaveLength(CHARGING_DOTS_MAX);
    expect(tx(many, ".evst__more")).toBe("+2");
    expect(first(chargingBlockHtml("en", site([]), NOW, ""), ".evst__power")).toBeNull();
    const unpowered = chargingBlockHtml("en", site([{ kw: 0 }, { kw: 0 }]), NOW, "");
    expect(first(unpowered, ".evst__max")).toBeNull();
    expect(tx(unpowered, ".evst__pts")).toMatch(/2/u);
  });

  it("several bay sensors: the ones with no reading are counted after free and occupied; no time, no time said", () => {
    const w = BLOCKS_COPY.en.place.charging;
    const at = new Date("2026-12-01T18:30:00Z");
    expect(text(first(chargerBayHtml("en", { sensors: 3, free: 1, occupied: 1, unknown: 1, asOf: at }, NOW), "span") ?? { text: "" })).toBe(
      fill(w.chargerMany, { parts: [fill(w.freeN, { n: 1 }), fill(w.occupiedN, { n: 1 }), fill(w.unknownN, { n: 1 })].join(", "), t: "19:30" }),
    );
    expect(chargerBayHtml("en", { sensors: 2, free: 2, occupied: 0, unknown: 0, asOf: null }, NOW)).toContain(fill(w.chargerMany, { parts: [fill(w.freeN, { n: 2 }), fill(w.occupiedN, { n: 0 })].join(", "), t: "" }));
  });
});
