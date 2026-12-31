/**
 * #1332: the site shell's server gets the idle keep-alive every HTTP server here shares.
 *   1. astro.config.mjs hands the adapter `src/server/entry.ts` as its server entry, and changes
 *      nothing else of what @astrojs/node sets;
 *   2. entry.ts stops the adapter's own autostart FIRST, keeps a caller's own "disabled", then starts
 *      the adapter's server and applies `withIdleTimeouts` to it. The adapter module is replaced by a stub that returns a real http.Server.
 * The bundled build was probed by hand for the PR: a socket left idle for 7 s and then reused got a 200.
 * The pre-fix build closed it at 5 s.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HEADERS_TIMEOUT_MS, KEEP_ALIVE_TIMEOUT_MS } from "@viafrei/design/http-idle";
import { setLogSink } from "../src/lib/log.js";
import type * as SharedAssets from "../src/server/shared-assets.js";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");

const adapter = vi.hoisted(() => ({ mode: "standalone", started: [] as Server[], autostartAtImport: undefined as string | undefined }));
vi.mock("@astrojs/node/server.js", async () => {
  const { createServer: create } = await import("node:http");
  // What the adapter's module sees when it is evaluated: entry.ts's first import must have run already.
  adapter.autostartAtImport = process.env["ASTRO_NODE_AUTOSTART"];
  return {
    handler: () => undefined,
    options: { get mode() { return adapter.mode; } },
    startServer: () => {
      const server = create();
      adapter.started.push(server);
      return { server: { host: "127.0.0.1", port: 0, closed: () => Promise.resolve(), stop: () => Promise.resolve(), server }, done: Promise.resolve() };
    },
  };
});

afterEach(() => {
  adapter.started.length = 0;
});

describe("#1332: the shell's server entry", () => {
  it("is the adapter's serverEntrypoint, and the rest of the adapter is @astrojs/node's own", async () => {
    const { nodeWithIdleTimeouts, SERVER_ENTRY } = (await import(/* @vite-ignore */ new URL("../astro.config.mjs", import.meta.url).href)) as {
      nodeWithIdleTimeouts: (o: { mode: "standalone" }) => { name: string; hooks: Record<string, (p: unknown) => unknown> };
      SERVER_ENTRY: string;
    };
    const nodeMod = (await import("@astrojs/node")) as unknown as { default: (o: { mode: "standalone" }) => { name: string; hooks: Record<string, (p: unknown) => unknown> } };
    expect(SERVER_ENTRY).toBe(join(PKG, "src/server/entry.ts"));
    const seen = (integration: { hooks: Record<string, (p: unknown) => unknown> }): Record<string, unknown> => {
      let set: Record<string, unknown> = {};
      integration.hooks["astro:config:done"]!({ setAdapter: (a: Record<string, unknown>) => (set = a), config: { outDir: new URL("file:///tmp/") } });
      return set;
    };
    const ours = seen(nodeWithIdleTimeouts({ mode: "standalone" }));
    const theirs = seen(nodeMod.default({ mode: "standalone" }));
    expect(ours["serverEntrypoint"]).toBe(SERVER_ENTRY);
    expect({ ...ours, serverEntrypoint: theirs["serverEntrypoint"] }).toEqual(theirs);
    // and the config the build reads uses it
    expect(readFileSync(join(PKG, "astro.config.mjs"), "utf8")).toMatch(/^\s*adapter: nodeWithIdleTimeouts\(\{ mode: "standalone" \}\),$/m);
  });

  // a server starts with the key its card queries are signed with
  beforeEach(() => {
    vi.stubEnv("WEB_FRAGMENT_KEY", "0f".repeat(32));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("disables the adapter's autostart before the adapter module runs, starts ONE server, and gives it the shared timeouts", async () => {
    vi.resetModules();
    adapter.mode = "standalone";
    const before = process.env["ASTRO_NODE_AUTOSTART"];
    delete process.env["ASTRO_NODE_AUTOSTART"];
    try {
      await import("../src/server/entry.js");
      expect(adapter.autostartAtImport).toBe("disabled");
      expect(adapter.started).toHaveLength(1);
      const [s] = adapter.started;
      expect(s!.keepAliveTimeout).toBe(KEEP_ALIVE_TIMEOUT_MS);
      expect(s!.headersTimeout).toBe(HEADERS_TIMEOUT_MS);
      // Node's own defaults are what a server without the entry would carry
      const bare = createServer();
      expect(s!.keepAliveTimeout).toBeGreaterThan(bare.keepAliveTimeout);
    } finally {
      if (before === undefined) delete process.env["ASTRO_NODE_AUTOSTART"];
      else process.env["ASTRO_NODE_AUTOSTART"] = before;
    }
  });

  it("keeps a caller's own ASTRO_NODE_AUTOSTART=disabled (as preview.js sets it): nothing starts, startServer() still applies the timeouts", async () => {
    vi.resetModules();
    adapter.mode = "standalone";
    const before = process.env["ASTRO_NODE_AUTOSTART"];
    process.env["ASTRO_NODE_AUTOSTART"] = "disabled";
    try {
      const entry = (await import("../src/server/entry.js")) as { startServer: () => { server: { server: Server } } };
      expect(adapter.autostartAtImport).toBe("disabled");
      expect(adapter.started).toHaveLength(0);
      const s = entry.startServer().server.server;
      expect(adapter.started).toHaveLength(1);
      expect(s.keepAliveTimeout).toBe(KEEP_ALIVE_TIMEOUT_MS);
      expect(s.headersTimeout).toBe(HEADERS_TIMEOUT_MS);
    } finally {
      if (before === undefined) delete process.env["ASTRO_NODE_AUTOSTART"];
      else process.env["ASTRO_NODE_AUTOSTART"] = before;
    }
  });

  it("starts nothing in middleware mode, and startServer() still applies the timeouts", async () => {
    vi.resetModules();
    adapter.mode = "middleware";
    const entry = (await import("../src/server/entry.js")) as { startServer: () => { server: { server: Server } } };
    expect(adapter.started).toHaveLength(0);
    const s = entry.startServer().server.server;
    expect(s.keepAliveTimeout).toBe(KEEP_ALIVE_TIMEOUT_MS);
    expect(s.headersTimeout).toBe(HEADERS_TIMEOUT_MS);
    adapter.mode = "standalone";
  });

  it("refuses to start on a setting it cannot take: the message, exit code 1, nothing listens; a good one starts with the configured timeouts", async () => {
    const before = { ...process.env };
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      for (const bad of [{ WEB_BUSY_AFTER_MS: "40" }, { WEB_HEADERS_TIMEOUT_MS: "100000" }, { VIAFREI_API_URL: "not a url" }]) {
        vi.resetModules();
        adapter.mode = "standalone";
        delete process.env["ASTRO_NODE_AUTOSTART"];
        Object.assign(process.env, bad);
        // the settings module reads the environment when first imported; the entry catches that too
        await import("../src/server/entry.js");
        expect(adapter.started, JSON.stringify(bad)).toHaveLength(0);
        expect(exit).toHaveBeenLastCalledWith(1);
        expect(String(err.mock.lastCall?.[0])).toMatch(new RegExp(`^viafrei-web: refusing to start: ${Object.keys(bad)[0]!}`, "u"));
        for (const k of Object.keys(bad)) delete process.env[k];
      }
      vi.resetModules();
      exit.mockClear();
      delete process.env["ASTRO_NODE_AUTOSTART"];
      Object.assign(process.env, { WEB_KEEP_ALIVE_TIMEOUT_MS: "100000", WEB_HEADERS_TIMEOUT_MS: "110000" });
      await import("../src/server/entry.js");
      expect(exit).not.toHaveBeenCalled();
      expect(adapter.started).toHaveLength(1);
      expect([adapter.started[0]!.keepAliveTimeout, adapter.started[0]!.headersTimeout]).toEqual([100_000, 110_000]);
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k];
      Object.assign(process.env, before);
      exit.mockRestore();
      err.mockRestore();
    }
  });

  it("viafrei-web#287: with the cards left to the browser and no key to sign their queries, or a key of the wrong shape, nothing listens; with a key it starts", async () => {
    const before = { ...process.env };
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const key = "0f".repeat(32);
    try {
      for (const [bad, said] of [
        [{ WEB_FRAGMENT_KEY: "" }, /^viafrei-web: refusing to start: WEB_FRAGMENT_KEY must be set /u],
        [{ WEB_FRAGMENT_KEY: "nope" }, /^viafrei-web: refusing to start: WEB_FRAGMENT_KEY must be exactly 64 hex characters$/u],
        [{ WEB_FRAGMENT_KEY: key, WEB_FRAGMENT_PREVIOUS_KEY: key.slice(2) }, /^viafrei-web: refusing to start: WEB_FRAGMENT_PREVIOUS_KEY must be exactly 64 hex characters$/u],
      ] as const) {
        vi.resetModules();
        adapter.mode = "standalone";
        delete process.env["ASTRO_NODE_AUTOSTART"];
        delete process.env["WEB_FRAGMENT_PREVIOUS_KEY"];
        Object.assign(process.env, bad);
        await import("../src/server/entry.js");
        expect(adapter.started, JSON.stringify(Object.keys(bad))).toHaveLength(0);
        expect(exit).toHaveBeenLastCalledWith(1);
        expect(String(err.mock.lastCall?.[0])).toMatch(said);
        // the message names the variable, never a value
        expect(String(err.mock.lastCall?.[0])).not.toContain(key.slice(2));
      }
      for (const good of [{ WEB_FRAGMENT_KEY: key }]) {
        vi.resetModules();
        exit.mockClear();
        adapter.started.length = 0;
        delete process.env["ASTRO_NODE_AUTOSTART"];
        delete process.env["WEB_FRAGMENT_PREVIOUS_KEY"];
        Object.assign(process.env, good);
        await import("../src/server/entry.js");
        expect(exit).not.toHaveBeenCalled();
        expect(adapter.started).toHaveLength(1);
      }
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k];
      Object.assign(process.env, before);
      exit.mockRestore();
      err.mockRestore();
    }
  });

  it("shares the folder of the browser files when one is set: the names it has not got itself are read there", async () => {
    vi.resetModules();
    adapter.mode = "standalone";
    vi.stubEnv("ASTRO_NODE_AUTOSTART", undefined);
    vi.stubEnv("WEB_SHARED_ASSETS_DIR", "/shared");
    const { withSharedAssets } = await (vi.importActual("../src/server/shared-assets.js") as Promise<typeof SharedAssets>);
    const asked: string[] = [];
    const own: string[] = [];
    vi.doMock("../src/server/shared-assets.js", () => ({
      withSharedAssets,
      sharedAssets: (_: unknown, ownDir: string) => {
        own.push(ownDir);
        return Promise.resolve({ own: new Set(["own.js"]), read: (name: string) => (asked.push(name), Promise.resolve(Buffer.from("shared"))), retryAfterS: 1 });
      },
    }));
    try {
      await import("../src/server/entry.js");
      expect(own).toEqual([join(PKG, "src/client/_a")]); // in the build: dist/client/_a beside dist/server
      const [server] = adapter.started;
      await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
      const r = await fetch(`http://127.0.0.1:${String((server!.address() as AddressInfo).port)}/_a/other.js`);
      // the rule for browser files holds for these too
      expect([await r.text(), r.headers.get("cache-control"), asked]).toEqual(["shared", "public, max-age=31536000, immutable", ["other.js"]]);
      await new Promise((r2) => server!.close(r2));
    } finally {
      vi.doUnmock("../src/server/shared-assets.js");
    }
  });

  it("with `publish-assets` it serves nothing: it ends well whatever the folder is, and with 1 for a setting it cannot take", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const restore = setLogSink(() => undefined);
    const argv = process.argv;
    process.argv = [argv[0]!, "entry.mjs", "publish-assets", "work"];
    try {
      adapter.mode = "standalone";
      for (const [dir, code] of [["", 0], ["/dev/null/shared", 0], ["shared", 1]] as const) {
        vi.resetModules();
        exit.mockClear();
        vi.stubEnv("ASTRO_NODE_AUTOSTART", undefined);
        vi.stubEnv("WEB_SHARED_ASSETS_DIR", dir);
        await import("../src/server/entry.js");
        expect(exit.mock.calls, dir).toEqual([[code]]);
        expect(adapter.started).toHaveLength(0);
      }
      expect(String(err.mock.lastCall?.[0])).toMatch(/^viafrei-web: refusing to start: WEB_SHARED_ASSETS_DIR must be/u);
    } finally {
      process.argv = argv;
      restore();
      exit.mockRestore();
      err.mockRestore();
    }
  });
});
