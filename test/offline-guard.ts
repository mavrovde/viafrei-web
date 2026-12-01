/**
 * The offline test guard: no test reaches the network (viafrei-web#53). The suite's own copy, carried from the
 * main app's ingest package (`platform/offline.ts`), so this repository's gates and unit suite run with no read
 * from the main app's image.
 *
 * One door: `net.Socket.prototype.connect`. `node:http(s)`, `tls` and the global `fetch` (Node's bundled undici
 * connects through `net`) all end in it, so a host outside the allow-list is refused BEFORE a DNS query or a
 * packet, and the error names the host and the port. The main app's copy also replaced undici's global
 * dispatcher; that door refused the same connections one layer earlier and needs the `undici` package, which
 * this repository does not depend on. `test/offline-guard.test.ts` shows `fetch`, `node:http` and `net.connect`
 * refused through this one door.
 *
 * The allow-list is this machine and the reserved `.test` TLD (RFC 6761: it never resolves to a real service).
 * The site reads no database (scripts/check_web_boundary.sh), so no database host is allowed, unlike the main
 * app's copy. The edge of the guard is the process: a child process walks past it.
 */
import net from "node:net";

const LOOPBACK = ["localhost", "127.0.0.1", "::1"] as const;

/** Lower-cased, IPv6 brackets and the root dot removed, so `[::1]` === `::1`. */
export function normaliseHost(host: string): string {
  let h = host.trim().toLowerCase();
  if (h.startsWith("[") && h.endsWith("]")) h = h.slice(1, -1);
  if (h.endsWith(".") && h.length > 1) h = h.slice(0, -1);
  return h;
}

/** Exact loopback match, or anything under the reserved `.test` TLD. An empty host is a path: no network. */
export function isAllowedHost(host: string): boolean {
  const h = normaliseHost(host);
  if (h === "") return true;
  return (LOOPBACK as readonly string[]).includes(h) || h === "test" || h.endsWith(".test");
}

/** What a blocked connection says: the host, the port, and the way out. */
export class OfflineTestError extends Error {
  constructor(readonly host: string, readonly port: number | string) {
    super(
      `offline test guard: blocked a connection to ${host}:${String(port)}. ` +
        "Tests never reach the network: inject a fetch stub or read a recorded fixture. " +
        "A genuinely local target belongs in the allow-list in test/offline-guard.ts.",
    );
    this.name = "OfflineTestError";
  }
}

/**
 * The host and port of a `net.Socket.prototype.connect` call, from its shapes: `(options)`, `(port[, host])`,
 * `(path)`, and the one array `net.connect(...)` hands down after normalising its own arguments. `undefined`:
 * an IPC path, nothing to check. A missing host defaults the way Node defaults it, to localhost.
 */
export function connectTarget(args: readonly unknown[]): { host: string; port: number | string } | undefined {
  const first = args[0];
  if (Array.isArray(first)) return connectTarget(first as readonly unknown[]);
  if (typeof first === "object" && first !== null) {
    const o = first as { host?: unknown; port?: unknown; path?: unknown };
    if (typeof o.path === "string") return undefined;
    const host = typeof o.host === "string" ? o.host : "localhost";
    const port = typeof o.port === "number" || typeof o.port === "string" ? o.port : "";
    return { host, port };
  }
  if (typeof first === "number") return { host: typeof args[1] === "string" ? args[1] : "localhost", port: first };
  return undefined;
}

let installed = false;

/** Whether the door is shut in THIS process: a test that aims at a live host asserts it first. */
export function offlineGuardInstalled(): boolean {
  return installed;
}

/** Shut the door. Idempotent: vitest runs the setup file once per test file per worker. */
export function installOfflineGuard(): void {
  if (installed) return;
  type RawConnect = (this: net.Socket, ...args: unknown[]) => net.Socket;
  const descriptor = Object.getOwnPropertyDescriptor(net.Socket.prototype, "connect");
  const original = descriptor?.value as RawConnect | undefined;
  if (original === undefined) throw new Error("offline test guard: net.Socket.prototype.connect is missing; refusing to run the suite unguarded");
  const guarded = function (this: net.Socket, ...args: unknown[]): net.Socket {
    const target = connectTarget(args);
    if (target !== undefined && !isAllowedHost(target.host)) throw new OfflineTestError(target.host, target.port);
    return original.apply(this, args);
  } as unknown as typeof net.Socket.prototype.connect;
  net.Socket.prototype.connect = guarded;
  installed = true;
}
