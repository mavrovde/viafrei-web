/**
 * viafrei-web#103: a picked place key resolves through the API (`WEB_API_SOURCES` `place`), so `?at=plz:<code>` (the
 * site search's postcode link) needs no digest. The ACs:
 *  1. a postcode resolves through the API's postcode read: the cards read at its point, under its key and the label
 *     "code town", the read's credit lines (OpenStreetMap, the ODbL § 4.6 offer) beside them;
 *  2. a district (`dst:<geonameid>`) has no API read by its key at the pinned contract: it stays the digest's;
 *  3. a key the API does not know answers 404; a read that did not answer 503.
 * The old source (no `api`) keeps the digest's path (`postcode-pick-90.test.ts`).
 *
 * RED until the contract copy is re-pinned to the API release serving viafrei-api #364: every test that asks the
 * postcode read (kind=postcode, outside the pinned listPlaces kind enum) is refused by the mock (lesson §345).
 *
 * FIXTURE: SYNTHETIC postcode rows in the recorded `listPlaces` frame; the osm attribution is the recorded one of
 * `describeLocation`; the cards answer their recorded reads.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { placeRoute } from "../src/lib/fragment-route.js";
import { resetSlugKeys } from "../src/lib/place.js";
import type { FetchLike } from "../src/lib/tiles.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Attribution = { family: string; shareAlike: boolean; shareAlikeOffer: string | null } & Record<string, unknown>;
type Body = { data: unknown; meta: { generatedAt: string; attribution: Attribution[] } & Record<string, unknown> };
const snap = (id: string): Body => {
  const s = snapshotOf<Body>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const OSM = snap("describeLocation").meta.attribution.find((a) => a.family === "osm");
if (OSM === undefined) throw new Error("no recorded osm attribution");
const postcodeRow = (code: string, town: string) => ({ id: `postcode:${code}`, name: town, kind: "postcode", postcode: code, location: { lat: 52.53234, lon: 13.38461 }, sourceFamily: "osm" });
/** listPlaces kind postcode: the rows (null: the read fails), credited to OpenStreetMap when not empty. */
const postcodes = (rows: unknown[] | null) => (u: URL): MockReply => {
  if (rows === null) return problem(503, "upstream-unavailable");
  const data = rows.filter((r) => (r as { postcode: string }).postcode === u.searchParams.get("q")).slice(0, 1);
  return ok({ data, meta: { ...snap("listPlaces").meta, attribution: data.length === 0 ? [] : [OSM] } });
};

let mocks: ApiMock[] = [];
afterEach(() => {
  const held = mocks;
  mocks = [];
  for (const m of held) m.assertClean();
});
const apiOf = (rows: unknown[] | null) => {
  const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listPlaces: postcodes(rows) } });
  mocks.push(m);
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2000 } };
};
/** A digest that answers a district's point and its cards; it is never asked about a postcode under the API source. */
const digest = (asked: string[]): FetchLike => (url) => {
  asked.push(url);
  const html = { get: (n: string) => ({ "content-type": "text/html; charset=utf-8", "place-key": "dst:2950158", "place-label": encodeURIComponent("Seedorf"), "place-point": "0" })[n] ?? null };
  if (url.includes("/internal/place/key?pick=")) return Promise.resolve({ status: 200, headers: html, text: () => Promise.resolve('<p class="place-key">pt:53.2,10.1</p>') });
  return Promise.resolve({ status: 200, headers: html, text: () => Promise.resolve('<section class="place" id="place-cards"><h2>Seedorf</h2></section>') });
};
const post = (at: string): Request => new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ at, lang: "en" }) });
const route = async (at: string, rows: unknown[] | null) => {
  resetSlugKeys();
  const asked: string[] = [];
  const { m, api } = apiOf(rows);
  const res = await placeRoute(post(at), { baseUrl: "http://digest", timeoutMs: 500, fetchImpl: digest(asked) }, api);
  return { res, asked, m };
};

describe("viafrei-web#103: a picked key from the API", () => {
  it("AC 1: a postcode's cards are read at the postcode read's point, under its key and 'code town', with its credit and the § 4.6 offer", async () => {
    const { res, asked, m } = await route("plz:10115", [postcodeRow("10115", "Berlin")]);
    expect(res.status).toBe(200);
    expect(res.headers.get("place-key")).toBe("plz:10115");
    expect(decodeURIComponent(res.headers.get("place-label") ?? "")).toBe("10115 Berlin");
    expect(asked).toEqual([]);
    const pc = m.calls.filter((c) => c.url.pathname === "/v1/places").map((c) => c.url.searchParams.toString());
    expect(pc).toEqual(["q=10115&kind=postcode&limit=1&lang=en"]);
    // every card read at the postcode's point
    const ats = new Set(m.calls.filter((c) => c.url.searchParams.has("at")).map((c) => c.url.searchParams.get("at")));
    expect([...ats]).toEqual(["52.53234,13.38461"]);
    const body = await res.text();
    expect(first(body, "#place-cards")).not.toBeNull();
    const credits = first(body, ".place__pick-credits");
    if (credits === null) throw new Error("no pick credits");
    expect(text(credits)).toContain(OSM.text as string);
    expect(all(first(credits, ".qa-answer__offer") ?? "", "a").map((a) => a.attrs["href"])).toEqual([OSM.shareAlikeOffer]);
    // inside the cards' frame, so the island swaps them together
    expect(body.indexOf("place__pick-credits")).toBeLessThan(body.lastIndexOf("</section>"));
  });

  it("AC 1: a postcode no town names is labelled with its code alone", async () => {
    const { res } = await route("plz:99999", [postcodeRow("99999", "99999")]);
    expect(decodeURIComponent(res.headers.get("place-label") ?? "")).toBe("99999");
  });

  it("AC 2: a district has no API read by its key: the digest resolves it, the API is not asked", async () => {
    const { res, asked, m } = await route("dst:2950158", []);
    expect(res.status).toBe(200);
    expect(asked[0]).toBe("http://digest/internal/place/key?pick=dst%3A2950158");
    expect(m.calls).toEqual([]);
  });

  it("AC 3: a postcode the API does not know is a 404, and no card is read", async () => {
    const { res, asked, m } = await route("plz:10115", []);
    expect(res.status).toBe(404);
    expect(asked).toEqual([]);
    expect(m.calls.map((c) => c.url.pathname)).toEqual(["/v1/places"]);
  });

  it("AC 3: plz:00000 is no key: 404 without a read", async () => {
    const { res, m } = await route("plz:00000", []);
    expect(res.status).toBe(404);
    expect(m.calls).toEqual([]);
  });

  it("the postcode read not answering is a 503 (asked again), never another place", async () => {
    const { res, asked } = await route("plz:10115", null);
    expect(res.status).toBe(503);
    expect(asked).toEqual([]);
  });
});
