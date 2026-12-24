/**
 * The licence of this code (Apache-2.0, owner 2026-12-24) is stated the same everywhere, the image carries it with the
 * notices, and every package bundled into the site leaves its licence text in the build (`scripts/third-party.mjs`).
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { packageRoot, writeLicences } from "../scripts/third-party.mjs";

const read = (p: string): string => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");

describe("the licence of this repository", () => {
  it("is the Apache License 2.0 with the addendum: the code only, not the data, the name or the logo", () => {
    const text = read("LICENSE");
    const [apache = "", addendum = ""] = text.split("ADDENDUM: what this licence does not cover");
    expect(apache).toContain("Version 2.0, January 2004");
    expect(apache).toContain("END OF TERMS AND CONDITIONS");
    for (const said of ["THIS CODE ONLY", "the data the site shows", "the name ViaFrei", "logo", "NOTICE"]) expect(addendum).toContain(said);
  });
  it("every package file and the image's label name it", () => {
    for (const p of ["package.json", "packages/web/package.json", "packages/design/package.json"]) expect((JSON.parse(read(p)) as { license?: string }).license, p).toBe("Apache-2.0");
    expect(read("Dockerfile")).toContain('org.opencontainers.image.licenses="Apache-2.0"');
    expect(read("README.md")).toContain("[Apache License 2.0](LICENSE)");
  });
  it("the image carries LICENSE, NOTICE and the texts of the bundled packages", () => {
    const runtime = read("Dockerfile").split(/^FROM /mu).at(-1)!;
    expect(runtime).toMatch(/^COPY LICENSE NOTICE \/licenses\/$/mu);
    expect(runtime).toMatch(/^COPY --from=build \/src\/third-party \/licenses\/third_party\/$/mu);
    expect(read("Dockerfile"), "moved out of dist/, so the image holds them once").toContain("mv packages/web/dist/third-party /src/third-party");
    for (const f of ["!LICENSE", "!NOTICE"]) expect(read(".dockerignore").split("\n")).toContain(f);
  });
  it("NOTICE names every generated file that holds another publisher's data, with its credit line", () => {
    const notice = read("NOTICE");
    for (const f of ["vg2500.ts", "vg2500-kreise.ts", "rail-infrago.ts", "motorway-ends.ts", "lcl-points.tsv", "live-examples.ts", "catalogue.json", "claude-4-answer.webp", "phone-claude-4.webp", "phone-claude-4b.webp"]) expect(notice).toContain(f);
    const credits = (JSON.parse(read("packages/web/src/generated/catalogue.json")) as { credits: { id: string; text: string }[] }).credits;
    for (const id of ["autobahn", "bast_lcl", "dbinfrago_streckennetz"]) expect(notice).toContain(credits.find((c) => c.id === id)!.text);
  });
});

describe("the licence texts of the bundled packages", () => {
  let dir = "";
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "vf-licences-"))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const pkg = (name: string, files: Readonly<Record<string, string>>): string => {
    const root = join(dir, "node_modules", name);
    mkdirSync(root, { recursive: true });
    for (const [f, t] of Object.entries({ "package.json": JSON.stringify({ name, version: "1.2.3" }), ...files })) writeFileSync(join(root, f), t);
    return root;
  };

  it("reads the package of a bundled module, the innermost one, and none for our own code", () => {
    expect(packageRoot("/a/node_modules/x/dist/i.js?v=1")).toBe("/a/node_modules/x");
    expect(packageRoot("\0/a/node_modules/@s/y/i.js")).toBe("/a/node_modules/@s/y");
    expect(packageRoot("/a/node_modules/x/node_modules/z/i.js")).toBe("/a/node_modules/x/node_modules/z");
    for (const own of ["/a/packages/web/src/x.ts", "\0virtual:astro:page", "astro:scripts"]) expect(packageRoot(own)).toBeNull();
  });
  it("copies each package's licence and notice, and drops those of an earlier build", () => {
    const out = join(dir, "out");
    writeLicences([pkg("old", { LICENSE: "old" })], out);
    expect(writeLicences([pkg("x", { "LICENSE.md": "MIT x", NOTICE: "n", "index.js": "" }), pkg("@s/y", { COPYING: "ISC y" })], out)).toEqual(["@s/y@1.2.3", "x@1.2.3"]);
    expect(readdirSync(out).sort()).toEqual(["@s__y@1.2.3", "x@1.2.3"]);
    expect(readdirSync(join(out, "x@1.2.3")).sort()).toEqual(["LICENSE.md", "NOTICE"]);
  });
  it("takes the kept text for a package that publishes none, and refuses one we have no text of", () => {
    const out = join(dir, "out");
    writeLicences([pkg("piccolore", {})], out);
    expect(readFileSync(join(out, "piccolore@1.2.3", "LICENSE"), "utf8")).toContain("ISC License");
    expect(() => writeLicences([pkg("bare", { NOTICE: "only a notice" })], out)).toThrow("bundled without a licence text: bare@1.2.3");
  });
});
