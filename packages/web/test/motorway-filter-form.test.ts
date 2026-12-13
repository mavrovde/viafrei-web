/**
 * The road's stretch-and-direction form (#892, M30), as prod 0.11.7's motorway pages carry it from the digest's
 * `filterHtml`: written here from the API's junctions (`/v1/motorways?road=`).
 */
import { all, first, parse, text, type El } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { formJunctionsOf, junctionLabels, motorwayFilterHtml } from "../src/blocks/motorway-filter-form.js";
import { choiceJunctionsOf, choiceOf } from "../src/lib/motorway-choice.js";
import { MOTORWAY_LAYERS } from "../src/lib/motorway.js";

const exit = (i: number, name: string, kind: string, number: string | null = String(i + 1)): Record<string, unknown> => ({ id: `lcl:${String(100 + i)}`, number, name, kind, state: "01", lat: 54 - i * 0.1, lon: 9.5, km: i * 5, order: i });
const listOf = (exits: readonly Record<string, unknown>[]): BlockRead => ({ data: [{ road: "A7", exits }], meta: { generatedAt: "2026-12-01T18:45:00Z" } as unknown as BlockRead["meta"], heldMs: 0, stale: false });
const EXITS = [exit(0, "AS Flensburg", "junction"), exit(1, "AK Rendsburg", "interchange"), exit(2, "AS Neumünster", "junction"), exit(3, "AD Hamburg-Nordwest", "triangle")];
const LIST = listOf(EXITS);
const JS = formJunctionsOf(LIST, "A7");
const val = (e: El | null | undefined): string | undefined => e?.attrs["value"];
const has = (e: El | null | undefined, a: string): boolean => e !== null && e !== undefined && a in e.attrs;
const words = (html: string): string => text(parse(html).root);
const choice = (q: Parameters<typeof choiceOf>[1]): ReturnType<typeof choiceOf> => choiceOf(choiceJunctionsOf(LIST.data, "A7")!, q);

describe("the stretch-and-direction form from the API's junctions", () => {
  it("is a GET form to the bare road page; each select lists every junction in the road's order, as the route's strip does", () => {
    const html = motorwayFilterHtml("de", "A7", JS, null, null, false);
    expect(html).toMatch(/^<form class="motorway__filter" method="get" action="\/de\/autobahn\/a7">/u);
    for (const name of ["from", "to"]) {
      const opts = all(html, `select[name="${name}"] option`);
      expect(opts.map((o) => val(o))).toEqual(["", "flensburg", "rendsburg", "neumuenster", "hamburg-nordwest"]);
      expect(opts.slice(1).map((o) => text(o))).toEqual(["1 Flensburg", "2 Rendsburg", "3 Neumünster", "4 Hamburg-Nordwest"]);
      expect(opts.some((o) => has(o, "selected"))).toBe(false);
    }
    const c = BLOCKS_COPY.de.mw.filter;
    expect(text(first(html, "legend")!)).toBe(c.head);
    // the senses name the road's ends; "both" is checked on the bare page
    expect(all(html, 'input[name="dir"]').map((i) => [val(i), has(i, "checked")])).toEqual([["", true], ["pos", false], ["neg", false]]);
    expect(words(html)).toContain(fill(c.towards, { name: "Hamburg-Nordwest" }));
    expect(words(html)).toContain(fill(c.towards, { name: "Flensburg" }));
    // every layer ticked, the hidden f=1, and "Alle · Keine" to the bare page
    expect(all(html, 'input[name="layer"][checked]').map((i) => val(i))).toEqual([...MOTORWAY_LAYERS]);
    expect(first(html, 'input[type="hidden"][name="f"][value="1"]')).not.toBeNull();
    expect(first(html, 'a.motorway__layerall[href="/de/autobahn/a7"]')).not.toBeNull();
    expect(first(html, 'a.motorway__layernone[href="/de/autobahn/a7?f=1"]')).not.toBeNull();
    expect(html).not.toContain("motorway__shown");
  });

  it("a chosen stretch and direction are preselected, said under the form, and kept by the layer links", () => {
    const ch = choice({ from: "rendsburg", to: "neumuenster", dir: "pos" });
    const html = motorwayFilterHtml("en", "A7", JS, ch, new Set(["events", "parking"]), true);
    expect(first(html, 'select[name="from"] option[selected]')?.attrs["value"]).toBe("rendsburg");
    expect(first(html, 'select[name="to"] option[selected]')?.attrs["value"]).toBe("neumuenster");
    expect(has(first(html, 'input[name="dir"][value="pos"]'), "checked")).toBe(true);
    expect(all(html, 'input[name="layer"][checked]').map((i) => val(i))).toEqual(["events", "parking"]);
    expect(first(html, `a.motorway__layerall[href="/en/autobahn/a7${ch.path}"]`)).not.toBeNull();
    const c = BLOCKS_COPY.en.mw.filter;
    const shown = text(first(html, ".motorway__shown")!);
    expect(shown).toContain(fill(c.shown, { a: fill(c.typed.AK, { n: "Rendsburg" }), b: fill(c.typed.AS, { n: "Neumünster" }) }));
    expect(shown).toContain(fill(c.shownDir, { name: "Hamburg-Nordwest" }));
    expect(shown).toContain(c.noDirection);
  });

  it("a form sent with no layer says so, with 'Alle' on the same stretch", () => {
    const ch = choice({ from: "flensburg", to: "rendsburg" });
    const html = motorwayFilterHtml("de", "A7", JS, ch, new Set(), true);
    const none = first(html, ".motorway__nolayer")!;
    expect(text(none)).toContain(BLOCKS_COPY.de.mw.filter.noLayer);
    expect(first(none, `a.motorway__layerall[href="/de/autobahn/a7${ch.path}"]`)).not.toBeNull();
  });

  it("two junctions that would read alike carry their sign; a road of fewer than two junctions has no form", () => {
    const twin = formJunctionsOf(listOf([exit(0, "AS Kassel", "junction", null), exit(1, "AK Kassel", "interchange", null), exit(2, "AS Göttingen", "junction")]), "A7")!;
    expect(junctionLabels("de", twin)).toEqual(["AS Kassel", "AK Kassel", "3 Göttingen"]);
    expect(motorwayFilterHtml("de", "A7", formJunctionsOf(listOf([exit(0, "AS Flensburg", "junction")]), "A7"), null, null, false)).toBe("");
    expect(motorwayFilterHtml("de", "A7", null, null, null, false)).toBe("");
  });

  it("every language carries the form's words", () => {
    for (const [lang, copy] of Object.entries(BLOCKS_COPY)) {
      const c = copy.mw.filter;
      for (const k of ["head", "from", "to", "start", "end", "dir", "both", "towards", "layers", "apply", "whole", "shown", "shownDir", "noDirection", "noLayer", "all", "none", "allLabel", "noneLabel"] as const) expect(c[k], `${lang} ${k}`).not.toBe("");
      for (const l of MOTORWAY_LAYERS) expect(c.layer[l], `${lang} ${l}`).not.toBe("");
    }
  });
});

describe("the radius variant (#890, #901 D12, G5.3; the digest's filterHtml with radiusKm)", () => {
  const radius = (chosen: { lo: string; hi: string } | null, keptPath = "") => ({ km: 25, within: { lo: "lcl:101", hi: "lcl:103" }, chosen, keptPath });

  it("lists the radius's junctions only, its blank options naming where the radius begins and ends, nothing preselected", () => {
    const html = motorwayFilterHtml("de", "A7", JS, choice({ stretch: "rendsburg-to-hamburg-nordwest" }), null, true, radius(null));
    const c = BLOCKS_COPY.de.mw.filter;
    for (const name of ["from", "to"]) {
      const opts = all(html, `select[name="${name}"] option`);
      expect(opts.map((o) => val(o))).toEqual(["", "rendsburg", "neumuenster", "hamburg-nordwest"]);
      expect(opts.some((o) => has(o, "selected"))).toBe(false);
    }
    expect(text(all(html, 'select[name="from"] option')[0]!)).toBe(fill(c.radiusStart, { a: "2 Rendsburg" }));
    expect(text(all(html, 'select[name="to"] option')[0]!)).toBe(fill(c.radiusEnd, { b: "4 Hamburg-Nordwest" }));
    // the line under the form names the radius and the stretch it shows
    expect(text(first(html, "p.motorway__shown")!)).toBe("Gezeigt: Ihr Umkreis von 25 km, AK Rendsburg – AD Hamburg-Nordwest");
  });

  it("preselects the address's own stretch inside the radius, and the layer links keep the address's path", () => {
    const html = motorwayFilterHtml("de", "A7", JS, { stretch: { lo: 2, hi: 2 }, dir: null, path: "", query: {} }, null, true, radius({ lo: "lcl:102", hi: "lcl:102" }, "/neumuenster-to-neumuenster"));
    expect(val(first(html, 'select[name="from"] option[selected]'))).toBe("neumuenster");
    expect(val(first(html, 'select[name="to"] option[selected]'))).toBe("neumuenster");
    expect(text(first(html, "p.motorway__shown")!)).toBe("Gezeigt: Ihr Umkreis von 25 km, AS Neumünster");
    expect(all(html, "a.motorway__layerall").map((a) => a.attrs["href"])).toContain("/de/autobahn/a7/neumuenster-to-neumuenster");
  });
});
