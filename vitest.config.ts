import { defineConfig } from "vitest/config";
import { UnitSequencer } from "./test/unit-sequencer.js";

/**
 * The unit suite of the site shell and the design building blocks (viafrei-web#2;
 * viafrei's root `vitest.config.ts` "unit" project, scoped to the two packages
 * that moved).
 *
 * "Never a live provider call in tests/CI" is enforced, not merely intended: the
 * offline guard runs inside every test file and fails any socket to a host
 * outside the allow-list. It is this repository's own copy (`test/offline-guard.ts`,
 * viafrei-web#53), so the gates and the unit suite load nothing from the main app
 * for it.
 *
 * `test/` is the release tooling's suite, mirrored from viafrei-database
 * (ci-gate, approve-release-runs, ghcr-not-released, zap-verdict, workflows).
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["packages/**/*.test.ts", "test/**/*.test.ts"],
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      // cross-repo (viafrei-web#2, docs/moved-from-viafrei.md): whole files whose other side is a RECORDED
      // fixture of viafrei's — provider payloads and real local answers, which do not travel into this
      // repository (it is to be public, and the payloads' terms are viafrei's) — so they are not run here.
      // place-asks.test.ts also reads cards/parking/html.ts and presentation/place-tiles.ts through appSource
      // (test/app-source.ts), which test/fixtures/app-facts.json does not record: re-enabled, it throws "no facts
      // recorded" until both are added to the fixture (#53).
      "packages/web/test/place-asks.test.ts", // packages/digest/src/server/site-examples.fixture.json
    ],
    // the API mock on loopback for a page rendered as the site renders it (the site reads viafrei-api alone)
    setupFiles: ["./test/offline-setup.ts", "./packages/web/test/api-env-setup.ts"],
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // `--shard k/n` cut by each file's measured seconds, not by the hash of its path (ci.yml's four unit jobs)
    sequence: { sequencer: UnitSequencer },
    // This repository's own code only: the pinned viafrei-app under .pinned/ is private compiled code,
    // and a coverage report is uploaded (an artifact, the SonarCloud analysis) from a public repository.
    // `include` names what sonar.sources names (packages, scripts): a source the report leaves out is
    // read by SonarCloud as never run, however well its tests cover it (scripts/check_backends.ts, #51).
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      reportsDirectory: "coverage",
      include: ["packages/**", "scripts/**"],
      // a test's goldens and a fixture folder's NOTICE are data, not sources: read as code they only fail to parse.
      // So is every file there that is no script or module (a shell script, a page template, a table, a note, an
      // image): V8 counts none of them, and each one only failed to parse and was left out with an error
      exclude: [".pinned/**", "**/node_modules/**", "**/dist/**", "**/build/**", "**/*.test.ts", "**/*.e2e.ts", "**/__golden__/**", "**/fixtures/**/NOTICE", "**/*.{sh,astro,svelte,md,txt,tsv,csv,json,html,css,svg,png,webp,ico,allow,map,tsbuildinfo,go,mod,sum}", "**/.gitignore"],
    },
  },
});
