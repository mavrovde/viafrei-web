/**
 * `scripts/generate-catalogue.ts`'s carry (the main app's 2.6.60): the server's half of the catalogue and the
 * contract is the committed copy, carried forward unchanged, and only the card's version moves — to viafrei-mcp's
 * recorded listing, never this repository's release. The fresh-build drift tests stay skipped (they need the main
 * app's release history); this one needs none: it compares only the carried half and the two versions.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import catalogue from "../src/generated/catalogue.json" with { type: "json" };
import contract from "../src/generated/contract.json" with { type: "json" };
import listing from "../src/recorded/viafrei-mcp-listing.json" with { type: "json" };
import { buildCatalogue, buildContract } from "../scripts/generate-catalogue.js";

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const repoVersion = (JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { version: string }).version;

describe("generate-catalogue carries the server's half forward", () => {
  const built = plain(buildCatalogue());

  it("tools, prompts, resources and the not-covered lines are the committed catalogue's, unchanged", () => {
    expect(built.tools.length).toBeGreaterThan(0);
    expect(built.tools).toEqual(catalogue.tools);
    expect(built.prompts).toEqual(catalogue.prompts);
    expect(built.resources).toEqual(catalogue.resources);
    expect(built.notCovered).toEqual(catalogue.notCovered);
  });

  it("the Server Card is the committed one but for its version, which is viafrei-mcp's recorded listing, never this repository's release", () => {
    const { version } = built.serverCard;
    expect({ ...built.serverCard, version: "" }).toEqual({ ...catalogue.serverCard, version: "" });
    expect(version).toBe(listing.serverInfo.version);
    expect(version).not.toBe(repoVersion);
  });

  it("the release block names this repository's package.json version", () => {
    expect(built.release.version).toBe(repoVersion);
    expect(built.release.anchor).toBe(repoVersion.replace(/\./g, ""));
  });

  it("the contract's server half — each tool's arguments and schema, the JSON-RPC codes — is the committed contract's", () => {
    const c = plain(buildContract());
    expect(c.tools.length).toBeGreaterThan(0);
    expect(c.tools).toEqual(contract.tools);
    expect(c.errors).toEqual(contract.errors);
  });
});
