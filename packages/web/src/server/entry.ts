/**
 * The site shell's server entry (#1332): `astro.config.mjs` makes it the adapter's `serverEntrypoint`,
 * so `node packages/web/dist/server/entry.mjs` runs this file, bundled with the rest of the shell.
 *
 * It is @astrojs/node's own standalone entry plus one step. The started server gets the idle keep-alive
 * every HTTP server in this repository shares (`@viafrei/design/http-idle`: keepAliveTimeout 120 s,
 * headersTimeout 125 s). Node's 5 s default is shorter than the 90 s for which the proxy in front
 * (Traefik, then the landing's nginx) reuses an idle connection, so the first request after a pause met a
 * closing socket. The table of every hop is the infra's idle-timeout table.
 *
 * `./no-autostart.js` must stay the FIRST import: it stops the adapter's module from starting a server
 * on import, so the one server is the one started here. A caller's own ASTRO_NODE_AUTOSTART=disabled
 * (preview.js sets it) is kept, and then nothing starts.
 *
 * Before it starts, the environment is read once (`readEnv`, every setting of `lib/settings.ts` and its
 * cross-checks): a value it refuses stops the process with exit code 1 and the message, and nothing listens. The
 * pages read it per request too; without this a bad value would boot and every request would answer 500.
 * The same start refuses a server that would sign no card query (`lib/fragment-token.ts` `requireFragmentKeys`).
 *
 * With the argument `publish-assets` nothing listens: this release's browser files are put into the folder all
 * instances share (`publish-assets.ts`), and the process ends. The deployment runs that before the site.
 */
import { AUTOSTART_DISABLED_BY_CALLER } from "./no-autostart.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { options, startServer as startAdapterServer } from "@astrojs/node/server.js";
import { withIdleTimeouts, type IdleTimeouts } from "@viafrei/design/http-idle";
import { processEnv, type Env } from "../lib/process-env.js";
import { withAssetRule } from "./assets.js";

/** The argument that publishes the browser files instead of serving. */
const PUBLISH_ASSETS = "publish-assets";
/** This release's own browser files: `dist/client/_a`, beside the folder of the built entry. */
const OWN_ASSETS = join(dirname(fileURLToPath(import.meta.url)), "..", "client", "_a");

type Exit = (code: number) => void;
const exitProcess: Exit = (c) => process.exit(c);
function refuse(e: unknown, exit: Exit): void {
  console.error(`viafrei-web: refusing to start: ${e instanceof Error ? e.message : String(e)}`);
  exit(1);
}

type Server = ReturnType<typeof startAdapterServer>["server"]["server"];
/** What the start takes from the environment: the server's idle timeouts, and the folder shared with the other instances when there is one. */
type Start = { readonly timeouts: IdleTimeouts; readonly share: ((server: Server) => void) | null };

/**
 * The adapter's standalone server with the configured idle keep-alive, the files of the other releases (`shared-assets.ts`)
 * and the rule for browser files (`assets.ts`), which holds for both; what `entry.mjs` runs at start.
 */
export function startServer(start?: Start): ReturnType<typeof startAdapterServer> {
  const started = startAdapterServer();
  withIdleTimeouts(started.server.server, start?.timeouts);
  start?.share?.(started.server.server);
  withAssetRule(started.server.server);
  return started;
}

/**
 * The environment's settings checked before anything listens: what the server starts with when `readEnv` takes
 * them, else the message on stderr, `exit(1)` and null.
 * Imported here, not at the top, so a value the settings module itself refuses at import is caught the same way.
 */
export async function bootChecked(env: Env, exit: Exit = exitProcess): Promise<Start | null> {
  try {
    const [{ readEnv }, { readSettings }, { requireFragmentKeys }, { sharedAssets, withSharedAssets }] = await Promise.all([import("../lib/env.js"), import("../lib/settings.js"), import("../lib/fragment-token.js"), import("./shared-assets.js")]);
    readEnv(env);
    // viafrei-web#287: no key to sign the card queries with while the pages leave their cards to the browser
    requireFragmentKeys(env);
    const s = readSettings(env);
    const shared = await sharedAssets(env, OWN_ASSETS);
    return {
      timeouts: { keepAliveTimeoutMs: s.keepAliveTimeoutMs, headersTimeoutMs: s.headersTimeoutMs },
      share: shared === null ? null : (server) => { withSharedAssets(server, shared); },
    };
  } catch (e) {
    refuse(e, exit);
    return null;
  }
}

/** Publishes this release's browser files and ends the process, also while a folder that hangs still holds a read. */
async function publishAndExit(env: Env): Promise<void> {
  try {
    const { publishCommand } = await import("./publish-assets.js");
    await publishCommand(env, OWN_ASSETS);
  } catch (e) {
    refuse(e, exitProcess);
    return;
  }
  exitProcess(0);
}

// `options` is the adapter's virtual config module, which carries no type: read its one field as what it is.
// The adapter's own rule: start in standalone mode unless the caller disabled the autostart.
if (process.argv[2] === PUBLISH_ASSETS) {
  await publishAndExit(processEnv());
} else if ((options as { readonly mode?: unknown }).mode === "standalone" && !AUTOSTART_DISABLED_BY_CALLER) {
  const start = await bootChecked(processEnv());
  if (start !== null) startServer(start);
}

export { handler } from "@astrojs/node/server.js";
export { options };
