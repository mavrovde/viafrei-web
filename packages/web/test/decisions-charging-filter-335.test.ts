/** The charging filter bar: what a circle's sites offer to choose, which of them a choice keeps, and what is said of the hidden ones. Every site is SYNTHETIC. */
import { describe, expect, it } from "vitest";
import { chargingApiQueryOf, chargingFilterBarHtml, chargingFilterOf, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingSummaryHtml, chargingViewOf, connectorOf, isChargingFiltered, NO_CHARGING_FILTER, operatorKeyOf, powerBandOf } from "../src/blocks/charging-filter-bar.js";
import { each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const point = (maxPowerKw: unknown, plugs: readonly string[] = [], state?: string, observedAt?: string): Row => ({ maxPowerKw, connectors: [null, ...plugs.map((type) => ({ type }))], ...(state === undefined ? {} : { availability: { state, observedAt } }) });
const site = (operator: string | null, ...chargePoints: readonly unknown[]): Row => ({ operator, chargePoints });
const filter = (q: string) => chargingFilterOf(new URLSearchParams(q));
const view = (q: string, ...sites: readonly Row[]) => chargingViewOf(sites, filter(q), 2_000);

describe("the power, the plug and the operator of a point", () => {
  it("a power's band, at each of its edges", () => {
    const of = (...kw: readonly (number | null)[]) => kw.map(powerBandOf);
    expect(of(null, -1, 0)).toEqual([null, null, null]);
    expect(of(0.5, 22.2, 22.3, 49.9)).toEqual(["ac", "ac", "mid", "mid"]);
    expect(of(50, 149.9, 150, 400)).toEqual(["fast", "fast", "hpc", "hpc"]);
  });
  it("a plug by each of its names, no other", () => {
    expect(["CCS2", "ccs", "Typ 2", "Type 2", "CHAdeMO", "MCS"].map(connectorOf)).toEqual(["ccs2", "ccs2", "type2", "type2", "chademo", "mcs"]);
    expect(["Schuko", "", null, 5].map(connectorOf)).toEqual([null, null, null, null]);
  });
  it("an operator by the word that names it", () => {
    const keys: Readonly<Record<string, string>> = {
      "EnBW mobility+ AG": "enbw", ENBW: "enbw", "Stadtwerke Köln GmbH": "köln", "BP Europa SE": "bp", "GP JOULE Connect GmbH": "gp",
      "AG Nord": "nord", "E.ON Drive": "eon", "Energie GmbH": "-", "": "-", ["x".repeat(50)]: "x".repeat(40),
    };
    for (const [name, key] of Object.entries(keys)) expect([name, operatorKeyOf(name)]).toEqual([name, key]);
    expect(operatorKeyOf(null)).toBe("-");
  });
});

describe("the filter an address names", () => {
  it("nothing chosen is no filter; each choice alone is one", () => {
    expect(filter("")).toEqual(NO_CHARGING_FILTER);
    expect(["", "ev_op=enbw", "ev_kw=ac", "ev_plug=ccs2", "ev_free=1"].map((q) => isChargingFiltered(filter(q)))).toEqual([false, true, true, true, true]);
  });
  it("what it does not know is dropped; the first operator that can be one counts", () => {
    expect(filter("ev_op=a,%20ENBW%20,tesla&ev_kw=hpc,x,ac&ev_plug=mcs&ev_plug=ccs2,y&ev_free=0")).toEqual({ operators: ["enbw"], bands: ["ac", "hpc"], plugs: ["ccs2", "mcs"], freeNow: false });
    expect(["-", "bp", "gp", "abc", "a".repeat(40)].map((k) => filter(`ev_op=${k}`).operators)).toEqual([["-"], ["bp"], ["gp"], ["abc"], ["a".repeat(40)]]);
    expect(["xy", "a".repeat(41), "a_c"].map((k) => filter(`ev_op=${k}`).operators)).toEqual([[], [], []]);
  });
  it("of an address longer than any choice only so much is read", () => {
    const tail = (n: number): string => ` ac${" ".repeat(n - 3)}`;
    expect([200, 201].map((n) => filter(`ev_kw=${tail(n)}`).bands)).toEqual([["ac"], []]);
    const after = (n: number): string => `${"x,".repeat(n)}ac`;
    expect([15, 16].map((n) => filter(`ev_kw=${after(n)}`).bands)).toEqual([["ac"], []]);
    // an empty value is none of the sixteen
    expect(filter(`ev_kw=,,${after(15)}`).bands).toEqual(["ac"]);
  });
  it("as the API is asked: one run of bands is a range, wherever it begins", () => {
    expect(["ac,mid", "ac,mid,fast,hpc", "fast,hpc", "ac,fast", "ac,mid,hpc", ""].map((k) => chargingApiQueryOf(filter(`ev_kw=${k}`)))).toStrictEqual([{ max_kw: 49.9 }, {}, { min_kw: 50 }, {}, {}, {}]);
  });
});

describe("which sites a choice keeps", () => {
  const A = site("Alpha", point(11, ["Typ 2"]), point(200, ["CCS2"], "available"));
  const B = site("Beta", point(11, ["Typ 2"], "occupied"));
  const C = site(null, point(null), null);
  const kept = (q: string): string[] => view(q, A, B, C).shown.map((s) => String(s["operator"]));
  it.each<[string, string, string[]]>([
    ["none: all", "", ["Alpha", "Beta", "null"]],
    ["the operator", "ev_op=beta", ["Beta"]],
    ["none stated", "ev_op=-", ["null"]],
    ["the power", "ev_kw=hpc", ["Alpha"]],
    ["one of two powers", "ev_kw=ac,fast", ["Alpha", "Beta"]],
    ["the plug", "ev_plug=type2", ["Alpha", "Beta"]],
    ["one of two plugs", "ev_plug=type2,mcs", ["Alpha", "Beta"]],
    ["power and plug at one point, not at two", "ev_kw=hpc&ev_plug=type2", []],
    ["at the same point", "ev_kw=hpc&ev_plug=ccs2", ["Alpha"]],
    ["operator and power", "ev_op=beta&ev_kw=hpc", []],
    ["free now", "ev_free=1", ["Alpha"]],
  ])("%s", (_, q, names) => expect(kept(q)).toEqual(names));
  it("a site without points is kept by its operator, and by no power", () => expect(["ev_op=beta", "ev_op=beta&ev_kw=ac"].map((q) => view(q, site("Beta")).shown.length)).toEqual([1, 0]));
  it("free now is apart from the others", () => {
    const v = view("ev_free=1&ev_plug=type2", A, B, C);
    expect([v.sites.length, v.matching.length, v.shown.length]).toEqual([3, 2, 1]);
  });
});

describe("the circle's line", () => {
  it("its sites, and those with a point from 150 kW when there is one", () => {
    expect(words(chargingSummaryHtml("de", view("", site("A", point(11), point(150)), site("B", point(11)))))).toBe("Ladestandorte im Umkreis von 2,0 km: 2 · 1 × HPC");
    expect(words(chargingSummaryHtml("de", view("", site("B", point(11)))))).toBe("Ladestandorte im Umkreis von 2,0 km: 1");
  });
});

describe("the bar", () => {
  const bar = (q: string, ...sites: readonly Row[]): string => chargingFilterBarHtml("de", view(q, ...sites), "laden");
  const options = (html: string): string[] => [...html.matchAll(/<option value="([^"]*)"([^>]*)>([^<]*)</gu)].map((m) => `${m[1]!}${m[2]!}: ${m[3]!}`);
  const boxes = (html: string): string[] => [...html.matchAll(/name="([^"]*)" value="([^"]*)"( checked)?/gu)].map((m) => `${m[1]!}=${m[2]!}${m[3] ?? ""}`);

  it("the operators, most sites first, each in the spelling most of its sites use, none stated last", () => {
    const names = ["Zeta", null, null, null, "EnBW AG", "ENBW", "ENBW", "Beta", "delta b", "delta a", "gamma x", "gamma b", "gamma x", "gamma a", "Alpha"];
    expect(options(bar("ev_op=beta", ...names.map((n) => site(n))))).toEqual([
      ": alle Betreiber",
      'gamma translate="no": gamma x (4)',
      'enbw translate="no": ENBW (3)',
      'delta translate="no": delta a (2)',
      'alpha translate="no": Alpha (1)',
      'beta translate="no" selected: Beta (1)',
      'zeta translate="no": Zeta (1)',
      "-: Betreiber nicht angegeben (3)",
    ]);
  });
  it("no name names a brand: not stated, whatever stands there", () => expect(options(bar("ev_op=-", site("Energie GmbH")))).toEqual([": alle Betreiber", "- selected: Betreiber nicht angegeben (1)"]));
  it("one operator is no choice, unless it was made", () => {
    expect(bar("", site("Alpha"))).toBe("");
    expect(options(bar("ev_op=alpha", site("Alpha")))).toHaveLength(2);
    expect(options(bar("", site("Alpha"), site("Beta")))).toHaveLength(3);
  });
  it("the powers and plugs the circle holds, the chosen ones checked", () => {
    const html = bar("ev_kw=mid,hpc&ev_plug=type2", site("A", point(11, ["Typ 2", "CCS2"]), point(300)), site("A", point(30), point(60)));
    expect(boxes(html)).toEqual(["ev_kw=ac", "ev_kw=mid checked", "ev_kw=fast", "ev_kw=hpc checked", "ev_plug=ccs2", "ev_plug=type2 checked"]);
    expect(each(html, "label").slice(0, 4)).toEqual(["AC bis 22 kW", "DC 22–50 kW", "DC 50–150 kW", "HPC ab 150 kW"]);
    expect(each(html, "legend")).toEqual(["Leistung", "Stecker"]);
  });
  it("no plug known: no question of it", () => expect(each(bar("", site("A", point(11))), "legend")).toEqual(["Leistung"]));
  it("free now only where a status is known", () => {
    expect(boxes(bar("ev_free=1", site("A", point(null, [], "occupied"))))).toEqual(["ev_free=1 checked"]);
    expect(boxes(bar("", site("A", point(null, [], "stale"))))).toEqual(["ev_free=1"]);
    expect(boxes(bar("ev_free=1", site("A", point(11))))).toEqual(["ev_kw=ac"]);
  });
  it("a way back only under a choice", () => {
    expect(links(bar("ev_kw=ac", site("A", point(11))))).toEqual(["Filter zurücksetzen -> ?#laden"]);
    expect(links(bar("", site("A", point(11))))).toEqual([]);
  });
});

describe("what the filter did", () => {
  const said = (q: string, ...sites: readonly Row[]): string => words(chargingFilterSummaryHtml("de", view(q, ...sites), NOON).replaceAll("<br>", " | "));
  const HPC = site("Alpha", point(200, ["CCS2"], "available", hours(-1)));
  const AC = site("Beta", point(11, ["Typ 2"], "occupied", hours(-1)));
  const BARE = site(null, point(null));

  it("nothing without a filter", () => expect(chargingFilterSummaryHtml("de", view("", HPC), NOON)).toBe(""));
  it.each<[string, string, readonly Row[], string]>([
    ["all kept", "ev_plug=ccs2", [HPC], "1 von 1 Ladestandorten im Umkreis von 2,0 km passt"],
    ["some hidden", "ev_plug=type2", [HPC, AC, AC, BARE], "2 von 4 Ladestandorten im Umkreis von 2,0 km passen | Ausgeblendet: 2."],
    ["without a stated power", "ev_kw=ac", [AC, HPC, BARE, site("Alpha", point(null), point(200))], "1 von 4 Ladestandorten im Umkreis von 2,0 km passt | Ausgeblendet: 3, darunter 1 ohne Leistungsangabe."],
    ["none without one", "ev_kw=ac", [AC, HPC], "1 von 2 Ladestandorten im Umkreis von 2,0 km passt | Ausgeblendet: 1."],
    ["without a stated operator", "ev_op=beta", [AC, HPC, BARE], "1 von 3 Ladestandorten im Umkreis von 2,0 km passt | Ausgeblendet: 2, darunter 1 ohne Betreiberangabe."],
    ["each operator stated", "ev_op=beta", [AC, HPC], "1 von 2 Ladestandorten im Umkreis von 2,0 km passt | Ausgeblendet: 1."],
    ["those without one are asked for", "ev_op=-", [AC, BARE], "1 von 2 Ladestandorten im Umkreis von 2,0 km passt | Ausgeblendet: 1."],
    ["both", "ev_op=beta&ev_kw=ac", [AC, BARE], "1 von 2 Ladestandorten im Umkreis von 2,0 km passt | Ausgeblendet: 1, darunter 1 ohne Leistungsangabe, 1 ohne Betreiberangabe."],
  ])("%s", (_, q, sites, text) => expect(said(q, ...sites)).toBe(text));

  const stale = (at?: string): Row => site("Gamma", point(11, [], "stale", at));
  it.each<[string, readonly Row[], string]>([
    ["all free", [HPC], "Jetzt frei: 1 von 1 geprüftem Ladestandort."],
    ["taken", [HPC, AC], "Jetzt frei: 1 von 2 geprüften Ladestandorten. Ausgeblendet: 1 (1 belegt oder außer Betrieb)."],
    ["one point of a site is enough", [site("A", point(11, [], "occupied"), point(11, [], "available"))], "Jetzt frei: 1 von 1 geprüftem Ladestandort."],
    ["a live report counts before an old one", [site("A", point(11, [], "stale", hours(-5)), point(11, [], "occupied"))], "Jetzt frei: 0 von 1 geprüftem Ladestandort. Ausgeblendet: 1 (1 belegt oder außer Betrieb)."],
    ["old reports, by the newest", [stale(hours(-5)), stale(hours(-3)), stale(), stale("nie"), AC], "Jetzt frei: 0 von 5 geprüften Ladestandorten. Ausgeblendet: 5 (1 belegt oder außer Betrieb, 4 mit veraltetem Status (zuletzt 09:00))."],
    ["one free, one old", [HPC, stale(hours(-5))], "Jetzt frei: 1 von 2 geprüften Ladestandorten. Ausgeblendet: 1 (1 mit veraltetem Status (zuletzt 07:00))."],
    ["old ones of no known time", [stale("nie")], "Jetzt frei: 0 von 1 geprüftem Ladestandort. Ausgeblendet: 1 (1 mit veraltetem Status (zuletzt –))."],
    ["no status", [HPC, BARE, BARE], "Jetzt frei: 1 von 3 geprüften Ladestandorten. Ausgeblendet: 2 (2 ohne Statusdaten)."],
    ["none of any", [BARE], "Hier veröffentlicht kein Betreiber einen Live-Status – ob ein Ladepunkt frei ist, können wir nicht sagen."],
  ])("free now: %s", (_, sites, text) => expect(said("ev_free=1", ...sites)).toBe(text));
  it("both questions, one line each; free now of those the others kept", () => expect(said("ev_free=1&ev_plug=type2", HPC, AC)).toBe("1 von 2 Ladestandorten im Umkreis von 2,0 km passt | Ausgeblendet: 1. | Jetzt frei: 0 von 1 geprüftem Ladestandort. Ausgeblendet: 1 (1 belegt oder außer Betrieb)."));
});

describe("no site fits", () => {
  const none = (q: string, ...sites: readonly Row[]): string => chargingNoMatchHtml("de", view(q, ...sites), "laden");
  it("every choice is named, in the circle's own spelling, with the way back", () => {
    const html = none("ev_op=alpha&ev_kw=mid&ev_plug=chademo&ev_free=1", site("ALPHA"));
    expect(words(html)).toBe("Im Umkreis von 2,0 km passt kein Ladestandort zur Auswahl: ALPHA, DC 22–50 kW, CHAdeMO, jetzt frei. Filter zurücksetzen");
    expect(each(html, "span", 'translate="no"')).toContain("ALPHA");
    expect(links(html)).toEqual(["Filter zurücksetzen -> ?#laden"]);
  });
  it("only those made; an operator the circle does not know, or none stated", () => {
    for (const q of ["ev_op=-", "ev_op=beta"]) expect(words(none(q, site("Energie GmbH"), site("Alpha")))).toBe("Im Umkreis von 2,0 km passt kein Ladestandort zur Auswahl: Betreiber nicht angegeben. Filter zurücksetzen");
  });
});
