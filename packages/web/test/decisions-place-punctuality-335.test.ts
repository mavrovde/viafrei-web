/** The share of late trips over the stops card: which area speaks for the place, when no share is given, and the lines it says. */
import { describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { type PlacePunctuality, placePunctualityOf, punctualityAreasOf, punctualityCredits, punctualityLeadHtml, readPlacePunctuality } from "../src/blocks/place-punctuality.js";
import { answer, each, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const figure = (o: Row = {}): BlockRead => answer({ punctuality: { level: "city", code: "06611", name: "Kassel", observed: 100, late: 10, ...o } }, ["nvv", "delfi"]);
const land = (o: Row = {}): BlockRead => figure({ level: "land", code: "06", name: "Hessen", ...o });
const kreis = (o: Row = {}): BlockRead => figure({ level: "kreis", code: "06633", name: "Kassel-Land", ...o });
const lead = (k: BlockRead | null | undefined, l: BlockRead | null | undefined = undefined): string[] => each(punctualityLeadHtml("de", placePunctualityOf(k, l)), "p");
const first = (k: BlockRead | null | undefined, l?: BlockRead | null): string => lead(k, l)[0] ?? "";
const share = (p: PlacePunctuality): [number, boolean] | string => (p.kind === "figure" ? [p.sharePct, p.attention] : p.kind);
const NO_SHARE = (area: string): string => `Für ${area} zeigen wir gerade keinen Anteil: die gemeldeten Daten reichen dafür nicht.`;

describe("the area that speaks for the place", () => {
  it.each<[string, BlockRead | null | undefined, BlockRead | null | undefined, string]>([
    ["the city", figure(), land(), "10 von 100 Fahrten verspätet (10 %) — Kassel"],
    ["the Kreis by its name, said as one", kreis(), land(), "10 von 100 Fahrten verspätet (10 %) — Kreis Kassel-Land"],
    ["a Kreis whose name says what it is", kreis({ name: "Landkreis Kassel" }), land(), "10 von 100 Fahrten verspätet (10 %) — Landkreis Kassel"],
    ["a city whose name does not", figure({ name: null }), land(), "10 von 100 Fahrten verspätet (10 %) — 06611"],
    ["a city with an empty name", figure({ name: "  " }), land(), "10 von 100 Fahrten verspätet (10 %) — 06611"],
    ["the Land where the Kreis has no name", kreis({ name: null }), land(), "10 von 100 Fahrten verspätet (10 %) — Hessen"],
    ["the Land where the row is of neither", figure({ level: "bezirk" }), land(), "10 von 100 Fahrten verspätet (10 %) — Hessen"],
    ["the city from thirty trips on", figure({ observed: 30 }), land(), "10 von 30 Fahrten verspätet (33 %) — Kassel"],
    ["the Land below", figure({ observed: 29 }), land(), "10 von 100 Fahrten verspätet (10 %) — Hessen"],
    ["the Land when the first read failed", null, land(), "10 von 100 Fahrten verspätet (10 %) — Hessen"],
    ["the Land when only it was asked", undefined, land(), "10 von 100 Fahrten verspätet (10 %) — Hessen"],
    ["the city when only it was asked", figure(), undefined, "10 von 100 Fahrten verspätet (10 %) — Kassel"],
    ["the Land by the page's word, not the answer's", undefined, land({ name: "HE" }), "10 von 100 Fahrten verspätet (10 %) — Hessen"],
    ["a Land the page has no word for", undefined, land({ code: "99", name: "Ausland" }), "10 von 100 Fahrten verspätet (10 %) — Ausland"],
    ["a Land without any name", undefined, land({ code: "99", name: null }), "10 von 100 Fahrten verspätet (10 %) — 99"],
    ["the Land's read failed", figure({ observed: 5 }), null, "Den Anteil verspäteter Fahrten können wir gerade nicht nennen."],
    ["nothing was asked", undefined, undefined, ""],
    ["the first alone, and it says nothing", null, undefined, ""],
    ["no trip was seen", undefined, land({ observed: 0, late: 0 }), ""],
    ["no figure", undefined, answer({ punctuality: null }), ""],
    ["no answer", undefined, answer(null), ""],
    ["a figure without its trips", undefined, land({ observed: null }), ""],
    ["without its late ones", undefined, land({ late: -1 }), ""],
    ["without its level", undefined, land({ level: null }), ""],
    ["without its code", undefined, land({ code: null }), ""],
  ])("%s", (_, k, l, said) => expect(first(k, l)).toBe(said));
});

describe("when no share is given", () => {
  it.each<[string, BlockRead, BlockRead | undefined, string]>([
    ["half of the trips counted is enough", figure({ untimed: 100 }), undefined, "10 von 100 Fahrten verspätet (10 %) — Kassel"],
    ["fewer are not", figure({ untimed: 101 }), undefined, NO_SHARE("Kassel")],
    ["a usual delay of ten minutes is believed", figure({ medianWorstDelaySeconds: 600 }), undefined, "10 von 100 Fahrten verspätet (10 %) — Kassel"],
    ["a longer one is not", figure({ medianWorstDelaySeconds: 601 }), undefined, NO_SHARE("Kassel")],
    ["a Land needs thirty trips", figure({ observed: 0, late: 0 }), land({ observed: 29 }), NO_SHARE("Hessen")],
    ["and has them", figure({ observed: 0, late: 0 }), land({ observed: 30 }), "10 von 30 Fahrten verspätet (33 %) — Hessen"],
  ])("%s", (_, k, l, said) => expect(first(k, l)).toBe(said));
  it("from a quarter late the card asks for attention, a share not given never does", () => {
    expect([share(placePunctualityOf(figure({ late: 25 }), undefined)), share(placePunctualityOf(figure({ late: 24 }), undefined)), share(placePunctualityOf(figure({ late: 90, untimed: 500 }), undefined))]).toEqual([[25, true], [24, false], [90, false]]);
  });
});

describe("the lines under it", () => {
  const OWN = "letzte 30 Minuten, mehr als 5 Minuten zählt als verspätet";
  it.each<[string, Row, string[]]>([
    ["what the source counted with", { windowMin: 60, lateOverMin: 3 }, ["letzte 60 Minuten, mehr als 3 Minuten zählt als verspätet"]],
    ["one of the two alone says neither", { windowMin: 60 }, [OWN]],
    ["the other alone", { lateOverMin: 3 }, [OWN]],
    ["no window of nothing", { windowMin: 0, lateOverMin: 3 }, [OWN]],
    ["no part of a minute", { windowMin: 60, lateOverMin: 2.5 }, [OWN]],
    ["the VRN counts buses and trams", { sourceFamily: "vrn_rt" }, [OWN, "Gezählt sind Busse und Straßenbahnen aus den Echtzeitdaten des VRN; Züge sind darin nicht enthalten."]],
    ["another source says nothing of it", { sourceFamily: "nvv" }, [OWN]],
    ["stops left out", { tripsSkippingStops: 4 }, [OWN, "4 Fahrten lassen einen Halt aus"]],
    ["none left out", { tripsSkippingStops: 0 }, [OWN]],
  ])("%s", (_, o, notes) => expect(lead(figure(o)).slice(1)).toEqual(notes));
  it("its credits, without those the card gives already", () => {
    const p = placePunctualityOf(figure(), undefined);
    expect(words(punctualityCredits("de", p, new Set(["nvv"])))).toMatch(/^Amt delfi, CC BY 4\.0/u);
    // the figure's own source first, the others as only asked
    expect([...punctualityCredits("de", placePunctualityOf(figure({ sourceFamily: "nvv" }), undefined), new Set()).matchAll(/<p( data-overview)? class="credit"[^>]*>(?:<[^>]+>)*([^,<]*)/gu)].map((m) => [m[2], m[1] !== undefined])).toEqual([["Amt nvv", false], ["Amt delfi", true]]);
    expect([punctualityCredits("de", p, new Set(["nvv", "delfi"])), punctualityCredits("de", { kind: "none" }, new Set())]).toEqual(["", ""]);
  });
});

describe("what is asked", () => {
  it("the Kreis and the Land of an official key; nothing without one", async () => {
    expect([punctualityAreasOf("06611000"), punctualityAreasOf("06611"), punctualityAreasOf(null)]).toEqual([{ kreis: "06611", land: "06" }, null, null]);
    const asked: unknown[] = [];
    const cache = { get: (path: string, params: Row) => (asked.push([path, params["area"]]), Promise.resolve({ state: "error" })) } as unknown as ApiCache;
    expect(await readPlacePunctuality(cache, "de", "06611")).toBeUndefined();
    expect(asked).toEqual([]);
    expect(await readPlacePunctuality(cache, "de", "06611000")).toEqual({ punctKreis: null, punctLand: null });
    expect(asked).toEqual([["/v1/transit-disruptions", "06611"], ["/v1/transit-disruptions", "06"]]);
  });
});
