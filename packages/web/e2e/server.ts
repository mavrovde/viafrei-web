/** Boot the BUILT shell (`dist/server/entry.mjs`) on a loopback port with the given environment; refuse when there is no build. */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
/** The built entry; `WEB_E2E_ENTRY` points the suites at a build made elsewhere (a scratch outDir), and nothing else sets it. */
export const ENTRY = process.env["WEB_E2E_ENTRY"] ?? join(PKG, "dist", "server", "entry.mjs");

/**
 * The MCP endpoint a shell asks when its test names none: a closed loopback port, so a page's example answers are never
 * asked of the public server (a test's shell made production MCP traffic and printed its live credits, #449); a test
 * that wants answers starts `test/mcp-stub.ts` and passes its `WEB_MCP_URL`.
 */
const NO_MCP = "http://127.0.0.1:9/mcp";
/**
 * The boot warm-up's bound (`lib/sitemap-warm.ts`) at its smallest: many suites stand the shell before an API stub
 * that hangs or answers slowly on purpose, and the warm-up's reads of the sitemaps' lists would hold `/healthz` at 503
 * for the default 30 s, past the 10 s this waits. 3 s keeps the gate (a stub that answers is warmed in milliseconds)
 * inside the wait; a suite may still pass its own value.
 */
const WARM_READY_MS = "3000";
/**
 * The key a test's shell signs its card queries with (`WEB_FRAGMENT_KEY`, `lib/fragment-token.ts`, viafrei-web#287):
 * a fixed test value, named here so every suite's shell starts (the server refuses to start without one while the
 * cards are left to the browser) and a test can sign or check a query itself. A suite may pass its own.
 */
export const TEST_FRAGMENT_KEY = "7e57".repeat(16);

/**
 * The environment EVERY test or script shell starts with, in one place: a suite that spawns the built entry itself
 * (`csp.e2e.ts`, `preview-shots.ts`) takes it from here, so the next setting the server requires at start is added
 * once and no copy of this list can forget it (the CSP suite's own server had no `WEB_FRAGMENT_KEY` and all of its
 * 24 tests skipped on the 0.20.0 branch run). `env` overrides the defaults.
 */
export function shellEnv(port: number, env: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  return { ...process.env, HOST: "127.0.0.1", PORT: String(port), ASTRO_NODE_LOGGING: "disabled", GOOGLE_TAG: "", CLARITY_PROJECT_ID: "", CLARITY_ENABLED: "", WEB_MCP_URL: NO_MCP, WEB_SITEMAP_WARM_READY_MS: WARM_READY_MS, WEB_FRAGMENT_KEY: TEST_FRAGMENT_KEY, ...env };
}

export async function startShell(port: number, env: Readonly<Record<string, string>>): Promise<ChildProcess> {
  if (!existsSync(ENTRY)) throw new Error(`${ENTRY} is missing — run \`npm run web:build\` first; this suite refuses to pass on nothing`);
  // A server already on the port answers /healthz for us while our own child dies of EADDRINUSE: on
  // 2026-10-16 an orphaned shell from an earlier run, built before the stylesheet's hash changed, served the
  // Lighthouse gate pages with no CSS and the gate reported a11y 91 about a build it never loaded. Refuse.
  if (await answers(port)) throw new Error(`port ${port} is already in use by another process — stop it first; this suite will not judge a server it did not start`);
  const child = spawn(process.execPath, [ENTRY], { env: shellEnv(port, env), stdio: "ignore" });
  const until = Date.now() + 10_000;
  while (Date.now() < until) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/healthz`);
      // Answered — and by OUR child, which is still running (a child that exited could not have).
      if (r.ok && child.exitCode === null && child.signalCode === null) return child;
      if (child.exitCode !== null || child.signalCode !== null) break;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`the web server did not answer on ${port} within 10 s (exit ${String(child.exitCode)})`);
}

/** Does anything answer HTTP on the port already? */
async function answers(port: number): Promise<boolean> {
  try {
    await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(1_000) });
    return true;
  } catch {
    return false;
  }
}
