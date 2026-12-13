/**
 * The API stand-in on loopback (`api-mock-server.ts`) closes every connection with its answer, so its client pools
 * none. Its client is the site's fetch in the same process, whose idle expiry of a pooled connection runs on the test's
 * held clock in a page test (`vi.useFakeTimers`) and then never fires: a connection the stand-in closed on its own idle
 * time was kept, reused and reset (ECONNRESET), the read failed and the page answered degraded (the B 52 case of
 * `road-page-render-1027.test.ts`, in CI only).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "node:net";
import { startApiMockServer, type ApiMockServer } from "./api-mock-server.js";

let api: ApiMockServer | undefined;
beforeAll(async () => {
  api = await startApiMockServer();
});
afterAll(async () => {
  await api?.close();
});

describe("the API stand-in's connections", () => {
  it("answers with connection: close and ends the connection, though the request asked to keep it alive", async () => {
    const { port } = new URL(api!.url);
    const sock = connect(Number(port), "127.0.0.1");
    let got = "";
    sock.on("data", (b: Buffer) => {
      got += b.toString("latin1");
    });
    const ended = new Promise<boolean>((resolve) => {
      sock.once("end", () => resolve(true));
      // a connection kept alive is not ended by the stand-in within this time (Node's keep-alive is 5 s)
      sock.setTimeout(2_000, () => resolve(false));
    });
    sock.write("GET /v1/health HTTP/1.1\r\nhost: 127.0.0.1\r\nconnection: keep-alive\r\n\r\n");
    try {
      expect(await ended).toBe(true);
      const head = got.slice(0, got.indexOf("\r\n\r\n")).toLowerCase();
      expect(head).toMatch(/^http\/1\.1 \d{3} /u);
      expect(head.split("\r\n")).toContain("connection: close");
    } finally {
      sock.destroy();
    }
  });
});
