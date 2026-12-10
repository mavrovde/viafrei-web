/**
 * The site reads viafrei-api alone (owner 2026-12-10): no source file names a digest route (`/internal/…`), a digest
 * setting (`DIGEST_…`), the digest's address (`digestUrl`) or its client (`digestFetch`). A file that does is red.
 * The same holds for the site's scripts (`packages/web/scripts`, the repository's `scripts`), its browser suites
 * (`e2e`), the image (`Dockerfile`) and the local stack (`docker-compose.yml`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const SRC = join(ROOT, "packages/web/src");
/** Every place the guard reads, from the repository root: directories walked whole, files read as they are. */
const SCOPES = ["packages/web/src", "packages/web/scripts", "packages/web/e2e", "scripts", "Dockerfile", "docker-compose.yml"] as const;
const TEXT = /\.(?:ts|astro|mjs|js|sh|txt|tsv|json|ya?ml|allow)$|(?:^|\/)(?:Dockerfile|docker-compose\.yml)$/u;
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
  it("nor does a script, a browser suite, the Dockerfile or the compose file", () => {
    const files = SCOPES.flatMap((s) => {
      const p = join(ROOT, s);
      return statSync(p).isDirectory() ? walk(p) : [p];
    }).filter((p) => TEXT.test(p.split("\\").join("/")));
    // the guard reads something in every scope: an empty walk is no pass
    for (const s of SCOPES) expect(files.some((p) => relative(ROOT, p).split("\\").join("/").startsWith(s)), s).toBe(true);
    const naming = files
      .filter((p) => NAMES_DIGEST.test(readFileSync(p, "utf8")))
      .map((p) => relative(ROOT, p).split("\\").join("/"))
      .sort();
    expect(naming).toEqual([]);
  });
  it("the judge says yes to each of the four names", () => {
    for (const x of ["`/internal/place/cards`", "DIGEST_URL", "env.digestUrl", "digestFetch(u)"]) expect(NAMES_DIGEST.test(x), x).toBe(true);
    expect(NAMES_DIGEST.test("GET /v1/places")).toBe(false);
  });
});
