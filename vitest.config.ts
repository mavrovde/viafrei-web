import { defineConfig } from "vitest/config";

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
      "packages/web/test/place-asks.test.ts", // packages/digest/src/server/site-examples.fixture.json
    ],
    // the API mock on loopback for a page rendered as the site renders it (the site reads viafrei-api alone)
    setupFiles: ["./test/offline-setup.ts", "./packages/web/test/api-env-setup.ts"],
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // This repository's own code only: the pinned viafrei-app under .pinned/ is private compiled code,
    // and a coverage report is uploaded (an artifact, the SonarCloud analysis) from a public repository.
    // `include` names what sonar.sources names (packages, scripts): a source the report leaves out is
    // read by SonarCloud as never run, however well its tests cover it (scripts/check_backends.ts, #51).
    // Only the script and module files there: a shell script, a page template, a table or a note is no module
    // V8 counts, and named here it was only parsed as one, failed, and was left out with an error per file.
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      reportsDirectory: "coverage",
      include: ["packages/**/*.{ts,mts,cts,js,mjs,cjs}", "scripts/**/*.{ts,mts,cts,js,mjs,cjs}"],
      // a test's goldens and a fixture folder's NOTICE are data, not sources: read as code they only fail to parse
      exclude: [".pinned/**", "**/node_modules/**", "**/dist/**", "**/build/**", "**/*.test.ts", "**/*.e2e.ts", "**/__golden__/**", "**/fixtures/**/NOTICE"],
    },
  },
});
