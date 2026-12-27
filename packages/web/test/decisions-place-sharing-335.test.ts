/** The shared bikes under a place's stops: which stations are listed, what each line states, and whose data it is. */
import { all } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { sharingHtml } from "../src/blocks/place-sharing.js";
import { answer, each, hours, NOON } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const station = (o: Row = {}): Row => ({ available: true, name: "Markt", bikes: 3, distanceM: 200, sourceFamily: "a", ...o });
const html = (sharing: unknown): string => sharingHtml("de", answer({ sharing }, ["a", "b", "c", "d"]), NOON);
const rows = (o: Row): string[] => each(html({ stations: [station(o)] }), "li");
const notes = (sharing: Row): string[] => each(html(sharing), "p", 'class="pcard__note"');
const credits = (sharing: Row): string[] => each(html(sharing), "p", 'class="credit[^"]*"').map((x) => /^Amt (\w)/u.exec(x)?.[1] ?? "");

describe("a station's line", () => {
  it.each<[string, Row, string]>([
    ["its name, its bikes and its way", {}, "Markt · 3 Räder frei · 200 m"],
    ["its system", { systemLabel: "Stadtrad" }, "Markt Stadtrad · 3 Räder frei · 200 m"],
    ["the electric ones among them", { electricBikes: 1 }, "Markt · 3 Räder frei, davon 1 E-Rad · 200 m"],
    ["none electric", { electricBikes: 0 }, "Markt · 3 Räder frei · 200 m"],
    ["without a name its number", { name: null, id: "4711" }, "4711 · 3 Räder frei · 200 m"],
    ["a count that is not stated is not said as none", { bikes: null }, "Markt · 200 m"],
    ["nor a way", { distanceM: null }, "Markt · 3 Räder frei"],
    ["its place on the map", { location: { lat: 51.3, lon: 9.5 } }, "Markt · 3 Räder frei · 200 m · Karte"],
  ])("%s", (_, o, line) => expect(rows(o)).toEqual([line]));
  it("one with neither name nor number still has its line", () => expect(html({ stations: [station({ name: null })] })).not.toContain("undefined"));
  it("the first three with a bike to take", () => {
    const names = (n: number): Row[] => Array.from({ length: n }, (_, i) => station({ name: `S${String(i)}` }));
    expect(each(html({ stations: [null, station({ name: "leer", available: false }), ...names(5)] }), "li").map((x) => x.split(" ")[0])).toEqual(["S0", "S1", "S2"]);
  });
});

describe("the lines around the list", () => {
  const LEAD = "Leihräder in der Nähe";
  const near = { count: 2, nearest: [{ distanceM: 350, sourceFamily: "b" }] };
  it.each<[string, Row, string[]]>([
    ["the ring that was read", { stations: [station()], radiusM: 1_000 }, ["Leihräder im Umkreis von 1,0 km"]],
    ["a ring of nothing is none", { stations: [station()], radiusM: 0 }, [LEAD]],
    ["stations, and none with a bike", { stations: [station({ available: false })], stationsInRadius: 7 }, [LEAD, "7 Leihrad-Stationen im Umkreis, laut aktueller Zählung keine mit ausleihbarem Rad"]],
    ["their number not stated: those listed", { stations: [station({ available: false })] }, [LEAD, "1 Leihrad-Station im Umkreis, laut aktueller Zählung ohne ausleihbares Rad"]],
    ["bikes that stand on their own", { vehicles: near }, [LEAD, "Ohne Station: 2 frei abgestellte Räder, das nächste 350 m entfernt"]],
    ["at least so many, the electric among them", { vehicles: { ...near, atLeast: true, electric: 1 } }, [LEAD, "Ohne Station: mindestens 2 frei abgestellte Räder, das nächste 350 m entfernt (davon 1 E-Rad)"]],
    ["none of them electric", { vehicles: { ...near, electric: 0 } }, [LEAD, "Ohne Station: 2 frei abgestellte Räder, das nächste 350 m entfernt"]],
    ["the newest count", { stations: [station({ countedAt: hours(-2) }), station({ countedAt: hours(-1) }), station({ countedAt: null })] }, [LEAD, "Stand 11:00"]],
    ["a station with a bike: no word of empty ones", { stations: [station()], stationsInRadius: 7 }, [LEAD]],
  ])("%s", (_, sharing, said) => expect(notes(sharing)).toEqual(said));
  it.each<[string, unknown]>([
    ["no such part", undefined],
    ["nothing near", { stations: [], stationsInRadius: 0 }],
    ["no bike counted", { vehicles: { ...near, count: 0 } }],
    ["a count that is not stated", { vehicles: { ...near, count: null } }],
    ["bikes of no known place", { vehicles: { count: 2, nearest: [] } }],
  ])("nothing at all: %s", (_, sharing) => expect(html(sharing)).toBe(""));
  it("nothing from an answer that is none", () => expect(sharingHtml("de", answer(null), NOON)).toBe(""));
  it("no empty list where no station has a bike", () => {
    expect(all(html({ vehicles: near }), "ul")).toEqual([]);
    expect(all(html({ stations: [station()] }), "ul")).toHaveLength(1);
  });
});

describe("its credits", () => {
  it("the stations listed, not one left out", () => {
    expect(credits({ stations: [station(), station({ sourceFamily: "b", available: false })], stationsSourceFamilies: ["c"] })).toEqual(["a"]);
  });
  it("all that were counted where none has a bike", () => {
    expect(credits({ stations: [station({ sourceFamily: "b", available: false })], stationsSourceFamilies: ["c"] })).toEqual(["b", "c"]);
  });
  it("the bikes on their own, and every feed their number counts, only where they are said", () => {
    const vehicles = { count: 2, nearest: [{ distanceM: 350, sourceFamily: "b" }], sourceFamilies: ["d"] };
    expect(credits({ stations: [station()], vehicles })).toEqual(["a", "b", "d"]);
    expect(credits({ stations: [station()], vehicles: { ...vehicles, count: 0 } })).toEqual(["a"]);
  });
});
