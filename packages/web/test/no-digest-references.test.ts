/**
 * The site reads viafrei-api alone (owner 2026-12-10): no source file names a digest route (`/internal/…`), a digest
 * setting (`DIGEST_…`), the digest's address (`digestUrl`) or its client (`digestFetch`). A file that does is red.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const NAMES_DIGEST = /\/internal\/|DIGEST_|digestUrl|digestFetch/u;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("no source names the digest (the move to viafrei-api)", () => {
  it("no file names a digest route, setting, address or client", () => {
    const naming = walk(SRC)
      .filter((p) => /\.(?:ts|astro|mjs|js)$/u.test(p) && NAMES_DIGEST.test(readFileSync(p, "utf8")))
      .map((p) => relative(SRC, p).split("\\").join("/"))
      .sort();
    expect(naming).toEqual([]);
  });
  it("the judge says yes to each of the four names", () => {
    for (const x of ["`/internal/place/cards`", "DIGEST_URL", "env.digestUrl", "digestFetch(u)"]) expect(NAMES_DIGEST.test(x), x).toBe(true);
    expect(NAMES_DIGEST.test("GET /v1/places")).toBe(false);
  });
});
