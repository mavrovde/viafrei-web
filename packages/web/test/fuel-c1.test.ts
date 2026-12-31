/**
 * #981 C1 (data-steward ruling 2026-10-24): no Tankerkönig ask from a DOCUMENT
 * render. A client sending a browser's user agent, forged `Sec-Fetch-Mode:
 * navigate` / `Sec-Fetch-Dest: document` and a bare google referer walked the
 * place pages and every GET became a `list.php` (491 site discoveries over 419
 * Gemeinde centres in 3.2 days). Here: that request, through every document
 * path (a place page, the home's IP rung), makes ZERO refresh calls — even
 * with a refresh handed to the path, and with `fetch` itself watched — while
 * the page a person gets carries the fuel card deferred (#1065: its frame, no
 * price), whose own fragment `/fragment/place-fuel` — asked by the page's
 * script when the card is in view — asks once and brings the fresh prices.
 * A crawler, a cross-site fragment and `how: "held"` ask nothing. The refresh, the API (its mock) and the fuel card's
 * fragment source are stubs; nothing here can reach a provider.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeRoute } from "../src/lib/fragment-route.js";
import { placeFuelRefused } from "../src/blocks/place-fuel.js";
import { placeFuelApiRoute } from "../src/blocks/place-fuel-route.js";
import { HELD, type PostLike } from "../src/lib/fuel-refresh.js";
import { placeFirstRender } from "../src/lib/place-first.js";
import { resolvePlacePage } from "../src/lib/place-page.js";
import { homePlace } from "../src/location/server.js";
import type { GeoIp } from "../src/location/geoip.js";
import { API, apiAnswer } from "./refresh-api.js";
import { catalogueOf, placeApi } from "./place-api-fake.js";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
/** The walk's request, as the ruling read it off the landing log: a browser's headers, forged, and no script ever run. */
const FORGED = { "user-agent": CHROME, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "sec-fetch-site": "cross-site", "sec-fetch-user": "?1", referer: "https://www.google.com/", accept: "text/html" };
const headers = (h: Record<string, string>) => new Headers(h);

/** The MCP stub: every refresh it is asked, and the answer `state`. */
function mcp(state = "refreshed") {
  const asked: string[] = [];
  const f: PostLike = (url, init) => {
    asked.push(`${url} ${init.body}`);
    return Promise.resolve(apiAnswer(init, { state, settledAt: 1_760_270_000_000 }));
  };
  return { asked, f };
}

/** The place reads over the API mock: Alsdorf in the catalogue, its overview and cards the recorded ones. */
const alsdorf = () => placeApi({ gemeinde: { name: "Alsdorf", slug: "alsdorf", code: "05334002", inside: true }, respond: { listCatalogue: catalogueOf([["alsdorf", "Alsdorf", "05334002"]]) } });
/** The refresh handed to a document path ANYWAY — its options have no such field (#981 C1); a render that used one is caught. */
const withRefresh = (m: ReturnType<typeof mcp>, cache = alsdorf().cache) => ({ api: cache, index: cache, timeoutMs: 1_000, refreshUrl: API, refreshFetch: m.f });
const refreshes = (): string[] => globalCalls.filter((u) => u.includes("/refresh"));

/** Every `fetch` of the process is watched too: `askRefresh` falls back to it when no fetch is injected. */
let globalCalls: string[] = [];
beforeEach(() => {
  globalCalls = [];
  vi.stubGlobal("fetch", (url: string | URL) => {
    globalCalls.push(String(url));
    return Promise.reject(new Error("no network in a test"));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a document render asks nothing (#981 C1)", () => {
  it("the forged walk (Chrome UA, navigate/document, a google referer, no JS) on a place page: zero refresh calls", async () => {
    const m = mcp();
    const { mock, cache } = alsdorf();
    for (const slug of ["alsdorf", "alsdorf", "alsdorf"]) {
      const a = await resolvePlacePage("de", slug, { ...withRefresh(m, cache), request: { method: "GET", headers: headers(FORGED), url: `https://viafrei.de/de/place/${slug}` } });
      expect(a.state).toBe("current");
    }
    expect(m.asked).toEqual([]);
    expect(mock.calls.some((c) => c.url.pathname.includes("refresh"))).toBe(false);
    expect(refreshes()).toEqual([]);
  });

  it("the same forged request on the home's IP rung: the guessed place's cards, zero refresh calls", async () => {
    const m = mcp();
    const geo = { lookup: () => ({ country: "DE", lat: 50.8752, lon: 6.1694 }) } as unknown as GeoIp;
    const here = await homePlace(headers({ ...FORGED, "x-forwarded-for": "192.0.2.81" }), "de", { ...withRefresh(m), geoipFile: undefined, geo, method: "GET", url: "https://viafrei.de/de" });
    expect(here.source).toBe("ip");
    expect(m.asked).toEqual([]);
    expect(refreshes()).toEqual([]);
  });

  it("a first render's result reports no refresh at all — `fuel` is null for a person too", async () => {
    const r = await placeFirstRender("slug:alsdorf", "de", { ...withRefresh(mcp()), how: "page", request: { method: "GET", headers: headers(FORGED) } });
    expect(r).toMatchObject({ kind: "place", fuel: null });
  });
});

describe("a person still gets the prices, from the fuel card's own fragment (#981 C1, #1065)", () => {
  const PERSON = { "user-agent": CHROME, "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
  /** What the page's script sends when the fuel card comes into view (`lib/place-fuel.ts` `placeFuelScript`). */
  const view = (h: Record<string, string> = PERSON, query = "place=alsdorf&lang=de"): Request => new Request(`https://viafrei.de/fragment/place-fuel?${query}`, { headers: h });

  it("the page carries the fuel card deferred and no fill marker; the card's fragment, asked from a person's view, asks ONCE and brings the card", async () => {
    const m = mcp("refreshed");
    const page = await resolvePlacePage("de", "alsdorf", { ...withRefresh(m), request: { method: "GET", headers: headers(FORGED), url: "https://viafrei.de/de/place/alsdorf" } });
    expect(m.asked).toEqual([]);
    const html = page.state === "current" ? page.place.html : "";
    expect(html).not.toContain("data-vf-fill");
    const p = alsdorf();
    const res = await placeFuelApiRoute(view(), { cache: p.cache, timeoutMs: 1_000, refreshUrl: API, refreshFetch: m.f });
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/^<div class="place-fuel/);
    // once, about the place's point, snapped to its Gemeinde (#712)
    expect(m.asked).toHaveLength(1);
    expect(m.asked[0]).toMatch(/^http:\/\/api:8080\/v1\/refreshes \{"source":"fuel-prices-de","subject":\{"at":"pt:-?\d+\.\d{5},-?\d+\.\d{5}","snap":true\}\}$/u);
  });

  it("the home's IP rung: the deferred card and no marker — nothing is asked until the card's fragment is", async () => {
    const m = mcp("refreshed");
    const geo = { lookup: () => ({ country: "DE", lat: 50.8752, lon: 6.1694 }) } as unknown as GeoIp;
    const here = await homePlace(headers({ ...FORGED, "x-forwarded-for": "192.0.2.81" }), "de", { ...withRefresh(m), geoipFile: undefined, geo, method: "GET", url: "https://viafrei.de/de" });
    expect(here.source).toBe("ip");
    expect(here.place?.html ?? "").not.toContain("data-vf-fill");
    expect(m.asked).toEqual([]);
  });

  it("a bot, a cross-site fetch, a navigation, a script without Fetch Metadata and `held` ask nothing — on the card's fragment and on the island's POST", async () => {
    const m = mcp("refreshed");
    const p = alsdorf();
    const r = { timeoutMs: 1_000, refreshUrl: API, refreshFetch: m.f };
    const api = alsdorf().api;
    for (const h of [
      { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; bingbot/2.0)" },
      { ...PERSON, "sec-fetch-site": "cross-site" },
      { ...FORGED, "sec-fetch-site": "same-origin" },
      { "user-agent": CHROME, "sec-fetch-site": "same-origin" },
    ]) {
      const res = await placeFuelApiRoute(view(h), { cache: p.cache, timeoutMs: 1_000, refreshUrl: API, refreshFetch: m.f });
      expect(await res.text()).toBe(placeFuelRefused("de"));
    }
    // the sentence alone: the API was asked nothing for any of them
    expect(p.mock.calls).toEqual([]);
    // a person's `held` view reads the card and asks no refresh
    await placeFuelApiRoute(view(PERSON, "place=alsdorf&lang=de&held=1"), { cache: p.cache, timeoutMs: 1_000, refreshUrl: API, refreshFetch: m.f });
    // the island's POST is unchanged: refused its ask from the same requests
    const post = (h: Record<string, string>, how: string) => new Request("https://viafrei.de/fragment/place", { method: "POST", headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({ at: "ags:05334002", lang: "de", how }) });
    await placeRoute(post({ "user-agent": "Mozilla/5.0 (compatible; bingbot/2.0)", "sec-fetch-site": "same-origin" }, "page"), r, api);
    await placeRoute(post({ "user-agent": CHROME, "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors" }, "page"), r, api);
    await placeRoute(post({ ...FORGED, "sec-fetch-site": "same-origin" }, "page"), r, api);
    await placeRoute(post({ "user-agent": CHROME, "sec-fetch-site": "same-origin" }, HELD), r, api);
    expect(m.asked).toEqual([]);
  });
});
