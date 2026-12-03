import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// scripts/carry-previous.sh against a planted images.pin (PINS_ROOT) and a docker stub (CARRY_DOCKER). The v0.3.1
// release build failed because the script wrote <out>/<hex>/ while the Dockerfile copies /app/packages/web/dist from
// the named context: a local directory given as a build context is that stage's filesystem, path for path.

const HEX_A = "a".repeat(64);
const HEX_B = "b".repeat(64);
const REF = (hex: string): string => `ghcr.io/example/app:1.0.0@sha256:${hex}`;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A docker that pulls and creates anything, and `cp`s a planted dist; like docker, cp needs the target's parent. */
function stub(root: string, withAssets: boolean): string {
  const dist = join(root, "image-dist");
  mkdirSync(join(dist, withAssets ? "client/_a" : "client"), { recursive: true });
  if (withAssets) writeFileSync(join(dist, "client/_a/app.123.js"), "x");
  const bin = join(root, "docker");
  writeFileSync(
    bin,
    `#!/usr/bin/env bash
case "$1" in
  pull|rm) exit 0 ;;
  create) echo cid ;;
  cp) [ -d "$(dirname "$3")" ] || { echo "no such directory: $(dirname "$3")" >&2; exit 1; }; cp -R "${dist}" "$3" ;;
  *) exit 9 ;;
esac
`,
  );
  chmodSync(bin, 0o755);
  return bin;
}

function run(carry: readonly string[], withAssets = true): { code: number | null; out: string; stdout: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), "carry-previous-"));
  dirs.push(root);
  const pins = [`digest ${REF(HEX_A)}`, `database ${REF(HEX_A)}`, `api ${REF(HEX_A)}`, ...carry.map((h) => `carry ${REF(h)}`)].join("\n") + "\n";
  writeFileSync(join(root, "images.pin"), pins);
  const out = join(root, "out");
  const r = spawnSync("bash", ["scripts/carry-previous.sh", out], {
    env: { ...process.env, PINS_ROOT: root, CARRY_DOCKER: stub(root, withAssets) },
    encoding: "utf8",
  });
  return { code: r.status, out, stdout: r.stdout + r.stderr, root };
}

/** The path the Dockerfile copies from the stage `web-assets-previous`. */
function dockerfileSource(): string {
  const m = /^COPY --from=web-assets-previous (\S+) /mu.exec(readFileSync("Dockerfile", "utf8"));
  expect(m, "the Dockerfile copies from web-assets-previous").not.toBeNull();
  return m?.[1] ?? "";
}

describe("carry-previous.sh writes the build context the Dockerfile reads", () => {
  it("each carried image's dist sits at <out>/<the Dockerfile's source path>/<digest hex>/, nothing beside it", () => {
    const r = run([HEX_A, HEX_B]);
    expect(r.code, r.stdout).toBe(0);
    expect(r.stdout.trim(), "the WEB_ASSETS_PREVIOUS value: the references, space-separated").toBe(`${REF(HEX_A)} ${REF(HEX_B)}`);
    const source = join(r.out, dockerfileSource());
    expect(readdirSync(source).sort()).toEqual([HEX_A, HEX_B]);
    expect(readdirSync(join(source, HEX_A, "client/_a"))).toEqual(["app.123.js"]);
    expect(readdirSync(r.out), "the context's root holds only the stage's path").toEqual(["app"]);
  });

  it("the Dockerfile's default stage creates that same path", () => {
    const docker = readFileSync("Dockerfile", "utf8");
    expect(docker).toContain(`RUN mkdir -p ${dockerfileSource()} && touch ${dockerfileSource()}/NO-PREVIOUS-RELEASE`);
  });

  it("no carry pin: prints nothing and leaves the directory empty (the build uses the default stage)", () => {
    const r = run([]);
    expect(r.code, r.stdout).toBe(0);
    expect(r.stdout.trim()).toBe("");
    expect(readdirSync(r.out)).toEqual([]);
  });

  it("an image without client/_a refuses, exit 2", () => {
    const r = run([HEX_A], false);
    expect(r.code).toBe(2);
    expect(r.stdout).toContain(`${REF(HEX_A)} has no packages/web/dist/client/_a`);
  });
});
