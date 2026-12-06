/**
 * The road page's `#mw-sources` credits only the families of the rows a read holds (today's page: the shown rows'
 * attribution and `alsoCredited`), also when the read wraps its rows in a named list (`sites`, `official`, `osm`).
 * SYNTHETIC reads.
 */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { familiesIn, usedAttributions } from "../src/blocks/motorway-first.js";

const line = (family: string) => ({ family, domain: "mobility", publisher: family, text: `© ${family}`, licence: "", licenceUrl: "", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null });
const read = (data: unknown, families: readonly string[]): BlockRead => ({ data, meta: { attribution: families.map(line) }, heldMs: 0, stale: false }) as unknown as BlockRead;
const credited = (r: BlockRead): readonly string[] => usedAttributions({ cond: { ...read({}, []), stale: true }, placed: [], list: null, route: false, reads: [r] }).map((a) => a.family);

describe("the road page's sources: the families of the rows held", () => {
  it("a read wrapping its rows (`sites`) credits only the families its rows name", () => {
    expect(credited(read({ sites: [{ sourceFamily: "a" }] }, ["a", "b"]))).toEqual(["a"]);
  });

  it("a row's `alsoFamilies` are credited beside its own family", () => {
    expect(credited(read({ sites: [{ sourceFamily: "a", alsoFamilies: ["c"] }] }, ["a", "b", "c"]))).toEqual(["a", "c"]);
  });

  it("the speed read with official rows only does not credit the OSM line", () => {
    const r = read({ official: [{ sourceFamily: "official_cams" }], osm: [], officialTotal: 1, osmTotal: 0 }, ["official_cams", "osm"]);
    expect(credited(r)).toEqual(["official_cams"]);
  });

  it("rows nested in a row (`warning`) are read", () => {
    expect([...familiesIn({ warnings: [{ warning: { sourceFamily: "dwd" } }] })]).toEqual(["dwd"]);
  });

  it("a read whose rows name no family keeps all its lines", () => {
    expect(credited(read({ carParks: [{ name: "P1" }] }, ["a", "b"]))).toEqual(["a", "b"]);
  });
});
