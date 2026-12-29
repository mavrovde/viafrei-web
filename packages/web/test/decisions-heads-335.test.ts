/**
 * The search heads: which form of a title and a description is taken as the names grow, and what each form says. The forms
 * of a group are written here once more, in the order the specification drops their parts; names are SYNTHETIC, of a length.
 */
import { describe, expect, it } from "vitest";
import { carriesStationNoun, chargingHead, exitHead, firstTitle, fuelHead, fullDescription, HEAD_DESCRIPTION_FULL, HEAD_DESCRIPTION_MAX, HEAD_DESCRIPTION_MIN, HEAD_TITLE_MAX, junctionWords, motorwayHead, placeDescription, roadHead, stateHead, stationHead, stopHead, type EnergySubject, type HeadPair } from "../src/blocks/heads.js";

const BRAND = " – ViaFrei";
/** A name of `n` letters beginning with `c`; none for 0. */
const named = (c: string, n: number): string | null => (n === 0 ? null : c + "a".repeat(n - 1));
const some = (...parts: readonly (string | null | false)[]): string[] => parts.filter((x): x is string => typeof x === "string");
type Forms = { readonly head: HeadPair; readonly titles: readonly string[]; readonly descriptions: readonly string[] };
/** For names of these lengths, the title and the description are these of the forms (null: not asked). */
type Taken = readonly [lengths: readonly number[], title: number | null, description: number | null];
const takes = (forms: (n: readonly number[]) => Forms, cases: readonly Taken[]): void => {
  it.each(cases)("names of %j letters: title %s, description %s", (n, title, description) => {
    const { head, titles, descriptions } = forms(n);
    if (title !== null) expect(head.title).toBe(titles[title]);
    if (description !== null) expect(head.description).toBe(descriptions[description]);
  });
};
const branded = (titles: readonly string[]): string[] => [`${titles[0]!}${BRAND}`, ...titles];

describe("the first form that fits", () => {
  const t = (n: number, c = "t"): string => c.repeat(n);
  const d = (n: number, c = "d", end = "."): string => c.repeat(n - end.length) + end;
  it("a title: with the brand while it holds the limit, then without, then the shortest there is", () => {
    const room = HEAD_TITLE_MAX - BRAND.length;
    expect([firstTitle([t(room)]), firstTitle([t(room + 1)])]).toEqual([t(room) + BRAND, t(room + 1)]);
    expect(firstTitle([t(61), t(HEAD_TITLE_MAX, "b"), t(5, "c")])).toBe(t(HEAD_TITLE_MAX, "b"));
    expect(firstTitle([t(70), t(62, "b"), t(62, "c"), t(65)])).toBe(t(62, "b"));
    expect(firstTitle([])).toBe("");
  });
  it("a description: whole sentences within the bounds", () => {
    const [MIN, MAX] = [HEAD_DESCRIPTION_MIN, HEAD_DESCRIPTION_MAX];
    for (const n of [MIN, MAX]) expect(fullDescription([d(n)])).toBe(d(n));
    const fallback = d(80, "f");
    for (const bad of [d(MIN - 1), d(MAX + 1), d(90, "d", ""), d(90, "d", "…"), d(90, "d", "...")]) expect(fullDescription([bad, fallback])).toBe(fallback);
    for (const end of ["!", "?"]) expect(fullDescription([d(90, "d", end), fallback])).toBe(d(90, "d", end));
  });
  it("the first that fills the result, else the longest, else the first that is not too long, else the shortest", () => {
    const FULL = HEAD_DESCRIPTION_FULL;
    expect(fullDescription([d(FULL - 1), d(FULL, "b"), d(FULL + 9)])).toBe(d(FULL, "b"));
    expect(fullDescription([d(80), d(100, "b"), d(100, "c"), d(90)])).toBe(d(100, "b"));
    expect(fullDescription([d(HEAD_DESCRIPTION_MAX + 1), d(20, "b"), d(10)])).toBe(d(20, "b"));
    expect(fullDescription([d(HEAD_DESCRIPTION_MAX + 1), d(HEAD_DESCRIPTION_MAX, "b", ""), d(10)])).toBe(d(HEAD_DESCRIPTION_MAX, "b", ""));
    expect(fullDescription([d(180), d(160, "b"), d(160, "c"), d(170)])).toBe(d(160, "b"));
  });
});

describe("a junction's words", () => {
  const w = (name: string, kind?: string | null, asExit = false): string | null => junctionWords("de", { name, ...(kind === undefined ? {} : { kind }) }, asExit);
  it("by its kind, else by the type before its name, else an exit", () => {
    expect([w("Ost", "interchange"), w("Ost", "triangle"), w("Ost", "exit"), w("Ost", "junction", true), w("AK Ost", "triangle")]).toEqual(["Kreuz Ost", "Dreieck Ost", "Ost", "Ausfahrt Ost", "Dreieck Ost"]);
    expect([w("AK Ost"), w("AD Ost", null), w("AK Ost", "new"), w("AS Ost"), w(" Ost ", undefined, true)]).toEqual(["Kreuz Ost", "Dreieck Ost", "Kreuz Ost", "Ost", "Ausfahrt Ost"]);
  });
  it("a name that says its type gets none; none has no words", () => {
    expect([w("Kamener Kreuz", "interchange"), w("Bad Kreuznach", undefined, true), w("  ")]).toEqual(["Kamener Kreuz", "Ausfahrt Bad Kreuznach", null]);
  });
});

describe("an exit", () => {
  const j = (id: string, name: string, order?: number | null) => ({ id, name, kind: "exit", ...(order === undefined ? {} : { order }) });
  takes(([a, l, n]) => {
    const [x, land, beside] = [named("X", a!)!, named("L", l!), named("N", n!)];
    const s = `A4 Ausfahrt ${x}`;
    const f = (withLand: boolean, more: boolean, withNeighbour: boolean): string =>
      `${s}${withLand && land !== null ? ` (${land})` : ""}${withNeighbour && beside !== null ? `, neben ${beside}` : ""}: Sperrungen, Stau und Baustellen je Richtung${more ? ", dazu Tanken, Laden und Parken in der Nähe, soweit vorhanden" : ""}.`;
    return {
      head: exitHead("de", "A4", j("x", x, 1), beside === null ? null : [j("x", x, 1), j("n", beside, 2)], land),
      titles: branded([`${s}: Sperrung, Stau, Baustelle aktuell`, `${s}: Sperrung, Baustelle aktuell`, `${s}: Sperrung aktuell`, s, `A4 ${x}`]),
      descriptions: [f(true, true, true), f(false, true, true), f(true, false, true), f(false, false, true), f(false, false, false), f(true, true, false), f(false, true, false)],
    };
  }, [[[4, 6, 8], 1, 0], [[4, 22, 8], 1, 1], [[4, 6, 40], 1, 2], [[4, 60, 40], 1, 3], [[12, 0, 90], 1, 4], [[4, 6, 90], 1, 5], [[4, 60, 90], 1, 6], [[16, 0, 0], 2, null], [[20, 0, 0], 3, null], [[32, 0, 0], 4, null], [[52, 0, 0], 5, null]]);

  const says = (junctions: readonly ReturnType<typeof j>[] | null, exit: { readonly id?: string; readonly name: string } = { id: "x", name: "Xanten" }): string =>
    /(?:, (?:neben|zwischen) .*?)?(?=: Sperrungen)/u.exec(exitHead("de", "A4", exit, junctions, null).description)?.[0] ?? "";
  it("its neighbours in the road's order, one without an order first", () => {
    expect(says([j("c", "Celle", 3), j("x", "Xanten", 2), j("a", "Aachen", 1), j("z", "Zeven", 9)])).toBe(", zwischen Aachen und Celle");
    expect(says([j("x", "Xanten", 1), j("n", "Nord")])).toBe(", neben Nord");
    expect(says([j("a", "Aachen", 5), j("x", "Xanten"), j("n", "Nord", -1)])).toBe(", zwischen Nord und Aachen");
    expect(says([j("x", "Xanten"), j("n", "Nord", -1), j("m", "Mitte", -2)])).toBe(", neben Nord");
    expect(says([j("a", "Aachen", 1), j("x", "Xanten", 2)])).toBe(", neben Aachen");
    // a neighbour's exit is its bare name, another keeps its type
    expect(says([{ ...j("a", "Aachen", 1), kind: "interchange" }, j("x", "Xanten", 2)])).toBe(", neben Kreuz Aachen");
  });
  it("none where one has no name, or the exit is not in the list", () => {
    expect([says([j("a", "", 1), j("x", "Xanten", 2), j("c", "Celle", 3)]), says([j("a", "Aachen", 1), j("x", "Xanten", 2), j("c", " ", 3)]), says([j("a", "Aachen", 1)]), says([j("x", "Xanten", 1)]), says([]), says(null)]).toEqual(["", "", "", "", "", ""]);
    expect(says([{ name: "Xanten", kind: "exit", order: 1 } as never, j("c", "Celle", 3)], { name: "Xanten" })).toBe("");
  });
  it("blanks around a name or a Land are none", () => {
    const long = named("X", 52)!;
    expect(exitHead("de", "A4", { name: ` ${long} ` }, null, null).title).toBe(`A4 ${long}`);
    expect(exitHead("de", "A4", { name: "Ost" }, null, " Hessen ").description).toMatch(/^A4 Ausfahrt Ost \(Hessen\): /u);
    expect(exitHead("de", "A4", { name: "" }, null, null).description).toMatch(/^A4 : /u);
  });
});

describe("a motorway", () => {
  it("its ends stand in the title where the brand stays, else in the description; a road without known ends has none", () => {
    expect(motorwayHead("es", "A15")).toEqual({ title: "A15 (Boblitz – Forst) atascos ahora: cortes, obras – ViaFrei", description: "Autopista A15: atascos, cortes y obras en cada sentido, además de áreas de descanso, recarga y aparcamiento, si constan." });
    expect(motorwayHead("es", "A15").title).toHaveLength(HEAD_TITLE_MAX);
    expect(motorwayHead("de", "A7")).toEqual({ title: "A7 Stau aktuell: Sperrung, Baustellen – ViaFrei", description: "A7 (Ellund – Füssen): Stau, Vollsperrungen und Baustellen je Richtung, dazu Rastplätze, Laden und Parken an der Strecke, soweit erfasst." });
    expect(motorwayHead("de", "A999")).toEqual({ title: "A999 Stau aktuell: Sperrung, Baustellen – ViaFrei", description: "A999: Stau, Vollsperrungen und Baustellen je Richtung, dazu Rastplätze, Laden und Parken an der Strecke, soweit erfasst." });
  });
});

describe("a place and a road", () => {
  it("a place", () => expect(placeDescription("de", "Köln")).toBe("Gemeldete Straßensperrungen, Baustellen und Stau in und um Köln, dazu Tanken, Laden, Parken und Bahnhöfe in der Nähe. Mit Uhrzeit und Quelle."));
  takes(([a, l, i]) => {
    const [road, land] = [named("L", a!)!, named("M", l!)];
    const f = (where: string): string => `${road}${where}: ob und wo die Landesstraße gesperrt ist, mit Beginn und, falls gemeldet, Ende, dazu Baustellen und die betroffenen Orte.`;
    const t = (where: string): string => `${road}${where}: Sperrung, Baustelle aktuell`;
    return { head: roadHead("de", road, land, i === 0 ? null : " DE-BW "), titles: branded([t(` ${land ?? ""}`), t(" (DE-BW)"), t("")]), descriptions: [f(` (${land ?? ""})`), f("")] };
  }, [[[3, 8, 0], 0, 0], [[15, 8, 0], 1, null], [[3, 40, 5], 2, 1], [[3, 40, 0], 3, 1], [[3, 0, 0], null, 1]]);
  it("its class by its letter; a federal road names no Land", () => {
    const at = (road: string): string => roadHead("de", road, " Bayern ", "DE-BY").description.split(" gesperrt")[0]!;
    expect(["L 1", " L 1", "S 1", "B 1", " B 1"].map(at)).toEqual(["L 1 (Bayern): ob und wo die Landesstraße", " L 1 (Bayern): ob und wo die Landesstraße", "S 1 (Bayern): ob und wo die Staatsstraße", "B 1: ob und wo die Bundesstraße", " B 1: ob und wo die Bundesstraße"]);
    expect([roadHead("de", "B 1", "Bayern", "DE-BY").title, roadHead("de", " B 1", "Bayern", "DE-BY").title, roadHead("de", "L 1", " Bayern ", null).title, roadHead("de", "L 1", " ", null).title]).toEqual([`B 1: Sperrung, Baustelle aktuell${BRAND}`, ` B 1: Sperrung, Baustelle aktuell${BRAND}`, `L 1 Bayern: Sperrung, Baustelle aktuell${BRAND}`, `L 1: Sperrung, Baustelle aktuell${BRAND}`]);
  });
});

describe("a station and a stop", () => {
  takes(([a, st, c]) => {
    const [name, street, city] = [named("X", a!)!, named("S", st!), named("C", c!)];
    const label = `${name} L`;
    const full = some(street, some("12345", city).join(" ")).join(", ");
    const f = (address: string, lifts: boolean): string => `Bahnhof ${city === null ? label : name}${address === "" ? "" : `, ${address}`}: Abfahrten und Ankünfte mit Gleis, Störungen, Ausstattung${lifts ? ", Umgebung und, falls vorhanden, Aufzüge" : " und Umgebung"}.`;
    const t = (what: string): string => `Bahnhof ${label}: ${what}`;
    return {
      head: stationHead("de", name, label, { street, zip: "12345", city }),
      titles: [`${t("Abfahrten, Gleise, Adresse")}${BRAND}`, `${t("Abfahrten, Gleise")}${BRAND}`, t("Abfahrten, Gleise, Adresse"), t("Abfahrten, Gleise"), t("Abfahrten"), `Bahnhof ${label}`, label],
      descriptions: [f(full, true), f(full, false), f(city ?? "", false), f("", false)],
    };
  }, [[[4, 10, 0], 0, 0], [[4, 0, 0], 1, 0], [[16, 10, 0], 2, null], [[24, 0, 0], 3, null], [[32, 0, 0], 4, null], [[40, 0, 0], 5, null], [[52, 0, 0], 6, null], [[4, 10, 30], null, 1], [[4, 40, 30], null, 2], [[4, 0, 90], null, 3]]);
  it("a name that says it is a station gets no second word; blanks in an address are none", () => {
    const h = stationHead("de", "Köln Hbf", "Köln Hbf", { street: " ", zip: null, city: " " });
    expect(h).toEqual({ title: `Köln Hbf: Abfahrten, Gleise${BRAND}`, description: "Köln Hbf: Abfahrten und Ankünfte mit Gleis, Störungen, Ausstattung, Umgebung und, falls vorhanden, Aufzüge." });
    expect(stationHead("de", "Ost Hbf", "x", { street: "S".repeat(100), zip: null, city: " Köln " }).description).toMatch(/^Ost Hbf, Köln: /u);
  });
  takes(([a, b]) => {
    const [stop, station] = [named("X", a!)!, named("Y", b!)!];
    const near = `${stop} (${station})`;
    const t = (s: string): string[] => ["Abfahrten, Linien, Störungen", "Abfahrten, Linien", "Abfahrten"].map((what) => `${s}: ${what}`);
    const f = (s: string, short: boolean): string => `Haltestelle ${s}: die nächsten Abfahrten mit Linie und Ziel${short ? "" : ", Störungsmeldungen"} und der Fußweg zur Station.`;
    // blanks around a name are none, whichever of the two has them
    return { head: stopHead("de", ` ${stop} `, ` ${station} `, "T", (n, town) => `${n}, ${town ?? "-"}`), titles: branded([...t(near), ...t(stop), stop]), descriptions: [f(`${stop} nahe ${station}, T`, false), f(`${stop} nahe ${station}, T`, true), f(stop, false), f(stop, true)] };
  }, [[[4, 6], 0, 0], [[12, 6], 1, null], [[24, 6], 2, null], [[4, 40], 3, null], [[4, 100], 4, 2], [[32, 40], 5, null], [[44, 6], 6, null], [[52, 6], 7, null], [[8, 40], null, 1], [[56, 40], null, 3]]);
  it("a stop named as its station is said once", () => {
    const h = (stop: string): HeadPair => stopHead("de", stop, "Ost", "T", () => "nie");
    for (const stop of ["Ost", " Ost"]) expect(h(stop)).toEqual({ title: `Ost: Abfahrten, Linien, Störungen${BRAND}`, description: "Haltestelle Ost: die nächsten Abfahrten mit Linie und Ziel, Störungsmeldungen und der Fußweg zur Station." });
    expect(stopHead("de", "Ost", "Ost ", "T", () => "nie")).toEqual(h("Ost"));
    // too long for every form: its own short one, never another's
    const long = "O".repeat(120);
    expect(stopHead("de", long, long, null, () => "nie")).toEqual({ title: long, description: `Haltestelle ${long}: die nächsten Abfahrten mit Linie und Ziel und der Fußweg zur Station.` });
  });
});

describe("a Land", () => {
  const f = (land: string, towns: string): string => `Verkehrslage ${land}${towns}: Stau, Sperrungen und Baustellen auf den Autobahnen, Unwetterwarnungen, Störungen bei Bus und Bahn.`;
  takes(([a]) => {
    const land = named("X", a!)!;
    return { head: stateHead("de", "05", land), titles: branded([`Verkehr ${land} aktuell: Stau, Sperrungen, Autobahnen`, `Verkehr ${land} aktuell: Stau, Sperrungen`]), descriptions: [" mit Düsseldorf, Köln und Dortmund", " mit Düsseldorf und Köln", " mit Düsseldorf", ""].map((t) => f(land, t)) };
  }, [[[4], 0, 0], [[10], 1, 1], [[20], 2, 2], [[28], 2, 3]]);
  it("one without towns names none, nor one we do not know", () => {
    for (const [code, land] of [["02", "Hamburg"], ["99", "Anderswo"]] as const) expect(stateHead("de", code, land).description).toBe(f(land, ""));
    expect(stateHead("de", "04", "Bremen").description).toBe(f("Bremen", " mit Bremerhaven"));
  });
});

const nobody: EnergySubject = { who: null, own: null, street: null, postcode: null, town: null };

describe("a fuel station", () => {
  takes(([a, st, c]) => {
    const [who, street, town] = [named("X", a!)!, named("S", st!), named("C", c!)];
    const f = (offer: string, clock: boolean, postcode: boolean, address: "all" | "street" | "none"): string =>
      `${some(`${who} Tankstelle`, address !== "none" && street, address === "all" && (some(postcode && "12345", town).join(" ") || null)).join(", ")}: ${offer}${clock ? " Rund um die Uhr geöffnet." : ""}`;
    const [long, short] = ["Adresse, zuletzt bekannte Spritpreise mit Zeit unserer letzten Prüfung und die Umgebung.", "Zuletzt bekannte Spritpreise mit Zeit unserer letzten Prüfung."];
    const bare = [some(`${who} Tankstelle`, town).join(", "), `${who} Tankstelle`, some("Tankstelle", town).join(", "), "Tankstelle"];
    return {
      head: fuelHead("de", { who, own: null, street, postcode: "12345", town }, true),
      titles: branded(street === null ? bare : [...some(town !== null && `${who} Tankstelle ${town}, ${street}`), `${who} Tankstelle, ${street}`, `Tankstelle, ${street}`, ...bare]),
      descriptions: [f(long, true, true, "all"), f(short, true, true, "all"), f(short, false, true, "all"), f(short, false, false, "all"), f(short, false, false, "street"), f(short, false, false, "none"), f(long, false, false, "none")],
    };
  }, [[[4, 0, 0], 0, 0], [[4, 0, 40], 1, 1], [[4, 0, 70], 2, 3], [[8, 40, 8], 3, null], [[4, 100, 8], 4, null], [[4, 100, 90], 5, null], [[52, 100, 8], 6, null], [[52, 100, 90], 7, null], [[4, 30, 30], null, 2], [[4, 40, 90], null, 4], [[16, 100, 0], null, 5], [[4, 8, 90], null, 4]]);
  it("no name and an address past the limit: the short offer alone is under the least length, so the long one stands", () => {
    expect(fuelHead("en", { ...nobody, street: "S".repeat(140) }, false).description).toBe("Fuel station: address, last known fuel prices with the time of our last check and what is nearby.");
  });
  it("open around the clock only when it is; a blank street is none", () => {
    expect(fuelHead("de", { ...nobody, who: "Aral", street: " " }, false)).toEqual({ title: `Aral Tankstelle${BRAND}`, description: "Aral Tankstelle: Adresse, zuletzt bekannte Spritpreise mit Zeit unserer letzten Prüfung und die Umgebung." });
  });
  const title = (lang: "de" | "en", o: Partial<EnergySubject>): string => fuelHead(lang, { ...nobody, ...o }, false).title.replace(BRAND, "");
  it("the noun once: a German one gives way on another language's page, one inside a name stays", () => {
    expect([title("de", { who: "Tankstelle  Müller " }), title("en", { who: "Tankstelle Müller" }), title("en", { who: "Raiffeisen-Tankstelle" }), title("en", { who: "Freie Tankstelle Süd" })]).toEqual(["Tankstelle Müller", "Müller fuel station", "Raiffeisen fuel station", "Freie Tankstelle Süd fuel station"]);
    expect([title("de", {}), title("en", { who: "Tankstelle" }), title("en", { who: " " })]).toEqual(["Tankstelle", "Fuel station", "Fuel station"]);
  });
  it("a name carries it in the page's own words, or in the data's German on a German page", () => {
    expect([carriesStationNoun("de", "fuel", "Autohof Ost"), carriesStationNoun("en", "fuel", "Autohof Ost"), carriesStationNoun("en", "fuel", "Shell FUEL STATION"), carriesStationNoun("en", "fuel", "Aral")]).toEqual([true, false, true, false]);
    // where the noun beside a name differs from the noun alone, each is one
    expect([carriesStationNoun("ro", "fuel", "Benzinăria Ost"), carriesStationNoun("ro", "fuel", "Benzinărie Ost"), carriesStationNoun("ro", "fuel", "Ost Benzinăria")]).toEqual([true, true, true]);
  });
  it("the town is left out where the name has it", () => {
    expect([title("de", { who: "Stadtwerke Bochum", town: "Bochum", street: "Weg 1" }), title("de", { who: "Aral", town: "Bochum", street: "Weg 1" }), title("de", { town: "Bochum", street: "Weg 1" }), title("de", { who: "Aral", town: " " })]).toEqual(["Stadtwerke Bochum Tankstelle, Weg 1", "Aral Tankstelle Bochum, Weg 1", "Tankstelle Bochum, Weg 1", "Aral Tankstelle"]);
  });
});

describe("a charging site", () => {
  const facts = { kw: null, fast: false, plugs: [], points: true } as const;
  takes(([a, ow, st, c, k]) => {
    const [who, own, street, town] = [named("X", a!)!, named("O", ow!), named("S", st!), named("C", c!)];
    const fact = k === 1 ? "Laden mit bis zu 22 kW, Stecker Typ 2." : "Standort und Angaben zur Ladestation auf einen Blick.";
    const f = (more: boolean, postcode: boolean, withTown: boolean, operator: boolean, withOwn: boolean): string =>
      `${some(operator ? `${who} Ladestation` : "Ladestation", withOwn && own, street, some(postcode && "12345", withTown && town).join(" ") || null).join(", ")}: ${fact}${more ? ` Mit ${street === null ? "" : "Adresse, "}Betreiber und den Daten der Ladepunkte.` : ""}`;
    return {
      head: chargingHead("de", { who, own, street, postcode: "12345", town }, k === 1 ? { ...facts, kw: "22 kW", plugs: ["Typ 2"] } : facts),
      titles: [],
      descriptions: [f(true, true, true, true, true), f(false, true, true, true, true), f(false, false, true, true, true), f(false, false, false, true, true), f(false, false, false, false, true), f(false, false, false, false, false), f(true, false, true, false, false)],
    };
  }, [[[4, 8, 0, 90, 0], null, 3], [[4, 0, 0, 0, 0], null, 0], [[4, 0, 0, 40, 0], null, 1], [[4, 0, 40, 40, 0], null, 2], [[4, 0, 0, 90, 0], null, 3], [[4, 100, 0, 0, 1], null, 4], [[4, 8, 100, 0, 0], null, 5], [[4, 100, 0, 0, 0], null, 6]]);

  const about = (lang: "de" | "en", o: Partial<EnergySubject>, f: Partial<Parameters<typeof chargingHead>[2]> = {}): string => chargingHead(lang, { ...nobody, ...o }, { ...facts, ...f }).description;
  it("what charges there: the power, the plugs, both or neither", () => {
    const of = (f: Partial<Parameters<typeof chargingHead>[2]>, lang: "de" | "en" = "de"): string => /: (.*?\.)/u.exec(about(lang, { who: "Aral" }, f))?.[1] ?? "";
    expect([of({ kw: "22 kW", plugs: ["A"] }), of({ kw: "150 kW", fast: true, plugs: ["A", "B", "C"] }), of({ kw: "22 kW" }), of({ plugs: ["A", "B"] }), of({})]).toEqual(["Laden mit bis zu 22 kW, Stecker A.", "Schnellladen mit bis zu 150 kW, Stecker A, B und C.", "Laden mit bis zu 22 kW.", "Stecker A und B.", "Standort und Angaben zur Ladestation auf einen Blick."]);
    expect([of({ plugs: ["A"] }, "en"), of({ plugs: ["A", "B"] }, "en"), of({ kw: "22 kW", plugs: ["A"] }, "en"), of({ kw: "22 kW", plugs: ["A", "B"] }, "en")]).toEqual(["A plug.", "A and B plugs.", expect.stringMatching(/up to 22 kW, A plug\.$/u) as string, expect.stringMatching(/up to 22 kW, A and B plugs\.$/u) as string]);
  });
  it("promises only what the page shows", () => {
    const more = (o: Partial<EnergySubject>, points = true): string => about("de", o, { points }).split("Blick.")[1]!.trim();
    expect([more({ who: "Aral", street: "Weg 1" }), more({ street: "Weg 1" }), more({ who: "Aral", street: " " }), more({}), more({ who: "Aral", street: "Weg 1" }, false)]).toEqual(["Mit Adresse, Betreiber und den Daten der Ladepunkte.", "Mit Adresse und den Daten der Ladepunkte.", "Mit Betreiber und den Daten der Ladepunkte.", "Mit den Daten jedes Ladepunkts, seiner Leistung und seinen Steckern.", ""]);
  });
  it("nothing is promised of a site that lists no point, however short its text", () => expect(about("de", {}, { kw: "22 kW", points: false })).toBe("Ladestation: Laden mit bis zu 22 kW."));
  const head = (o: Partial<EnergySubject>): readonly string[] => {
    const h = chargingHead("de", { ...nobody, ...o }, facts);
    return [h.title.replace(BRAND, ""), h.description.split(":")[0]!];
  };
  it("its own name where it says something: not the operator's, nor the street", () => {
    expect(head({ who: "Aral", own: " Nord " })).toEqual(["Aral Ladestation, Nord", "Aral Ladestation, Nord"]);
    expect(head({ who: "Aral", own: "ARAL." })).toEqual(["Aral Ladestation", "Aral Ladestation"]);
    expect(head({ who: "Aral", own: "weg 1", street: "Weg 1" })).toEqual(["Aral Ladestation, Weg 1", "Aral Ladestation, Weg 1"]);
    expect(head({ own: "Nord", street: "Weg 1" })).toEqual(["Ladestation, Nord", "Ladestation, Nord, Weg 1"]);
    expect(head({ own: "-" })).toEqual(["Ladestation", "Ladestation"]);
    expect(head({ who: "Aral", own: " " })).toEqual(["Aral Ladestation", "Aral Ladestation"]);
    // the street within it is not said again
    expect(head({ who: "Aral", own: "[K] Weg 1", street: "Weg 1" })).toEqual(["Aral Ladestation, [K] Weg 1", "Aral Ladestation, [K] Weg 1"]);
  });
  it("one that says the noun leaves it out beside itself, and only there", () => {
    expect(head({ who: "Aral", own: "Ladepark Ost" })).toEqual(["Aral, Ladepark Ost", "Aral, Ladepark Ost"]);
    expect(head({ own: "Ladepark Ost" })[0]).toBe("Ladestation, Ladepark Ost");
    const long = `Ladepark ${"O".repeat(100)}`;
    expect(head({ who: "Aral", own: long })[0]).toBe("Aral Ladestation");
    expect(head({ who: "Aral", own: long, street: "Weg 1" })[0]).toBe("Aral Ladestation, Weg 1");
    expect(chargingHead("de", { ...nobody, who: "Aral", own: `Ladepark ${"O".repeat(150)}` }, facts).description).toMatch(/^Ladestation: Standort/u);
  });
});
