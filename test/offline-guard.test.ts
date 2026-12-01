/**
 * The offline guard is in force in this suite and refuses every way out of the process but loopback
 * (viafrei-web#53). The addresses aimed at are under the reserved `.invalid` TLD or documentation ranges
 * (RFC 6761, RFC 5737): even an unguarded process would reach no real service.
 */
import http from "node:http";
import net from "node:net";
import { describe, expect, it } from "vitest";
import { OfflineTestError, connectTarget, isAllowedHost, normaliseHost, offlineGuardInstalled } from "./offline-guard.js";

describe("the offline guard", () => {
  it("is installed by the suite's setup file (vitest.config.ts), not by this test", () => {
    expect(offlineGuardInstalled()).toBe(true);
  });

  it("refuses net.connect to a non-local host, naming host and port", () => {
    expect(offlineGuardInstalled()).toBe(true);
    let err: unknown;
    try {
      net.connect({ host: "blocked.invalid", port: 443 });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(OfflineTestError);
    expect(String(err)).toContain("blocked.invalid:443");
  });

  it("refuses node:http to a non-local host", () => {
    expect(offlineGuardInstalled()).toBe(true);
    expect(() => http.get("http://192.0.2.1:8080/x")).toThrow(/offline test guard: blocked a connection to 192\.0\.2\.1:8080/u);
  });

  it("refuses the global fetch to a non-local host (its connector ends in net)", async () => {
    expect(offlineGuardInstalled()).toBe(true);
    const r = await fetch("http://blocked.invalid:8080/x").then(() => "reached", (e: unknown) => e);
    expect(r).toBeInstanceOf(Error);
    const cause = (r as { cause?: unknown }).cause;
    expect(cause).toBeInstanceOf(OfflineTestError);
  });

  it("lets loopback through: a server on 127.0.0.1 answers", async () => {
    const server = http.createServer((_q, s) => { s.end("ok"); });
    await new Promise<void>((done) => { server.listen(0, "127.0.0.1", done); });
    try {
      const { port } = server.address() as net.AddressInfo;
      expect(await (await fetch(`http://127.0.0.1:${String(port)}/`)).text()).toBe("ok");
    } finally {
      await new Promise((done) => { server.close(done); });
    }
  });

  it("allows exactly loopback and the .test TLD", () => {
    for (const h of ["localhost", "127.0.0.1", "::1", "[::1]", "LOCALHOST.", "api.test", "test", ""]) expect(isAllowedHost(h), h).toBe(true);
    for (const h of ["viafrei.de", "api", "digest", "10.0.0.1", "test.example", "localhost.example"]) expect(isAllowedHost(h), h).toBe(false);
    expect(normaliseHost(" [::1] ")).toBe("::1");
  });

  it("reads every connect call shape", () => {
    expect(connectTarget([{ host: "a.test", port: 1 }])).toEqual({ host: "a.test", port: 1 });
    expect(connectTarget([[{ host: "b.invalid", port: "2" }, () => undefined]])).toEqual({ host: "b.invalid", port: "2" });
    expect(connectTarget([3, "c.invalid"])).toEqual({ host: "c.invalid", port: 3 });
    expect(connectTarget([4])).toEqual({ host: "localhost", port: 4 });
    expect(connectTarget([{ port: 5 }])).toEqual({ host: "localhost", port: 5 });
    expect(connectTarget(["/tmp/sock"])).toBeUndefined();
    expect(connectTarget([{ path: "/tmp/sock" }])).toBeUndefined();
  });
});
