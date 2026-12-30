import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The v0.3.1 release build failed because the script wrote <out>/<hex>/ while the Dockerfile copies /app/packages/web/dist
// from the named context: a local directory given as a build context is that stage's filesystem, path for path. What the
// script finds, carries and refuses is `scripts/carry-previous.test.sh`.
describe("carry-previous.sh writes the build context the Dockerfile reads", () => {
  const docker = readFileSync("Dockerfile", "utf8");
  const source = /^COPY --from=web-assets-previous (\S+) /mu.exec(docker)?.[1] ?? "none";

  it("each carried image's dist sits at <out>/<the Dockerfile's source path>/<digest hex>/", () => {
    const script = readFileSync("scripts/carry-previous.sh", "utf8");
    expect(script).toContain(`DIST="$OUT${source}"`);
    expect(script).toContain(`"$DOCKER" cp "$cid:${source}" "$DIST/$hex"`);
  });

  it("the Dockerfile's default stage creates that same path", () => {
    expect(docker).toContain(`RUN mkdir -p ${source} && touch ${source}/NO-PREVIOUS-RELEASE`);
  });
});
