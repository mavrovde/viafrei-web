/**
 * The motorway pages' addresses (#715, 2.1.13): the site's copy of the
 * motorway rules is the ingest rule (pinned here, because the site may not
 * import a workspace that holds a database at runtime), the paths are the
 * digest's, and NO motorway address is a 404 — a spelling is a 301 to the page,
 * anything else a 301 to the index (the API pages' answers: `motorway-page-13.test.ts`, `motorway-choice-api.test.ts`).
 */
import { describe, expect, it } from "vitest";
import { motorwayAddress } from "../src/lib/motorway-page.js";
import { MCP_ENDPOINT } from "../src/site/endpoints.js";
import { MOTORWAY_SEGMENT, canonicalMotorway, compareMotorways, motorwayPath, motorwaySlug } from "../src/site/motorways.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";
import { appReference } from "./app-reference.js";
const { canonicalMotorway: ingestCanonical, compareMotorways: ingestCompare, motorwaySlug: ingestSlug } = await appReference(import.meta.url, "@viafrei/ingest");
const { MCP_ENDPOINT_URL, connectPath } = await appReference(import.meta.url, "digest:src/presentation/motorway-tiles.js");
const { motorwayIndexPath: digestIndexPath, motorwayPath: digestPath } = await appReference(import.meta.url, "digest:src/cards/shared/paths.js");

const SPELLINGS = ["A3", "a3", "A 3", "a03", "A-3", "BAB3", "bab 3", "Autobahn 3", "A.7", "A100", "A995", "A0", "A1234", "B27", "", " ", "A", "3", "A3x", "Ä3", "A 0 3", "a007"];

describe("the site's motorway rules are the ingest rule", () => {
  it("canonical, natural order and slug agree on every spelling", () => {
    for (const s of SPELLINGS) expect(canonicalMotorway(s), s).toBe(ingestCanonical(s));
    const roads = ["A10", "A1", "A100", "A9", "A2", "A99", "A7"];
    expect([...roads].sort(compareMotorways)).toEqual([...roads].sort(ingestCompare));
    expect([...roads].sort(compareMotorways)).toEqual(["A1", "A2", "A7", "A9", "A10", "A99", "A100"]);
    for (const r of roads) expect(motorwaySlug(r)).toBe(ingestSlug(r));
  });
  it("the paths are the digest's, in every language, and the ask block's address and link are the site's", () => {
    for (const l of LIVE_LANGS) {
      expect(pathFor("motorways", l)).toBe(digestIndexPath(l));
      for (const r of ["A1", "A7", "A100"]) expect(motorwayPath(l, r)).toBe(digestPath(l, r));
      expect(connectPath(l)).toBe(pathFor("connect", l));
    }
    expect(pathFor("motorways", "de")).toBe("/de/autobahn");
    // #892: `autobahn` in every language
    for (const l of LIVE_LANGS) expect(pathFor("motorways", l)).toBe(`/${l}/autobahn`);
    expect(MCP_ENDPOINT_URL).toBe(MCP_ENDPOINT);
  });
});

describe("a motorway address never answers 404", () => {
  it("the canonical address is the page; a spelling is a 301 to it; anything else a 301 to the index", () => {
    expect(motorwayAddress("de", "a7")).toEqual({ kind: "canonical", road: "A7" });
    expect(motorwayAddress("en", "a7")).toEqual({ kind: "canonical", road: "A7" });
    for (const v of ["A7", "a07", "A%207", "bab7", "BAB-7", "autobahn%207"]) expect(motorwayAddress("de", v), v).toEqual({ kind: "redirect", to: "/de/autobahn/a7" });
    expect(motorwayAddress("tr", "A7")).toEqual({ kind: "redirect", to: "/tr/autobahn/a7" });
    for (const g of ["b27", "a0", "a1234", "koeln", "%E0%A4%A", "", "a3x"]) expect(motorwayAddress("en", g), g).toEqual({ kind: "redirect", to: "/en/autobahn" });
    expect(MOTORWAY_SEGMENT).toBe("autobahn");
  });



});
