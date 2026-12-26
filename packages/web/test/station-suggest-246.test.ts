/**
 * 2.4.6 review: the station search as the shell writes it and the route that answers its suggestions.
 *
 * 1. The home block's error state carries the station search (`features/station/top-search.ts`), which the shell must write itself
 *    because the digest did not answer — so it is a second copy of the digest's `stationSearchForm`. The shell imports
 *    no digest module at run time; this test holds the two equal, byte for byte, in every language.
 * 2. `POST /fragment/station-suggest` (`stationSuggestRoute`): POST only, a known language and a string `q`, the site
 *    search's station kind from viafrei-api, a 502 when it does not answer — never stored.
 */
import { describe, expect, it } from "vitest";
import { stationSuggestRoute } from "../src/lib/fragment-route.js";
import { stationTopError } from "../src/features/station/top-search.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock, problem, snapshotOf, type MockReply } from "./api-mock.js";
import { appReference } from "./app-reference.js";
const { stationSearchForm } = await appReference(import.meta.url, "digest:src/presentation/station-top-html.js");

describe("the home block's station search is the digest's own form (2.4.6 review 1)", () => {
  for (const lang of LIVE_LANGS) {
    it(lang, () => {
      const form = /<form class="station-top__search"[\s\S]*?<\/form>/u.exec(stationTopError(lang))?.[0];
      expect(form, lang).toBe(stationSearchForm(lang, "station-top-q"));
    });
  }
});

const req = (body: unknown, method = "POST"): Request =>
  new Request("http://shell/fragment/station-suggest", method === "POST" ? { method, headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) } : { method });
/** FIXTURE, SYNTHETIC catalogue entries: station pages with the proposed fields, credited as the recorded station list is. */
const catalogue = (url: URL): MockReply => {
  const kind = url.pathname.split("/").pop() ?? "";
  const stations = snapshotOf<{ meta: Record<string, unknown> }>("listStations")!;
  const st = (slug: string, name: string, town: string, category: number) => ({ slug, lastModified: null, name, town, category, sourceFamily: "delfi_static" });
  const items = kind === "stations" ? [st("koeln-hbf", "Köln Hbf", "Köln", 1), st("koeln-west", "Köln West", "Köln", 4)] : [];
  return { status: 200, body: { data: { kind, total: items.length, items }, meta: { ...stations.meta, attribution: kind === "stations" ? stations.meta["attribution"] : [] }, links: { self: url.toString() } } };
};
function api(reply?: (url: URL) => MockReply) {
  const m = createApiMock({ fields: "all", respond: { listCatalogue: reply ?? catalogue } });
  return { m, a: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) } };
}

describe("POST /fragment/station-suggest (2.4.6 review 2, on viafrei-api)", () => {
  it("answers the site search's station kind for what was typed, as the place search's list, never stored", async () => {
    const { m, a } = api();
    const res = await stationSuggestRoute(req({ q: " Köln ", lang: "en" }), a);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const html = await res.text();
    expect(html).toMatch(/^<div class="place-suggest[ "]/u);
    expect(html).not.toMatch(/ss-group--(?!station)/u);
    expect(html).toContain('href="/en/station/koeln-hbf"');
    expect(m.calls.length).toBeGreaterThan(0);
  });
  for (const method of ["GET", "HEAD", "PUT"]) {
    it(`${method} is a 405 and asks nothing`, async () => {
      const { m, a } = api();
      const res = await stationSuggestRoute(req(null, method), a);
      expect(res.status).toBe(405);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(m.calls).toEqual([]);
    });
  }
  for (const [what, body] of [
    ["an unknown language", { q: "Köln", lang: "xx" }],
    ["no language", { q: "Köln" }],
    ["a q that is a number", { q: 42, lang: "de" }],
    ["no q", { lang: "de" }],
    ["a body that is not JSON", "q=Köln&lang=de"],
  ] as const) {
    it(`${what} is a 400 and asks nothing`, async () => {
      const { m, a } = api();
      const res = await stationSuggestRoute(req(body), a);
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(m.calls).toEqual([]);
    });
  }
  it("an API that does not answer the stations is a 502, never stored", async () => {
    const res = await stationSuggestRoute(req({ q: "Köln", lang: "de" }), api(() => problem(503, "upstream-unavailable")).a);
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("one character or more than sixty is no question: a 502, nothing asked", async () => {
    for (const q of ["K", "x".repeat(61)]) {
      const { m, a } = api();
      expect((await stationSuggestRoute(req({ q, lang: "de" }), a)).status).toBe(502);
      expect(m.calls).toEqual([]);
    }
  });
});
