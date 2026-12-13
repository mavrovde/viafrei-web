/**
 * `fetchTryIt` (#992) reads the call this process's example store holds (`lib/site-examples.ts`): a page's read never
 * fetches anything. The global fetch is a stub that counts; it must stay at zero.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchTryIt } from "../src/lib/try-it.js";
import { askAll, resetSiteExamples } from "../src/lib/site-examples.js";

afterEach(() => {
  vi.unstubAllGlobals();
  resetSiteExamples();
});

describe("fetchTryIt reads the store, never the network", () => {
  it("returns the held charging call, refuses one naming Tankerkönig, and fetches nothing", async () => {
    let fetched = 0;
    vi.stubGlobal("fetch", () => {
      fetched += 1;
      return Promise.reject(new Error("no network in a page read"));
    });
    const now = new Date("2026-12-02T12:00:00Z");
    const result = (text: string) => ({ content: [{ type: "text", text }], structuredContent: { asOf: "2026-12-02T11:58:00Z", place: "Leipzig", sites: [] }, _meta: { attribution: "Ladepunkte", sources: ["eco_movement"] } });
    const deps = (text: string) => ({ connect: () => Promise.resolve({ callTool: (name: string) => (name === "find_charging_station" ? Promise.resolve(result(text)) : Promise.reject(new Error("x"))), close: () => Promise.resolve() }), now: () => now.getTime() });
    await askAll(deps("3 Ladepunkte frei."));
    expect((await fetchTryIt({ now }))?.result).toEqual(result("3 Ladepunkte frei."));
    await askAll(deps("Preise laut Tankerkönig"));
    expect(await fetchTryIt({ now })).toBeNull();
    expect(fetched).toBe(0);
  });
});
