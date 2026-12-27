/** The road's stretch-and-direction form: which junctions it offers, what is chosen in it, and what the line under it says. */
import { describe, expect, it } from "vitest";
import { formJunctionsOf, junctionLabels, motorwayFilterHtml, type FormRadius } from "../src/blocks/motorway-filter-form.js";
import type { MotorwayChoice } from "../src/lib/motorway-choice.js";
import { answer, each, links } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const exit = (id: string, name: string, kind: unknown, o: Row = {}): Row => ({ id, number: null, name, kind, lat: 50, lon: 7, km: null, order: id.charCodeAt(0), ...o });
const EXITS = [exit("a", "Ost", "junction"), exit("b", "Mitte", "interchange"), exit("c", "Süd", "triangle"), exit("d", "West", "other")];
const of = (exits: readonly Row[]) => formJunctionsOf(answer([{ road: "A8", exits: [exit("a", "Fremd", "triangle")] }, { road: "A7", exits }]), "A7")!;
const JS = of(EXITS);

describe("the junctions of the form", () => {
  it("each with its sign: by the name's own type word, else by its kind, else none", () => {
    expect(JS.map((j) => `${j.name} ${String(j.type)}`)).toEqual(["Ost AS", "Mitte AK", "Süd AD", "West null"]);
    expect(of([exit("a", "AD Ost", "junction"), exit("b", "AKW", null)]).map((j) => j.type)).toEqual(["AD", null]);
  });
  it("none while the road's list is not read or holds no such road", () => {
    expect([formJunctionsOf(null, "A7"), formJunctionsOf(answer([]), "A7"), formJunctionsOf(answer(null), "A7")]).toEqual([null, null, null]);
  });
  it("an option is its number and name; the sign is added where two would read alike", () => {
    const js = of([exit("a", "Kassel", "junction", { number: "1" }), exit("b", "Kassel", "triangle", { number: "1" }), exit("c", "Kassel", "junction"), exit("d", "Ulm", "junction"), exit("e", "Ulm", null), exit("f", "Hof", "junction", { number: "2" })]);
    expect(junctionLabels("de", js)).toEqual(["1 AS Kassel", "1 AD Kassel", "Kassel", "AS Ulm", "Ulm", "2 Hof"]);
  });
});

const NONE: MotorwayChoice = { stretch: null, dir: null, path: "", query: {} };
type Asked = { readonly js?: typeof JS | null; readonly chosen?: Partial<MotorwayChoice>; readonly layers?: readonly string[]; readonly variant?: boolean; readonly radius?: Partial<FormRadius> };
const form = (o: Asked = {}): string =>
  motorwayFilterHtml("de", "A7", o.js === undefined ? JS : o.js, o.chosen === undefined ? null : { ...NONE, ...o.chosen }, o.layers === undefined ? null : new Set(o.layers), o.variant ?? false, o.radius === undefined ? null : { km: 25, within: null, chosen: null, keptPath: "", ...o.radius });
/** The options of the two selects, the chosen one in brackets. */
const options = (html: string): string[] =>
  [...html.matchAll(/<select[^>]*>([\s\S]*?)<\/select>/gu)].map((s) => [...s[1]!.matchAll(/<option([^>]*)>([^<]*)</gu)].map((m) => (m[1]!.includes(" selected") ? `[${m[2]!}]` : m[2]!)).join(", "));
const checked = (html: string, name: string): string[] => [...html.matchAll(new RegExp(`name="${name}" value="([^"]*)" checked`, "gu"))].map((m) => m[1]!);
const said = (o: Asked): string => each(form({ variant: true, ...o }), "p", "motorway__shown")[0] ?? "-";

describe("what the form offers", () => {
  it("nothing for a road of fewer than two junctions", () => {
    expect([form({ js: null }), form({ js: [] }), form({ js: JS.slice(0, 1) })]).toEqual(["", "", ""]);
    expect(options(form({ js: JS.slice(0, 2) }))).toEqual(["Anfang, Ost, Mitte", "Ende, Ost, Mitte"]);
  });
  it.each<[string, Asked, string[]]>([
    ["every junction, none chosen", {}, ["Anfang, Ost, Mitte, Süd, West", "Ende, Ost, Mitte, Süd, West"]],
    ["the address's stretch chosen", { chosen: { stretch: { lo: 0, hi: 2 } } }, ["Anfang, [Ost], Mitte, Süd, West", "Ende, Ost, Mitte, [Süd], West"]],
    ["the radius's junctions alone, their ends in the blank options", { radius: { within: { lo: "b", hi: "c" } } }, ["Anfang des Umkreises (Mitte), Mitte, Süd", "Ende des Umkreises (Süd), Mitte, Süd"]],
    ["the radius's ends in either order", { radius: { within: { lo: "c", hi: "a" } } }, ["Anfang des Umkreises (Ost), Ost, Mitte, Süd", "Ende des Umkreises (Süd), Ost, Mitte, Süd"]],
    ["a radius that starts at the first junction", { radius: { within: { lo: "a", hi: "a" } } }, ["Anfang des Umkreises (Ost), Ost", "Ende des Umkreises (Ost), Ost"]],
    ["a radius whose junctions the road does not hold: all", { radius: { within: { lo: "b", hi: "x" } } }, ["Anfang, Ost, Mitte, Süd, West", "Ende, Ost, Mitte, Süd, West"]],
    ["nor when the first of them is not held", { radius: { within: { lo: "x", hi: "b" } } }, ["Anfang, Ost, Mitte, Süd, West", "Ende, Ost, Mitte, Süd, West"]],
    ["in a radius only the stretch chosen inside it, never the one shown", { chosen: { stretch: { lo: 0, hi: 1 } }, radius: { chosen: { lo: "c", hi: "b" } } }, ["Anfang, Ost, [Mitte], Süd, West", "Ende, Ost, Mitte, [Süd], West"]],
    ["none chosen in a radius", { chosen: { stretch: { lo: 0, hi: 1 } }, radius: {} }, ["Anfang, Ost, Mitte, Süd, West", "Ende, Ost, Mitte, Süd, West"]],
  ])("%s", (_, o, opts) => expect(options(form(o))).toEqual(opts));

  it("the direction and the cards asked for are ticked; none asked for, all of them", () => {
    expect([checked(form(), "dir"), checked(form({ chosen: { dir: "pos" } }), "dir"), checked(form({ chosen: { dir: "neg" } }), "dir")]).toEqual([[""], ["pos"], ["neg"]]);
    expect(checked(form(), "layer")).toEqual(["events", "parking", "charging", "weather", "cameras"]);
    expect([checked(form({ layers: ["weather"] }), "layer"), checked(form({ layers: [] }), "layer")]).toEqual([["weather"], []]);
  });
  it("the directions are named by the road's ends", () => {
    expect(each(form(), "p", "motorway__radios")).toEqual(["Richtung: beide Richtungen Richtung West Richtung Ost"]);
  });
  it("'all' and 'none' keep the address's stretch and direction", () => {
    const to = (o: Asked): string[] => links(form(o)).filter((x) => /^(?:Alle|Keine)/u.test(x)).map((x) => x.split(" -> ")[1]!);
    expect(to({})).toEqual(["/de/autobahn/a7", "/de/autobahn/a7?f=1"]);
    expect(to({ chosen: { path: "/x" } })).toEqual(["/de/autobahn/a7/x", "/de/autobahn/a7/x?f=1"]);
    expect(to({ chosen: { path: "/x" }, radius: { keptPath: "/y" } })).toEqual(["/de/autobahn/a7/y", "/de/autobahn/a7/y?f=1"]);
  });
});

describe("what the line under it says", () => {
  const stretch = { lo: 0, hi: 1 };
  const ALL = "Meldungen ohne erkennbare Richtung bleiben in beiden Richtungen sichtbar.";
  it.each<[string, Asked, string]>([
    ["nothing on the bare page", { variant: false, chosen: { stretch } }, "-"],
    ["the stretch, its ends with their signs", { chosen: { stretch } }, "Gezeigt: von AS Ost bis AK Mitte"],
    ["an end without a sign", { chosen: { stretch: { lo: 2, hi: 3 } } }, "Gezeigt: von AD Süd bis West"],
    ["a direction by the end it leads to, and what stays in view", { chosen: { dir: "pos" } }, `nur Richtung West ${ALL}`],
    ["the other direction, on a stretch", { chosen: { stretch, dir: "neg" } }, `Gezeigt: von AS Ost bis AK Mitte · nur Richtung Ost ${ALL}`],
    ["the radius and its stretch", { chosen: { stretch }, radius: {} }, "Gezeigt: Ihr Umkreis von 25 km, AS Ost – AK Mitte"],
    ["the radius around one junction", { chosen: { stretch: { lo: 1, hi: 1 } }, radius: {} }, "Gezeigt: Ihr Umkreis von 25 km, AK Mitte"],
    ["only the cards were chosen", { layers: ["weather"] }, ""],
  ])("%s", (_, o, text) => expect(said(o)).toBe(text));
  it("a form sent without a card says so, with its way out; one with a card or never sent does not", () => {
    const none = (o: Asked): string[] => each(form(o), "p", "motorway__nolayer");
    expect(none({ layers: [] })).toEqual(["Keine Ebene gewählt – wählen Sie oben, was gezeigt werden soll. Alle"]);
    expect([none({ layers: ["weather"] }), none({})]).toEqual([[], []]);
  });
});
