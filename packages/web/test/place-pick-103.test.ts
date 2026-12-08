/**
 * viafrei-web#103: a picked place key resolves through the API (`WEB_API_SOURCES` `place`), so `?at=plz:<code>` (the
 * site search's postcode link) needs no digest. The ACs:
 *  1. a postcode resolves through the API's postcode read: the cards read at its point, under its key and the label
 *     "code town", the read's credit lines (OpenStreetMap, the ODbL § 4.6 offer) beside them;
 *  2. a district (`dst:<geonameid>`) resolves through the district read by GeoNames id (`listPlaces` `geoname_id`,
 *     viafrei-api #386): the cards read at its point, under its key and "district, municipality"; a point
 *     of interest (`poi:<id>`), which the API has no read by key for, stays the digest's;
 *  3. a key the API does not know answers 404; a read that did not answer 503.
 * The old source (no `api`) keeps the digest's path (`postcode-pick-90.test.ts`).
 *
 * The pinned contract serves both reads: kind=postcode (viafrei-api #384) and geoname_id (viafrei-api #386); the mock
 * refuses a value or a parameter outside it (lesson §345), so nothing here is offered.
 *
 * FIXTURE: SYNTHETIC postcode rows in the recorded `listPlaces` frame; the osm attribution is the recorded one of
 * `describeLocation`; the cards answer their recorded reads.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { placeRoute } from "../src/lib/fragment-route.js";
import { resetSlugKeys } from "../src/lib/place.js";
import type { FetchLike } from "../src/lib/tiles.js";
import { placeFuelError, placeFuelRefused } from "../src/blocks/place-fuel.js";
import type { PostLike } from "../src/lib/fuel-refresh.js";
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
/** SYNTHETIC: a city district as the district read by GeoNames id answers it (viafrei-api #386). */
const districtRow = { id: "p-2950158", name: "Seedorf", kind: "locality", partOf: "Bad Segeberg", geonameId: 2950158, location: { lat: 53.93512, lon: 10.4211 }, sourceFamily: "geonames" };
/**
 * listPlaces: by geoname_id the districts with that id; kind postcode the rows (null: the read fails), credited to
 * OpenStreetMap when not empty.
 */
const postcodes = (rows: unknown[] | null) => (u: URL): MockReply => {
  if (rows === null) return problem(503, "upstream-unavailable");
  if (u.searchParams.has("geoname_id")) {
    const data = rows.filter((r) => String((r as { geonameId?: number }).geonameId) === u.searchParams.get("geoname_id")).slice(0, 1);
    return ok({ data, meta: snap("listPlaces").meta });
  }
  const data = rows.filter((r) => (r as { postcode: string }).postcode === u.searchParams.get("q")).slice(0, 1);
  return ok({ data, meta: { ...snap("listPlaces").meta, attribution: data.length === 0 ? [] : [OSM] } });
};

let mocks: ApiMock[] = [];
afterEach(() => {
  const held = mocks;
  mocks = [];
  for (const m of held) m.assertClean();
});
const apiOf = (rows: unknown[] | null, more: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listPlaces: postcodes(rows), ...more } });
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
const route = async (at: string, rows: unknown[] | null, more: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  resetSlugKeys();
  const asked: string[] = [];
  const { m, api } = apiOf(rows, more);
  const res = await placeRoute(post(at), { baseUrl: "http://digest", timeoutMs: 500, fetchImpl: digest(asked) }, api);
  return { res, asked, m };
};

describe("viafrei-web#103: a picked key from the API", () => {
  // the digest's pick cards link the page of the point's nearest Gemeinde (place-service.ts: a point inside Germany is
  // its nearest Gemeinde with its ags; place-tiles.ts writes the link for an ags), the address town or only the nearest
  it.each(["plz:10115", "dst:2950158"])("%s: the reads of a pick, counted, and the page link of its Gemeinde, as the digest's cards carry it", async (key) => {
    for (const inside of [true, false]) {
      const loc = snapshotOf<{ data: Record<string, unknown>; meta: unknown }>("describeLocation");
      if (loc === undefined) throw new Error("no recorded describeLocation");
      const gemeinde = { name: "Berlin", code: "11000000", inside, kreis: "Berlin", bezirk: null, sourceFamily: "bkg_gvisys", slug: "berlin" };
      const { res, m } = await route(key, [postcodeRow("10115", "Berlin"), districtRow], { describeLocation: () => ({ status: 200, body: { ...loc, data: { ...loc.data, gemeinde } } }) });
      expect(res.status).toBe(200);
      const counts: Record<string, number> = {};
      for (const c of m.calls) counts[c.operationId] = (counts[c.operationId] ?? 0) + 1;
      expect(counts).toEqual({ listPlaces: 1, describeLocation: 1, listRoadConditions: 1, getWeatherRisk: 1, listParkingOptions: 3, listChargingOptions: 1, listNearby: 1, listStopBoards: 1, listSpeedCameras: 1, listParkingBays: 1, listNeighbouringPlaces: 1, getDrivingRules: 1, listCatalogue: 2 });
      expect(all(await res.text(), "a.place__page").map((a) => a.attrs["href"])).toEqual(["/en/place/berlin"]);
    }
    // no Gemeinde (the point may lie outside Germany, or none near): no link, as the digest's point without an ags
    const loc = snapshotOf<{ data: Record<string, unknown>; meta: unknown }>("describeLocation");
    const none = await route(key, [postcodeRow("10115", "Berlin"), districtRow], { describeLocation: () => ({ status: 200, body: { ...loc, data: { ...loc?.data, gemeinde: null } } }) });
    expect(all(await none.res.text(), "a.place__page")).toEqual([]);
  });

  it("AC 1: a postcode's cards are read at the postcode read's point, under its key and 'code town', with its credit and the § 4.6 offer", async () => {
    const { res, asked, m } = await route("plz:10115", [postcodeRow("10115", "Berlin")]);
    expect(res.status).toBe(200);
    expect(res.headers.get("place-key")).toBe("plz:10115");
    expect(decodeURIComponent(res.headers.get("place-label") ?? "")).toBe("10115 Berlin");
    expect(asked).toEqual([]);
    const pc = m.calls.filter((c) => c.url.pathname === "/v1/places").map((c) => c.url.searchParams.toString());
    expect(pc).toEqual(["q=10115&kind=postcode&limit=1&lang=en"]);
    // every card read at the postcode's point; the speed and lorry cards' at the centre of the point's cell (`readSpeedCell`, `readLorry`)
    const ats = new Set(m.calls.filter((c) => c.url.searchParams.has("at") && c.url.pathname !== "/v1/speed-cameras" && !["truck", "rest_area"].includes(c.url.searchParams.get("kind") ?? "")).map((c) => c.url.searchParams.get("at")));
    expect([...ats]).toEqual(["52.53234,13.38461"]);
    expect(m.calls.filter((c) => c.url.pathname === "/v1/speed-cameras").map((c) => c.url.searchParams.get("at"))).toEqual(["52.53,13.39"]);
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

  it("AC 2: a district resolves through the API's read by GeoNames id", async () => {
    const { res, asked, m } = await route("dst:2950158", [districtRow]);
    expect(res.status).toBe(200);
    expect(res.headers.get("place-key")).toBe("dst:2950158");
    expect(decodeURIComponent(res.headers.get("place-label") ?? "")).toBe("Seedorf, Bad Segeberg");
    expect(asked).toEqual([]);
    expect(m.calls.filter((c) => c.url.pathname === "/v1/places").map((c) => c.url.searchParams.toString())).toEqual(["limit=1&geoname_id=2950158&lang=en"]);
    expect([...new Set(m.calls.filter((c) => c.url.searchParams.has("at") && c.url.pathname !== "/v1/speed-cameras" && !["truck", "rest_area"].includes(c.url.searchParams.get("kind") ?? "")).map((c) => c.url.searchParams.get("at")))]).toEqual(["53.93512,10.42110"]);
    const body = await res.text();
    expect(first(body, "#place-cards")).not.toBeNull();
    expect(first(body, ".place__pick-credits")).not.toBeNull();
  });

  it("AC 2: a point of interest has no API read by its key: the digest resolves it, the API is not asked", async () => {
    const { res, asked, m } = await route("poi:4711", []);
    expect(res.status).toBe(200);
    expect(asked[0]).toBe("http://digest/internal/place/key?pick=poi%3A4711");
    expect(m.calls).toEqual([]);
  });

  it("AC 3: a district the API does not know is a 404, and no card is read", async () => {
    const { res, asked, m } = await route("dst:2950159", [districtRow]);
    expect(res.status).toBe(404);
    expect(asked).toEqual([]);
    expect(m.calls.map((c) => c.url.pathname)).toEqual(["/v1/places"]);
  });

  it("AC 3: a district key longer than any GeoNames id the read takes is a 404 without a read", async () => {
    const { res, m } = await route("dst:1234567890", [districtRow]);
    expect(res.status).toBe(404);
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

  // the review of d7d6b21: a pick has no place page, so the slot the page's script fills by its slug could only say
  // the prices cannot be fetched; the pick's cards carry the prices instead, read around its point (the digest's path)
  describe("the fuel card of a pick", () => {
    const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
    const fuelSnap = (): Body => snap("listFuelOptions");
    const asks = (at: string, headers: Record<string, string>, how?: string): Request =>
      new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ at, lang: "en", ...(how === undefined ? {} : { how }) }) });
    /** The refresh door: `pending` keeps the card re-read, `refreshed` settles it; every ask recorded. */
    const door = (state: "pending" | "refreshed") => {
      const asked: string[] = [];
      const f: PostLike = (_u, init) => {
        asked.push(String(init.body));
        return Promise.resolve(new Response(JSON.stringify({ data: { state, settledAt: "2026-12-04T12:00:00Z" } }), { status: state === "pending" ? 202 : 201, headers: { "content-type": "application/json" } }));
      };
      return { asked, f };
    };
    const pick = async (at: string, headers: Record<string, string>, o: { fuel?: (u: URL) => MockReply; how?: string; state?: "pending" | "refreshed" } = {}) => {
      resetSlugKeys();
      const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listPlaces: postcodes([postcodeRow("10115", "Berlin"), districtRow]), ...(o.fuel === undefined ? {} : { listFuelOptions: o.fuel }) } });
      mocks.push(m);
      const api = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2000 };
      const d = door(o.state ?? "refreshed");
      const asked: string[] = [];
      const res = await placeRoute(asks(at, headers, o.how), { baseUrl: "http://digest", timeoutMs: 500, fetchImpl: digest(asked), refreshUrl: { url: "http://api.refresh", key: "k".repeat(32) }, refreshFetch: d.f }, api);
      const body = await res.text();
      const fuelAts = m.calls.filter((c) => c.operationId === "listFuelOptions").map((c) => c.url.searchParams.get("at"));
      return { res, body, fuelAts, door: d.asked, digest: asked, card: first(body, "#pcard-fuel") };
    };
    const SLOT_FAILED = "cannot be fetched";
    const POINTS = [["plz:10115", "52.53234,13.38461"], ["dst:2950158", "53.93512,10.42110"]] as const;

    it.each(POINTS)("%s, a person's view: the prices around the pick's point, no slot the script would fill, the refresh asked there", async (key, at) => {
      const r = await pick(key, PERSON, { how: "manual", fuel: () => ok(fuelSnap()) });
      expect(r.res.status).toBe(200);
      expect(r.digest).toEqual([]);
      expect(r.fuelAts).toEqual([at]);
      if (r.card === null) throw new Error("no fuel card");
      expect(first(r.card, ".pcard__fuelslot")).toBeNull();
      expect(first(r.card, ".place-fuel")).not.toBeNull();
      expect(text(r.card)).not.toContain(SLOT_FAILED);
      expect(r.door.map((b) => (JSON.parse(b) as { subject: { at: string } }).subject.at)).toEqual([at]);
      // settled: the cards are not wrapped to be filled again
      expect(r.body).not.toContain("data-vf-fill");
    });

    // The grade chips (`button.fuelg__opt`) are bound by the page's script only inside the slot it fills
    // (lib/place-fuel.ts `one(s)`, `.pcard__fuelslot`); a pick's card has no slot, so it draws none, as the digest's
    // cards rendered whole draw none (the switch is its `fuel` route's body alone, server/app.ts `fuelSwitch`).
    it.each(POINTS)("%s, a person's view of a fuel answer with several grades: no grade chip without the script's handler", async (key) => {
      const snap = fuelSnap() as { data: { prices?: { fuel: string }[] }[] };
      const grades = new Set(snap.data.flatMap((s) => (s.prices ?? []).map((p) => p.fuel)));
      expect(grades.size).toBeGreaterThan(1);
      const r = await pick(key, PERSON, { how: "manual", fuel: () => ok(snap) });
      if (r.card === null) throw new Error("no fuel card");
      expect(first(r.card, ".place-fuel")).not.toBeNull();
      expect(first(r.card, ".pcard__fuelslot")).toBeNull();
      expect(all(r.body, "button.fuelg__opt")).toEqual([]);
      expect(first(r.body, ".fuelg")).toBeNull();
    });

    it.each(POINTS)("%s, not a person's view (no Fetch-Metadata): the sentence alone, no price read, no refresh", async (key) => {
      const r = await pick(key, {});
      expect(r.fuelAts).toEqual([]);
      expect(r.door).toEqual([]);
      if (r.card === null) throw new Error("no fuel card");
      expect(r.body).toContain(placeFuelRefused("en"));
    });

    it.each(POINTS)("%s: the prices not answering is the card's error sentence, the other cards stand", async (key) => {
      const r = await pick(key, PERSON, { how: "manual", fuel: () => problem(503, "upstream-unavailable") });
      expect(r.res.status).toBe(200);
      expect(r.card).not.toBeNull();
      expect(r.body).toContain(placeFuelError("en"));
      expect(first(r.body, "#place-cards")).not.toBeNull();
    });

    it.each(POINTS)("%s: no station around the point leaves the card out", async (key) => {
      const r = await pick(key, PERSON, { how: "manual", fuel: () => ok({ ...fuelSnap(), data: [] }) });
      expect(r.res.status).toBe(200);
      expect(r.card).toBeNull();
    });

    it.each(POINTS)("%s: a refresh still pending wraps the cards to be filled again, as the digest's path does", async (key) => {
      const r = await pick(key, PERSON, { how: "manual", state: "pending", fuel: () => ok(fuelSnap()) });
      expect(r.res.status).toBe(200);
      const fill = first(r.body, ".place-fill");
      if (fill === null) throw new Error("no fill");
      expect(fill.attrs["data-vf-fill"]).toBe("/fragment/place");
      expect(JSON.parse(fill.attrs["data-vf-body"] ?? "{}")).toMatchObject({ at: key, lang: "en", how: "fill" });
      expect(first(r.body, ".place-fuel")).not.toBeNull();
    });
  });

  // Parity of the live local answers (`spliceAnswers`): the digest's path asks them for the cards' key, which for a pick
  // is the point it resolved to (`pt:…`: the digest heads a pick's cards by its point, server/app.ts Place-Key), and
  // `fetchLocalAsks` answers only a Gemeinde's key (`ags:` + 8 digits), so a pick's cards carry none on either path.
  // #110: the API's cards carry each card's question line (`pcard__ask`) as the digest's do, the answer's place under it.
  describe("the live local answers of a pick", () => {
    const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
    const asks = (at: string): Request => new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json", ...PERSON }, body: JSON.stringify({ at, lang: "en", how: "manual" }) });
    /** The digest as it answers a pick: its point first, then the point's cards under the key `pt:…`. */
    const digestOfPick = (asked: string[]): FetchLike => (url) => {
      asked.push(url);
      const h = { get: (n: string) => ({ "content-type": "text/html; charset=utf-8", "place-key": "pt:53.93512,10.42110", "place-label": encodeURIComponent("Seedorf"), "place-point": "0" })[n] ?? null };
      if (url.includes("/internal/place/key?pick=")) return Promise.resolve({ status: 200, headers: h, text: () => Promise.resolve('<p class="place-key">pt:53.93512,10.42110</p>') });
      return Promise.resolve({ status: 200, headers: h, text: () => Promise.resolve('<section class="place" id="place-cards"><h2>Seedorf</h2><article class="pcard" id="pcard-warnings"><p class="pcard__ask">Q</p></article></section>') });
    };
    const askedLocal: string[] = [];
    const asksFetch: FetchLike = (url) => {
      askedLocal.push(url);
      return Promise.resolve({ status: 200, headers: { get: () => "application/json" }, text: () => Promise.resolve(JSON.stringify({ answers: [] })) });
    };

    it.each(["plz:10115", "dst:2950158"])("%s: the digest's path asks no local answers for the pick's point, and the API's path asks none either; its cards keep their question lines", async (key) => {
      askedLocal.length = 0;
      resetSlugKeys();
      const asked: string[] = [];
      const old = await placeRoute(asks(key), { baseUrl: "http://digest", timeoutMs: 500, fetchImpl: digestOfPick(asked), asksUrl: "http://digest", asksFetch });
      expect(old.status).toBe(200);
      expect(asked.some((u) => u.includes("/internal/place/cards?"))).toBe(true);
      expect(askedLocal).toEqual([]);
      const { res } = await route(key, [postcodeRow("10115", "Berlin"), districtRow]);
      expect(res.status).toBe(200);
      expect(askedLocal).toEqual([]);
      const body = await res.text();
      expect(all(body, ".qa-answer")).toEqual([]);
      // every card that reads asks its question to the reader's assistant, in the page's language, the pick's name in it
      const lines = all(body, "article.pcard .pcard__ask").map((p) => text(p));
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.every((l) => l.startsWith(`${BLOCKS_COPY.en.place.ask.label}: `))).toBe(true);
      const questions = [...Object.values(BLOCKS_COPY.en.place.ask.q), ...Object.values(BLOCKS_COPY.en.place.ask.watch)].map((q) => new RegExp(`^${BLOCKS_COPY.en.place.ask.label}: ${q.replace(/[.*+?^$()|[\]\\]/gu, "\\$&").replace("{place}", ".+")}$`, "u"));
      for (const l of lines) expect(questions.some((re) => re.test(l)), l).toBe(true);
    });
  });
});
