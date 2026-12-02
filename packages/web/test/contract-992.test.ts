/**
 * #992: `src/generated/contract.json` — what the developers page lists. Since the main app's 2.6.60 its tools and codes are
 * the copy 2.6.59's server registered, carried forward by `scripts/generate-catalogue.ts`; the contract releases and
 * the licence classes are recomputed, so a stale file fails this test (`developers-992.test.ts` reads the cards off it).
 */
import { describe, expect, it } from "vitest";
import contract from "../src/generated/contract.json" with { type: "json" };
import catalogue from "../src/generated/catalogue.json" with { type: "json" };
import listing from "../src/recorded/viafrei-mcp-listing.json" with { type: "json" };
import { buildContract } from "../scripts/generate-catalogue.js";

describe("contract.json (#992)", () => {
  // cross-repo(viafrei): reads viafrei's CHANGELOG.md, the MCP server's release history; the catalogue it checks is generated in viafrei (scripts/generate-catalogue.ts) and arrives here as src/generated/*.json (viafrei-web#2, docs/moved-from-viafrei.md)
  it.skip("equals a fresh build: no drift between the carried server half, CHANGELOG.md, the register and the page (the main app's 2.6.60)", () => {
    expect(JSON.parse(JSON.stringify(buildContract()))).toEqual(contract);
  });

  it("its tool names are viafrei-mcp's recorded listing's, in the same order, and the catalogue's (2.6.60 review)", () => {
    expect(contract.tools.map((x) => x.name)).toEqual(listing.tools.map((x) => x.name));
    expect(contract.tools.map((x) => x.name)).toEqual(catalogue.tools.map((x) => x.name));
    expect(contract.tools.length).toBeGreaterThan(0);
  });
});
