/**
 * Security review of 0.12.15: `/fragment/sid` read the whole body with `req.text()` before the size
 * check — an unauthenticated memory DoS. The body is now read to its cap and no further (`lib/capped-body.ts`): a
 * declared length past the cap is refused before any read, a streamed body (whatever its header claims, or with none)
 * is cancelled at the first byte past the cap, and only a body within it is parsed.
 */
import { describe, expect, it } from "vitest";
import { cappedBody } from "../src/lib/capped-body.js";
import { SID_ROUTE, sidRoute } from "../src/lib/sid.js";
import { SETTINGS } from "../src/lib/settings.js";
import { createApiCache } from "../src/api/cache.js";

const enc = new TextEncoder();

/** A body streamed in chunks of `chunk` bytes, `total` in all; it records how many bytes were pulled and whether it was cancelled. */
function streamed(total: number, chunk = 64): { body: ReadableStream<Uint8Array>; pulled: () => number; cancelled: () => boolean } {
  let sent = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent >= total) return c.close();
      const n = Math.min(chunk, total - sent);
      sent += n;
      c.enqueue(enc.encode("x".repeat(n)));
    },
    cancel() {
      cancelled = true;
    },
  }, { highWaterMark: 0 });
  return { body, pulled: () => sent, cancelled: () => cancelled };
}
const req = (body: BodyInit | null, headers: Record<string, string> = {}): Request =>
  new Request("http://shell/x", { method: "POST", headers, body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit);

describe("a body read to its cap and no further", () => {
  it("a declared length past the cap is refused before any byte is read", async () => {
    const s = streamed(10_000);
    expect(await cappedBody(req(s.body, { "content-length": "10000" }), 512)).toEqual({ kind: "over" });
    expect(s.pulled()).toBe(0);
  });

  it("a stream past the cap is cancelled at the first byte past it, whatever its header claimed, or with none", async () => {
    for (const h of [{ "content-length": "10" }, {}]) {
      const s = streamed(1_000_000);
      expect(await cappedBody(req(s.body, h), 512), JSON.stringify(h)).toEqual({ kind: "over" });
      expect(s.cancelled(), JSON.stringify(h)).toBe(true);
      // read no further than the chunk that crossed the cap
      expect(s.pulled(), JSON.stringify(h)).toBeLessThanOrEqual(512 + 64);
    }
  });

  it("exactly at the cap is read whole; one byte past it is over", async () => {
    expect(await cappedBody(req("x".repeat(512)), 512)).toEqual({ kind: "ok", text: "x".repeat(512) });
    expect(await cappedBody(req("x".repeat(513)), 512)).toEqual({ kind: "over" });
    const s = streamed(512, 100);
    expect(await cappedBody(req(s.body), 512)).toEqual({ kind: "ok", text: "x".repeat(512) });
    expect(await cappedBody(req(null, { "content-length": "512" }), 512)).toEqual({ kind: "ok", text: "" });
  });

  it("counts bytes, not characters", async () => {
    // 200 two-byte letters: 400 bytes, 200 characters
    expect(await cappedBody(req("ä".repeat(200)), 399)).toEqual({ kind: "over" });
    expect(await cappedBody(req("ä".repeat(200)), 400)).toEqual({ kind: "ok", text: "ä".repeat(200) });
  });

  it("a stream that fails is failed, not over", async () => {
    const body = new ReadableStream<Uint8Array>({ pull: (c) => c.error(new Error("reset")) });
    expect(await cappedBody(req(body), 512)).toEqual({ kind: "failed" });
  });
});

describe("/fragment/sid reads its body to the cap", () => {
  const cache = createApiCache({ baseUrl: "http://api.test", fetchImpl: () => Promise.reject(new Error("no API in this test")), env: {} });
  const sid = (body: BodyInit, headers: Record<string, string> = {}): Promise<Response> => sidRoute(new Request(`https://viafrei.de${SID_ROUTE}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit), { cache, timeoutMs: 100 });

  it("a stream past the cap is refused (400) and cancelled; a declared length past it is refused before any read", async () => {
    const s = streamed(1_000_000);
    expect((await sid(s.body)).status).toBe(400);
    expect(s.cancelled()).toBe(true);
    const d = streamed(100_000);
    expect((await sid(d.body, { "content-length": String(SETTINGS.sidMaxBodyBytes + 1) })).status).toBe(400);
    expect(d.pulled()).toBe(0);
  });
});
