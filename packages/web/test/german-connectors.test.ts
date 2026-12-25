/**
 * No German connecting word in a line the site builds, on a page in any other language (viafrei-web#321 D): the copy holds
 * none, and none comes in with a publisher's direction, headline or title. The message is the issue's, read on
 * `/en/autobahn/a1` on 2026-12-24: "A1 Saarbrücken Richtung Trier", between two junctions. SYNTHETIC rows around it.
 * The German words of a publisher stand on such a page only where they are marked German (`lang="de"`).
 */
import { describe, expect, it } from "vitest";
import { all, parse, text, type El, type Node } from "@viafrei/design/testing";
import AROUND_COPY from "../src/blocks/copy/motorway-around.json" with { type: "json" };
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { entryHtml, titleHtml, type Situation } from "../src/blocks/entry.js";
import { aroundOf, renderMotorwayAround, type AroundJunction } from "../src/blocks/motorway-around.js";
import { destinationOf } from "../src/home/report-text.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";

const NOW = new Date("2026-12-24T07:09:00Z");
const OTHERS = LIVE_LANGS.filter((l) => l !== "de");
/** The words German joins two places with; none is a word of another language of the site, but those in `OWN`. */
const CONNECTORS = /(?<![\p{L}\p{N}])(?:(?:Fahrtr|R)ichtung(?:en)?|zwischen|und|nach|von|bei|bis|aus|Höhe|beide[nr]?|hinter|vor)(?![\p{L}\p{N}])/gu;
/** The same letters as a word of the language itself: Dutch "beide" (both), Romanian "vor" (will), Lithuanian "bei" (and). */
const OWN: Readonly<Partial<Record<Lang, readonly string[]>>> = { nl: ["beide"], ro: ["vor"], lt: ["bei"] };
/** The one authority the copy names whole, as it writes itself. */
const AGENCY = "Niedersächsische Landesbehörde für Straßenbau und Verkehr";
const german = (lang: Lang, t: string): readonly string[] => (t.replaceAll(AGENCY, " ").match(CONNECTORS) ?? []).filter((w) => !(OWN[lang] ?? []).includes(w));

/** The text of a page's markup outside what is marked German, names included: a name holds no connecting word either. */
const isEl = (n: Node): n is El => "tag" in n;
const own = (n: Node): string => (!isEl(n) ? n.text : n.attrs["lang"] === "de" ? " " : n.children.map(own).join(" "));
const ownText = (html: string): string => own(parse(html).root).replace(/\s+/gu, " ").trim();

const MESSAGE = "A1 Saarbrücken Richtung Trier";
const situation = (o: Partial<Situation> = {}): Situation => ({
  id: "m1", kind: "jam", direction: "unknown", directionText: "Saarbrücken Richtung Trier", location: null, validity: { from: "2026-12-24T06:00:00Z", until: null }, lanes: null, delayMin: null,
  headline: MESSAGE, headlineBy: "publisher", description: `${MESSAGE} zwischen Illingen und Eppelborn Unfall`, textLanguage: "de", translation: "none", road: "A1", blocked: false, closureScope: null,
  position: { junctionFrom: "Illingen", junctionTo: "Eppelborn", junctionFromKind: "junction", junctionToKind: "junction" }, sourceFamily: "src_a", ...o,
});

const copyLeaves = (x: unknown, path = ""): [string, string][] => (typeof x === "string" ? [[path, x]] : typeof x === "object" && x !== null ? Object.entries(x).flatMap(([k, v]) => copyLeaves(v, `${path}.${k}`)) : []);

describe("the site's own words", () => {
  it.each(OTHERS)("%s: no word of the blocks' copy is a German connecting word", (lang) => {
    const words = [...copyLeaves(BLOCKS_COPY[lang]), ...copyLeaves((AROUND_COPY as unknown as Record<string, unknown>)[lang])];
    expect(words.length).toBeGreaterThan(500);
    expect(words.flatMap(([k, v]) => german(lang, v).map((w) => `${k}: ${w}: ${v}`))).toEqual([]);
  });
  it("the German copy has them: the check reads what it says", () => {
    expect(copyLeaves(BLOCKS_COPY.de).flatMap(([, v]) => german("de", v)).length).toBeGreaterThan(100);
  });
});

describe("the message of the A1", () => {
  it("names its destination alone, after the page's own word", () => {
    expect(destinationOf("Saarbrücken Richtung Trier")).toBe("Trier");
    expect(destinationOf("in Fahrtrichtung Trier")).toBe("Trier");
    expect(destinationOf("Trier")).toBe("Trier");
    for (const none of [null, undefined, " "]) expect(destinationOf(none)).toBeNull();
  });
  it.each(OTHERS)("%s: its entry says where and which way with no German word between the names", (lang) => {
    const html = entryHtml(lang, { situation: situation(), sources: ["Quelle A"] }, NOW);
    const said = ownText(html);
    expect(german(lang, said), said).toEqual([]);
    for (const n of ["Illingen", "Eppelborn", "Trier"]) expect(said).toContain(n);
    expect(text(all(html, ".entry__dir")[0]!)).toBe(fill(BLOCKS_COPY[lang].entries.dir.toward, { to: "Trier" }));
  });
  it.each(OTHERS)("%s: its title in the list around a position is the road, the start and the destination in the page's words", (lang) => {
    const title = ownText(titleHtml(lang, MESSAGE));
    expect(title.replace(/\s/gu, "")).toBe(`A1 Saarbrücken · ${fill(BLOCKS_COPY[lang].entries.dir.toward, { to: "Trier" })}`.replace(/\s/gu, ""));
    expect(german(lang, title)).toEqual([]);
  });
  it("a title that is a German sentence, or one that only names a road, is not printed on another page", () => {
    for (const t of ["A1 Unfall bei Trier", "Saarbrücken Richtung Trier zwischen Illingen und Eppelborn", "A1 Trier, Richtung Köln", "Vollsperrung", "", null]) expect(titleHtml("en", t), String(t)).toBe("");
    expect(ownText(titleHtml("en", "Richtung Trier"))).toBe("towards Trier");
  });
  it("the German page prints the publisher's title whole", () => {
    expect(ownText(titleHtml("de", ` ${MESSAGE} `))).toBe(MESSAGE);
    expect(titleHtml("de", null)).toBe("");
  });
});

describe("the block around a position", () => {
  const JUNCTIONS: readonly AroundJunction[] = [
    { id: "x1", type: "AS", no: "138", name: "Illingen", lat: 49.38, lon: 7.03 },
    { id: "x2", type: "AS", no: "137", name: "Eppelborn", lat: 49.41, lon: 6.98 },
  ];
  const point = { lat: 49.4, lon: 7 };
  const data = {
    place: { name: "Ort", picked: false, outside: false }, at: point, anchor: point, radiusM: 25_000, onRoad: true, nearest: { ...point, offM: 0 }, entry: null, near: { exitId: "x1" },
    piece: null, next: null, stretch: { fromExit: "x1", toExit: "x2" }, trip: null, other: null, lamp: { lamp: "amber", reasons: [] }, counts: { message: 1 }, crossings: [], related: [],
    items: [{ kind: "message", id: "m1", name: MESSAGE, along: 900, distanceM: 900, side: "neg", exitId: "x1", location: point, situation: null, jam: null }],
    map: { frame: { x: 0, y: 0, w: 100, h: 100 }, line: [], context: null, vg250: [] },
  };
  const read = { data: null, meta: { requestId: "t", generatedAt: NOW.toISOString(), language: "de", asOf: NOW.toISOString(), attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} }, heldMs: 0, stale: false } as unknown as BlockRead;
  const row = (lang: Lang): string => {
    const a = aroundOf("A1", data, JUNCTIONS);
    expect(a).not.toBeNull();
    const html = renderMotorwayAround(lang, a!, { how: "manual", radius: { km: 25 } } as unknown as Parameters<typeof renderMotorwayAround>[2], read, NOW);
    return ownText(html).slice(ownText(html).indexOf("Saarbrücken") - 60);
  };
  it("the issue's row on the English page, and on every other", () => {
    expect(row("de")).toContain(MESSAGE);
    for (const lang of OTHERS) {
      const said = row(lang);
      expect(said, lang).toContain("Saarbrücken");
      expect(german(lang, said), `${lang}: ${said}`).toEqual([]);
    }
  });
});
