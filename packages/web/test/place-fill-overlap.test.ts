/**
 * The place fill under a slow API (`scripts/latency.ts`: a 1.9 s API, the fill within 2.5 s): a point's cards were
 * asked only after its description (`/v1/location`) had answered, two API round trips one after the other (3.9 s on
 * the 0.12.1 release run). The point is known before it is described, so its own cards are asked beside the
 * description, the description on the page's own lane; only the Gemeinde's cards (its neighbours, its zone) wait for
 * its name, within what is left of the one deadline.
 */
import { describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { placeRoute } from "../src/lib/fragment-route.js";
import { API_BASE, RELEASE_A, createApiMock } from "./api-mock.js";
import { locationWith } from "./place-api-fake.js";

const SCRIPT = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const DELAY_MS = 150;

/** The mock API answering every read after `DELAY_MS`, with each read's start and end in the order they happened. */
function slowApi(): { readonly events: string[]; readonly api: { readonly cache: ReturnType<typeof createApiCache>; readonly timeoutMs: number } } {
  const mock = createApiMock({ offered: RELEASE_A, fields: "all", respond: { describeLocation: () => ({ status: 200, body: locationWith({ name: "Köln", slug: "koeln", code: "05315000", inside: true }) }) } });
  const events: string[] = [];
  const fetchImpl: typeof mock.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    events.push(`start ${path}`);
    await new Promise((r) => setTimeout(r, DELAY_MS));
    const res = await mock.fetch(input, init);
    events.push(`end ${path}`);
    return res;
  };
  return { events, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} }), timeoutMs: 2_000 } };
}

const fill = (api: ReturnType<typeof slowApi>["api"]): Promise<Response> =>
  placeRoute(new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json", ...SCRIPT }, body: JSON.stringify({ at: "pt:50.94,6.9575", lang: "de", how: "fill" }) }), { timeoutMs: 2_000, refreshFetch: () => Promise.reject(new Error("no refresh here")) }, api);

describe("the place fill reads a point's cards beside its description", () => {
  it("the description is asked first, and the point's own cards start before it has answered", async () => {
    const { events, api } = slowApi();
    const r = await fill(api);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('id="place-cards"');
    const at = (e: string): number => events.indexOf(e);
    expect(at("start /v1/location")).toBe(0);
    const described = at("end /v1/location");
    expect(described).toBeGreaterThan(0);
    for (const card of ["/v1/road-conditions", "/v1/weather-risk"]) {
      expect(at(`start ${card}`), card).toBeGreaterThan(0);
      expect(at(`start ${card}`), card).toBeLessThan(described);
    }
  });

  it("only the Gemeinde's own cards wait for its name", async () => {
    const { events, api } = slowApi();
    expect((await fill(api)).status).toBe(200);
    const described = events.indexOf("end /v1/location");
    const neighbours = events.findIndex((e) => e.startsWith("start /v1/places/koeln/neighbours"));
    expect(neighbours).toBeGreaterThan(described);
  });
});
