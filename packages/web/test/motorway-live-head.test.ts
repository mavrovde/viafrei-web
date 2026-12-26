/**
 * The motorway page's head line under "reported now" and its junction strip on a stretch's page — both rebuilt from the
 * reads the page already makes, as prod 0.11.7's digest wrote them (`liveHtml`'s head, `headerHtml`, `jamTotalsHtml`;
 * `stripHtml` with `inStretch`).
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { linkAmpelRows } from "../src/features/motorway/ampel.js";
import { liveHeadLine } from "../src/features/motorway/live-head.js";
import { routeHtml, stretchIdsOf } from "../src/features/motorway/route.js";
import { choiceJunctionsOf, choiceOf, segmentsAsk } from "../src/lib/motorway-choice.js";

/** The per-direction counts' rows: every `motorway__dirs` row that is not a jam total (the helper reads no `:not`). */
const dirRows = (html: string): string[] => {
  const jams = new Set(all(html, "ul.motorway__jam-totals li").map(text));
  return all(html, "ul.motorway__dirs li").map(text).filter((x) => !jams.has(x));
};
const NOW = new Date("2026-12-01T18:45:25Z");
type Conditions = Parameters<typeof liveHeadLine>[1];
type Sit = Conditions["situations"][number];

const read = (data: unknown): BlockRead => ({ data, meta: { generatedAt: NOW.toISOString(), asOf: NOW.toISOString() } as BlockRead["meta"], heldMs: 0, stale: false });

let n = 0;
const sit = (kind: Sit["kind"], dir: string | null, delayMin: number | null = null, blocked = false): Sit => ({
  id: `s${String((n += 1))}`,
  kind,
  direction: "unknown",
  directionText: dir,
  location: null,
  validity: { from: "2026-12-01T17:00:00Z", until: null },
  lanes: null,
  delayMin,
  headline: "Meldung",
  description: null,
  textLanguage: "de",
  blocked,
  closureScope: null,
  position: null,
  sourceFamily: "autobahn",
}) as Sit;

const planned = (from: string, title: string | null, subtitle: string | null) => ({ status: "planned", title, subtitle, from, to: null });

const conditions = (situations: readonly Sit[], roadWide: Conditions["roadWide"], items: ReturnType<typeof planned>[] = []): Conditions =>
  ({ lamp: "red", lampReasons: [], situations, roadWide, roadStatus: { windowEnd: null, items } }) as Conditions;

const whole = [sit("jam", "Hamburg", 10), sit("jam", "Hamburg", 5), sit("jam", "Kassel"), sit("closure", "Kassel"), sit("roadworks", "Hamburg")];

describe("the head line under 'reported now'", () => {
  it("states the road-wide counts with their sign, the counts per direction and the jams' delay per direction when the read holds every report", () => {
    const d = conditions(whole, { closures: 1, jams: 3, warnings: 0, roadworks: 1 });
    const html = liveHeadLine("de", d, read(d), NOW);
    expect(text(first(html, ".motorway__counts strong")!)).toBe("Gezählt, in Kraft und geplant: 1 Sperrung · 3 Staus · 1 Baustelle");
    expect(all(html, ".motorway__counts .fresh")).toHaveLength(1);
    const dirs = dirRows(html);
    expect(dirs).toEqual(["Hamburg: 0 Sperrungen · 2 Staus · 1 Baustelle", "Kassel: 1 Sperrung · 1 Stau · 0 Baustellen"]);
    const jams = all(html, "ul.motorway__jam-totals li").map(text);
    expect(jams).toEqual(["Hamburg: +15 Min. (2 Staus)", "Kassel: 1 Stau"]);
  });

  it("says the same in English", () => {
    const d = conditions(whole, { closures: 1, jams: 3, warnings: 0, roadworks: 1 });
    const html = liveHeadLine("en", d, read(d), NOW);
    expect(text(first(html, ".motorway__counts strong")!)).toBe("Counted, in force and planned: 1 closure · 3 jams · 1 roadworks");
    expect(dirRows(html)).toEqual(["Hamburg: 0 closures · 2 jams · 1 roadworks", "Kassel: 1 closure · 1 jam · 0 roadworks"]);
  });

  it("splits nothing when the read holds only part of the reports the counts count: a split of a part would be a guess", () => {
    const d = conditions(whole, { closures: 4, jams: 9, warnings: 0, roadworks: 30 });
    const html = liveHeadLine("de", d, read(d), NOW);
    expect(text(first(html, ".motorway__counts strong")!)).toBe("Gezählt, in Kraft und geplant: 4 Sperrungen · 9 Staus · 30 Baustellen");
    expect(all(html, "ul.motorway__dirs")).toHaveLength(0);
  });

  it("names no direction split when one direction alone holds reports", () => {
    const one = [sit("jam", "Hamburg", 4), sit("closure", "Hamburg")];
    const d = conditions(one, { closures: 1, jams: 1, warnings: 0, roadworks: 0 });
    const html = liveHeadLine("de", d, read(d), NOW);
    expect(dirRows(html)).toEqual([]);
    expect(all(html, "ul.motorway__jam-totals li").map(text)).toEqual(["Hamburg: +4 Min. (1 Stau)"]);
  });

  it("says the warnings only when there are some", () => {
    const d = conditions([sit("hazard", null)], { closures: 0, jams: 0, warnings: 1, roadworks: 0 });
    expect(text(first(liveHeadLine("de", d, read(d), NOW), ".motorway__counts strong")!)).toBe("Gezählt, in Kraft und geplant: 0 Sperrungen · 0 Staus · 1 Warnmeldung · 0 Baustellen");
  });

  it("names the next planned full closure that has not begun, by its stretch and direction (#449), never one already running", () => {
    const items = [
      planned("2026-12-01T12:00:00Z", "begun", null),
      planned("2026-12-03T20:00:00Z", "later", null),
      planned("2026-12-02T20:00:00Z", "AS Nord - AS Süd", "Füssen -> Hamburg"),
    ];
    const d = conditions(whole, { closures: 1, jams: 3, warnings: 0, roadworks: 1 }, items);
    const next = text(first(liveHeadLine("de", d, read(d), NOW), "p.motorway__next")!);
    expect(next).toMatch(/^Nächste geplante Vollsperrung: .*Nord.*Süd.* · .*Hamburg.*, ab /u);
    expect(next).not.toContain("AS Nord - AS Süd");
    expect(next).not.toContain("begun");
    expect(next).not.toContain("later");
  });

  it("a planned item without a title is named by its kind", () => {
    const d = conditions(whole, { closures: 1, jams: 3, warnings: 0, roadworks: 1 }, [planned("2026-12-02T20:00:00Z", null, null)]);
    expect(text(first(liveHeadLine("de", d, read(d), NOW), "p.motorway__next")!)).toMatch(/^Nächste geplante Vollsperrung: Sperrung, ab /u);
  });

  it("is empty without the road's Autobahn GmbH reading", () => {
    const d = conditions([], null);
    expect(liveHeadLine("de", d, read(d), NOW)).toBe("");
  });

  it("escapes a publisher's direction and title", () => {
    const d = conditions([sit("jam", "<b>X</b>", 3), sit("jam", "Y")], { closures: 0, jams: 2, warnings: 0, roadworks: 0 }, [planned("2026-12-02T20:00:00Z", "<i>t</i>", null)]);
    const html = liveHeadLine("de", d, read(d), NOW);
    expect(all(html, "b")).toEqual([]);
    expect(all(html, "i")).toEqual([]);
  });
});

// a synthetic road running north: its first junction in the south
const EXITS = [
  { id: "58:1:1", number: "1", name: "AS Südstadt", kind: "junction", state: "09", lat: 48.0, lon: 11.0, km: 0, order: 1 },
  { id: "58:1:2", number: "2", name: "AS Mittelort", kind: "junction", state: "09", lat: 48.5, lon: 11.1, km: 55.2, order: 2 },
  { id: "58:1:3", number: "3", name: "AK Kreuzfeld", kind: "interchange", state: "09", lat: 49.0, lon: 11.2, km: 110.4, order: 3 },
  { id: "58:1:4", number: "4", name: "AS Nordheim", kind: "junction", state: "09", lat: 49.5, lon: 11.3, km: 166.0, order: 4 },
];
const LIST = read([{ road: "A3", exits: EXITS }]);
const JS = choiceJunctionsOf(LIST.data, "A3") ?? [];

describe("the junction strip on a stretch's page", () => {
  it("keeps the chosen stretch's junctions, ends included", () => {
    const chosen = choiceOf(JS, segmentsAsk(["mittelort-to-kreuzfeld"]));
    expect([...(stretchIdsOf(LIST, "A3", chosen) ?? [])]).toEqual(["58:1:2", "58:1:3"]);
  });

  it("is the whole road with no stretch, no choice or no list", () => {
    expect(stretchIdsOf(LIST, "A3", choiceOf(JS, segmentsAsk(["towards-nordheim"])))).toBeNull();
    expect(stretchIdsOf(LIST, "A3", null)).toBeNull();
    expect(stretchIdsOf(null, "A3", choiceOf(JS, segmentsAsk(["mittelort-to-kreuzfeld"])))).toBeNull();
  });

  it("the route names the whole road's ends and lists only the kept junctions", () => {
    const keep = new Set(["58:1:2", "58:1:3"]);
    const whole = routeHtml("de", "A3", EXITS);
    const part = routeHtml("de", "A3", EXITS, keep);
    // the ends and the count stay the road's
    expect(text(first(part, "p")!)).toBe(text(first(whole, "p")!));
    expect(all(whole, ".motorway__strip li")).toHaveLength(4);
    const rows = all(part, ".motorway__strip li").map(text);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Mittelort");
    expect(rows[1]).toContain("Kreuzfeld");
  });
});

describe("the Ampel's reasons on the page", () => {
  const why = (a: string, b: string): string => `<ol class="ampel__why" id="ampel-why" aria-label="Gründe"><li><a href="#${a}">x</a></li><li><a href="#${b}">y</a></li></ol>`;
  // each card carries its heading's id (`mwk-closures-t`), as the page's cards do: the row is looked for up to the next CARD
  const cards = `<section class="pcard mwk" id="mwk-closures" aria-labelledby="mwk-closures-t"><h3 id="mwk-closures-t">Sperrungen</h3><ul><li id="mw-c0">a</li><li id="mw-c1">b</li></ul></section><section class="pcard mwk" id="mwk-jams" aria-labelledby="mwk-jams-t"><h3 id="mwk-jams-t">Stau</h3><p>none</p></section>`;

  it("link the first row of their kind the page renders; a card with no row keeps its own link", () => {
    const out = linkAmpelRows(why("mwk-closures", "mwk-jams") + cards);
    expect(all(out, "#ampel-why a").map((a) => a.attrs["href"])).toEqual(["#mw-c0", "#mwk-jams"]);
    // nothing outside the reasons changes
    expect(out.endsWith(cards)).toBe(true);
  });

  it("leave a page without reasons as it is", () => {
    expect(linkAmpelRows(cards)).toBe(cards);
  });
});
