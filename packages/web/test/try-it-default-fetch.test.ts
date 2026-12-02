/**
 * `fetchTryIt` without a `fetchImpl` (#992): the page's own read goes through `digestFetch`, i.e. the global fetch,
 * to the digest's example-call route, with only an `accept` header and a deadline. The global fetch is a stub here;
 * nothing leaves the process.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { TRY_IT_PATH, fetchTryIt } from "../src/lib/try-it.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchTryIt's default fetch", () => {
  it("asks the digest's example-call URL through the global fetch, accept JSON and a deadline, and returns the call", async () => {
    const now = new Date("2026-12-02T12:00:00Z");
    const call = { tool: "find_charging_station", args: { place: "Köln" }, askedAt: "2026-12-02T11:58:00Z", result: { content: [{ type: "text", text: "3 Ladepunkte frei." }] } };
    const asked: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      asked.push({ url: String(url), init });
      return Promise.resolve(new Response(JSON.stringify({ call }), { status: 200, headers: { "content-type": "application/json" } }));
    });
    expect(await fetchTryIt({ baseUrl: "http://digest:8791", timeoutMs: 500, now })).toEqual(call);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.url).toBe(`http://digest:8791${TRY_IT_PATH}`);
    expect(asked[0]!.url).toBe("http://digest:8791/internal/examples/call?key=charging");
    expect(new Headers(asked[0]!.init.headers).get("accept")).toBe("application/json");
    expect([...new Headers(asked[0]!.init.headers).keys()]).toEqual(["accept"]);
    expect(asked[0]!.init.signal).toBeInstanceOf(AbortSignal);
  });
});
