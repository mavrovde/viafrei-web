import { defineConfig } from "vitest/config";
import { TimedSequencer } from "./e2e/timed-sequencer.js";

/**
 * The browser-level spikes (#376 S2, S3) run against the BUILT server, so they
 * live outside the root suite's `*.test.ts` glob as `*.e2e.ts` and are run by
 * `npm run web:test`, which builds first. Same offline guard as every other
 * test process, this repository's own (`test/offline-guard.ts`, viafrei-web#53):
 * the browser's requests are answered by Playwright's router, never by the
 * network. The harness reaches only servers it starts on loopback.
 */
export default defineConfig({
  test: {
    include: ["packages/web/e2e/**/*.e2e.ts"],
    environment: "node",
    setupFiles: ["./test/offline-setup.ts", "./packages/web/e2e/person-agent-setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    // `--shard k/n` cut by each file's measured seconds (e2e/shard-plan.ts), not by the hash of its path
    sequence: { sequencer: TimedSequencer },
  },
});
