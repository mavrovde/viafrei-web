/**
 * The unit suite's setup file (vitest.config.ts `setupFiles`): it runs inside every test file's runtime and
 * shuts the network door before the first test (test/offline-guard.ts, viafrei-web#53).
 */
import { installOfflineGuard } from "./offline-guard.js";

installOfflineGuard();
