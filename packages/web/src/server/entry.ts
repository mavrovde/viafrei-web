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
 */
import { AUTOSTART_DISABLED_BY_CALLER } from "./no-autostart.js";
import { options, startServer as startAdapterServer } from "@astrojs/node/server.js";
import { withIdleTimeouts, type IdleTimeouts } from "@viafrei/design/http-idle";
import { processEnv, type Env } from "../lib/process-env.js";
import { askPeers, builtAssets, peersHostOf, withAssets, type Peers } from "./assets.js";
import { fileURLToPath } from "node:url";
import type { RequestListener, Server } from "node:http";

/** The browser files answered by `assets.ts` before the adapter sees the request. */
function assetsFirst(server: Server, peers: Peers): void {
  const listeners = server.listeners("request") as RequestListener[];
  server.removeAllListeners("request");
  const own: RequestListener = (req, res) => {
    for (const l of listeners) l.call(server, req, res);
  };
  server.on("request", withAssets(own, builtAssets(fileURLToPath(import.meta.url)), askPeers(peers)));
}

/** The adapter's standalone server with the configured idle keep-alive; what `entry.mjs` runs at start. */
export function startServer(timeouts?: IdleTimeouts, peers?: Peers): ReturnType<typeof startAdapterServer> {
  const started = startAdapterServer();
  withIdleTimeouts(started.server.server, timeouts);
  if (peers !== undefined) assetsFirst(started.server.server as Server, peers);
  return started;
}

/**
 * The environment's settings checked before anything listens: the server's idle timeouts when `readEnv` takes
 * them (`WEB_KEEP_ALIVE_TIMEOUT_MS`, `WEB_HEADERS_TIMEOUT_MS`), else the message on stderr, `exit(1)` and null; and where the other instances are (`WEB_PEERS_HOST`).
 * Imported here, not at the top, so a value the settings module itself refuses at import is caught the same way.
 */
export async function bootChecked(env: Env, exit: (code: number) => void = (c) => process.exit(c)): Promise<(IdleTimeouts & { readonly peers: Peers }) | null> {
  try {
    const [{ readEnv }, { readSettings }, { requireFragmentKeys }] = await Promise.all([import("../lib/env.js"), import("../lib/settings.js"), import("../lib/fragment-token.js")]);
    readEnv(env);
    // viafrei-web#287: no key to sign the card queries with while the pages leave their cards to the browser
    requireFragmentKeys(env);
    const s = readSettings(env);
    // every instance listens on the same port, the adapter's own rule for it
    const port = Number((env["PORT"] ?? "") || ((options as { readonly port?: unknown }).port ?? 8080));
    const peers = { host: peersHostOf(env), port, timeoutMs: s.peersTimeoutMs, asksMax: s.peersAsksMax };
    return { keepAliveTimeoutMs: s.keepAliveTimeoutMs, headersTimeoutMs: s.headersTimeoutMs, peers };
  } catch (e) {
    console.error(`viafrei-web: refusing to start: ${e instanceof Error ? e.message : String(e)}`);
    exit(1);
    return null;
  }
}

// `options` is the adapter's virtual config module, which carries no type: read its one field as what it is.
// The adapter's own rule: start in standalone mode unless the caller disabled the autostart.
if ((options as { readonly mode?: unknown }).mode === "standalone" && !AUTOSTART_DISABLED_BY_CALLER) {
  const boot = await bootChecked(processEnv());
  if (boot !== null) startServer(boot, boot.peers);
}

export { handler } from "@astrojs/node/server.js";
export { options };
