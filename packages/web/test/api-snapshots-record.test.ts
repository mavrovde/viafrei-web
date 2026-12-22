/**
 * The recorder of the recorded API answers (`scripts/api-snapshots-record.ts`) and the ruling it applies as code
 * (`scripts/api-snapshots-rules.ts`). No network: the read step takes a stubbed fetch, and every value of the read
 * below is INVENTED for this test (none is a recorded row).
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { API_KEY_ENV } from "../src/api/client.js";
import { CORPUS_DIR, RECORDER_VERSION, REQUESTS, corpusOf, mergeOf, optionsOf, rawDirOf, readAll, stable, type FetchLike, type ReadDeps, type ReadResult, type Request } from "../scripts/api-snapshots-record.js";
import { DELAYS, OSM_MAX_FEATURES, PSEUDONYM, RULES, applyRules, breachesOf, noticeOf, osmFeatures, privateFamilies, privateKeysLeft } from "../scripts/api-snapshots-rules.js";

const KEY = "invented-key-for-this-test";
const OPTS = { maxRequests: 60, paceMs: 1500, timeoutMs: 10_000 };
type Call = { url: string; method: string; headers: Readonly<Record<string, string>> };

/** A stubbed API: `answers` by path (a status, or a body answered 200); everything else answers `{ data: {} }`. */
function stub(answers: Readonly<Record<string, number | object>> = {}): { deps: ReadDeps; calls: Call[]; sleeps: number[] } {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const fetchImpl: FetchLike = (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers });
    const a = answers[new URL(url).pathname + new URL(url).search] ?? { data: {} };
    return Promise.resolve(typeof a === "number" ? { status: a, json: () => Promise.reject(new Error("no body")) } : { status: 200, json: () => Promise.resolve(a) });
  };
  let tick = 0;
  const deps: ReadDeps = { baseUrl: "http://api.test", env: { [API_KEY_ENV]: KEY }, fetchImpl, sleep: (ms) => (sleeps.push(ms), Promise.resolve()), now: () => new Date(Date.UTC(2030, 0, 1, 0, 0, tick++)) };
  return { deps, calls, sleeps };
}

describe("the recorder's settings", () => {
  it("default to a run well under 200 requests, 1.5 s apart, 10 s each", () => {
    expect(optionsOf({})).toEqual(OPTS);
    expect(Object.keys(REQUESTS).length).toBeLessThanOrEqual(OPTS.maxRequests);
  });

  it("are validated: a pace under one second, a cap over 200 and a word are each refused with the variable named", () => {
    expect(() => optionsOf({ API_SNAPSHOTS_PACE_MS: "999" })).toThrow(/API_SNAPSHOTS_PACE_MS/u);
    expect(() => optionsOf({ API_SNAPSHOTS_MAX_REQUESTS: "201" })).toThrow(/API_SNAPSHOTS_MAX_REQUESTS/u);
    expect(() => optionsOf({ API_SNAPSHOTS_TIMEOUT_MS: "soon" })).toThrow(/API_SNAPSHOTS_TIMEOUT_MS/u);
    expect(optionsOf({ API_SNAPSHOTS_PACE_MS: "3000", API_SNAPSHOTS_MAX_REQUESTS: "5" })).toMatchObject({ paceMs: 3000, maxRequests: 5 });
  });
});

describe("the read step", () => {
  it("asks every request once, GET only, in order, paced, with the key in the header and nowhere in the result", async () => {
    const { deps, calls, sleeps } = stub({
      "/v1/fuel-options?at=50.9413,6.9583": { data: [{ id: "invented-fuel-id" }] },
      "/v1/motorways/A3/conditions": { data: { situations: [{ id: "other:x", sourceFamily: "other" }, { id: "autobahn:invented-road-id", sourceFamily: "autobahn" }] } },
    });
    const read = await readAll(OPTS, deps);
    expect(calls.map((c) => c.method)).toEqual(calls.map(() => "GET"));
    expect(calls.length).toBe(Object.keys(REQUESTS).length);
    expect(new Set(calls.map((c) => c.url)).size).toBe(calls.length);
    expect(sleeps).toEqual(calls.slice(1).map(() => OPTS.paceMs));
    expect(calls.every((c) => c.headers["authorization"] === `Bearer ${KEY}`)).toBe(true);
    expect(JSON.stringify(read)).not.toContain(KEY);
    expect(read.requests["getFuelStation"]).toEqual({ request: "/v1/fuel-options/invented-fuel-id", status: 200 });
    expect(read.requests["getRoadSituation"]).toEqual({ request: "/v1/road-situations/autobahn:invented-road-id", status: 200 });
    expect(Object.keys(read.requests)).toEqual(Object.keys(REQUESTS));
    expect(read.stopped).toBeUndefined();
  });

  it("asks nothing for a request whose list answer names no row", async () => {
    const { deps, calls } = stub();
    const read = await readAll(OPTS, deps);
    expect(Object.keys(read.skipped)).toEqual(["getFuelStation", "getRoadSituation"]);
    expect(calls.length).toBe(Object.keys(REQUESTS).length - 2);
  });

  const three: Readonly<Record<string, Request>> = { a: "/a", b: "/b", c: "/c", d: "/d", e: "/e" };
  it.each([429, 503])("stops at once at a %i and asks nothing again", async (status) => {
    const { deps, calls } = stub({ "/b": status });
    const read = await readAll(OPTS, { ...deps, requests: three });
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/a", "/b"]);
    expect(read.stopped).toContain(String(status));
  });

  it("stops after three requests in a row without a 200, and goes on after fewer", async () => {
    const two = stub({ "/a": 404, "/b": 500 });
    expect((await readAll(OPTS, { ...two.deps, requests: three })).stopped).toBeUndefined();
    expect(two.calls.length).toBe(5);
    const row = stub({ "/a": 403, "/b": 403, "/c": 403 });
    const read = await readAll(OPTS, { ...row.deps, requests: three });
    expect(row.calls.length).toBe(3);
    expect(read.stopped).toContain("3 requests in a row");
  });

  it("stops at an answer that is not the API's envelope, and at the cap", async () => {
    const page = stub({ "/a": { html: "a sign-in page" } });
    expect((await readAll(OPTS, { ...page.deps, requests: three })).stopped).toContain("not the API");
    expect(page.calls.length).toBe(1);
    const capped = stub();
    const read = await readAll({ ...OPTS, maxRequests: 2 }, { ...capped.deps, requests: three });
    expect(capped.calls.length).toBe(2);
    expect(read.stopped).toContain("cap of 2");
  });

  it("keeps a request that got no answer as status 0, and refuses to run without the key", async () => {
    const { deps } = stub();
    const failing: FetchLike = () => Promise.reject(new Error("no route"));
    expect((await readAll(OPTS, { ...deps, fetchImpl: failing, requests: { a: "/a" } })).requests["a"]).toEqual({ request: "/a", status: 0 });
    await expect(readAll(OPTS, { ...deps, env: {} })).rejects.toThrow(API_KEY_ENV);
  });

  it("only ever reads: the script names no other method", () => {
    const src = readFileSync(new URL("../scripts/api-snapshots-record.ts", import.meta.url), "utf8");
    expect(src.match(/method: "[A-Z]+"/gu)).toEqual(['method: "GET"', 'method: "GET"']);
  });
});

/** An invented read with a row for every rule to work on. */
const situation = { id: "autobahn:erfunden-1--x.y", sourceFamily: "autobahn", road: "A3", kind: "closure", severity: "road_closed", headline: "A3 Erfundene Sperrung", description: "Zwischen Hierdorf und Dortheim", subtitle: "Hierdorf -> Dortheim", directionText: "Dortheim", eventKey: "autobahn:autobahn#erfunden-1--x.y", town: { id: "1", name: "Ortname", slug: "ortname" }, position: { fromKm: 1.5, junctionFrom: "Kreuz Erfunden" }, location: { lat: 50.5, lon: 7.5 }, validity: { from: "2030-01-01T00:00:00Z" } };
const amenity = (i: number) => ({ kind: "cafe", name: `Erfundenes Café ${i}`, distanceM: i, location: { lat: 50 + i / 1000, lon: 7 }, osmDataAsOf: "2030-01-01" });
const fuel = { id: "aaaa1111-2222-4333-8444-555566667777", name: "Erfundene Station", brand: "Erfunden", slug: "erfunden-hierdorf", address: { street: "Erfundene Straße", number: "9", postcode: "12345", place: "Hierdorf" }, location: { lat: 50.123456, lon: 7.654321 }, prices: [{ fuel: "diesel", priceEur: 1.679 }, { fuel: "e5", priceEur: 1.789 }], sourceFamily: "tankerkoenig" };
/** An invented register: two private persons (one with two feeds) between companies, in key order as the API lists it. */
const person = (family: string, kind: string) => ({ family, publisher: `AFIR Ladepunkte (${kind}): Privatperson`, attribution: "Ladepunkte: Privatperson via Mobilithek, CC0 1.0" });
const SOURCES = [{ family: "afir_aaa_stat", publisher: "AAA GmbH", attribution: "Ladepunkte: AAA GmbH" }, person("afir_eins_erfunden_dyn", "dynamisch"), person("afir_eins_erfunden_stat", "statisch"), { family: "afir_mmm_stat", publisher: "MMM AG", attribution: "Ladepunkte: MMM AG" }, { family: "afir_zzz_stat", publisher: "ZZZ KG", attribution: "Ladepunkte: ZZZ KG" }, person("afir_zwei_erfundene_stat", "statisch")];
const RAW: Readonly<Record<string, unknown>> = {
  getMeta: { data: { apiVersion: "9.9.9", contractVersion: "0.9" }, meta: {} },
  listSources: { data: SOURCES, meta: { attribution: SOURCES.map((r) => ({ family: r.family, publisher: r.publisher, text: r.attribution, licence: "CC0 1.0" })), freshness: SOURCES.map((r) => ({ family: r.family, ageS: 1 })), notesByFamily: { afir_zwei_erfundene_stat: ["eine Notiz"] } } },
  listFuelOptions: { data: [fuel], meta: { attribution: [{ family: "tankerkoenig", text: "Erfundene Zeile", licence: "CC BY 4.0" }] } },
  getFuelStation: { data: fuel, links: { self: `https://api.test/v1/fuel-options/${fuel.id}` }, meta: {} },
  getNationalSummary: { data: { fuel: [{ fuel: "diesel", stations: 3, cheapestEur: 1.619, medianEur: 1.689, sourceFamily: "tankerkoenig" }], punctuality: [{ code: "de" }, { code: "05315" }, { code: "09" }, { code: "09162" }] }, meta: {} },
  getMotorwayConditions: { data: { situations: [situation, { id: "frei:1", sourceFamily: "frei", headline: "Bleibt wie gelesen" }], motorway: { events: [{ id: "erfunden-1--x.y", kind: "closure", title: "A3 | Hierdorf - Dortheim", siteIds: ["erfunden-1--x.y"], jam: { endText: "1 km hinter Dortheim" }, lat: 50.5 }], plannedNow: [{ family: "roadworks_akd", id: "erfunden-9#1", kind: "maintenanceWorks", name: "A3 von Hierdorf nach Dortheim" }] } }, meta: {} },
  getRoadSituation: { data: situation, links: { self: "https://api.test/v1/road-situations/autobahn:erfunden-1--x.y" }, meta: {} },
  listStationDepartures: { data: { departures: [{ plannedAt: "2030-01-01T10:00:00Z", expectedAt: "2030-01-01T10:04:00Z", delayMin: 4, cancelled: true }, { plannedAt: "2030-01-01T10:05:00Z", expectedAt: "2030-01-01T10:05:00Z", delayMin: null, cancelled: false }, { plannedAt: "2030-01-01T10:10:00Z", expectedAt: "2030-01-01T10:19:00Z", delayMin: 9, cancelled: false }] }, meta: {} },
  listParkingOptions: { data: [{ id: "p:1", sourceFamily: "park_erfunden", nearbyAmenities: [amenity(1), amenity(2), amenity(3)] }], meta: { around: { osmCarParks: Array.from({ length: 120 }, (_, i) => amenity(i + 10)) } } },
  listMotorwayParking: { data: [{ id: "p:2", sourceFamily: "truckpark_static", occupancy: { free: 3, total: 10 } }, { id: "p:3", sourceFamily: "park_bosch_static", occupancy: { free: 1, total: 2 } }] },
};
const READ: ReadResult = {
  startedAt: "2030-01-01T00:00:00.123Z",
  endedAt: "2030-01-01T00:01:00.000Z",
  requests: { ...Object.fromEntries(Object.keys(RAW).map((id) => [id, { request: `/v1/${id}`, status: 200 }])), getFuelStation: { request: `/v1/fuel-options/${fuel.id}`, status: 200 }, getRoadSituation: { request: "/v1/road-situations/autobahn:erfunden-1--x.y", status: 200 }, listPois: { request: "/v1/pois", status: 404 } },
  skipped: {},
  bodies: RAW,
};

describe("the ruling as code", () => {
  it("leaves no breach, and every rule that changes an answer is needed: without it, its own check finds one", () => {
    expect(breachesOf(RAW)).not.toEqual([]);
    expect(breachesOf(applyRules(RAW, {}).bodies)).toEqual([]);
    const changing = RULES.filter((r) => r.id !== "no-contact-data-no-credential");
    expect(changing.length).toBe(7);
    for (const rule of changing) {
      const without = applyRules(RAW, {}, rule.id).bodies;
      expect(rule.breaches(without), `${rule.id} is needed`).not.toEqual([]);
      expect(RULES.filter((r) => r !== rule).flatMap((r) => r.breaches(without)), `only ${rule.id}'s check fails without it`).toEqual([]);
      expect(rule.reason.length).toBeGreaterThan(60);
    }
  });

  it("writes every Tankerkönig row over, the same station the same in every file, and the request with it", () => {
    const { bodies, requests } = applyRules(RAW, { getFuelStation: `/v1/fuel-options/${fuel.id}` });
    const row = (bodies["listFuelOptions"] as { data: Record<string, unknown>[] }).data[0];
    expect(row).toEqual({ id: "00000000-0000-4000-8000-000000000001", name: "Beispiel-Tankstelle 1", brand: "Beispiel", slug: "beispiel-tankstelle-1", address: { street: "Beispielweg", number: "1", postcode: "50000", place: "Beispielstadt" }, location: { lat: 51.111, lon: 7.111 }, prices: [{ fuel: "diesel", priceEur: 1.71 }, { fuel: "e5", priceEur: 1.81 }], sourceFamily: "tankerkoenig" });
    expect((bodies["getFuelStation"] as { data: unknown }).data).toEqual(row);
    expect((bodies["getFuelStation"] as { links: { self: string } }).links.self).toBe("https://api.test/v1/fuel-options/00000000-0000-4000-8000-000000000001");
    expect(requests["getFuelStation"]).toBe("/v1/fuel-options/00000000-0000-4000-8000-000000000001");
    expect((bodies["getNationalSummary"] as { data: { fuel: unknown[] } }).data.fuel).toEqual([{ fuel: "diesel", stations: 3, cheapestEur: 1.71, medianEur: 1.75, sourceFamily: "tankerkoenig" }]);
    expect(JSON.stringify(bodies)).not.toMatch(/Erfundene Station|aaaa1111|1\.679|1\.619/u);
    expect((bodies["listFuelOptions"] as { meta: { attribution: unknown[] } }).meta.attribution).toEqual((RAW["listFuelOptions"] as { meta: { attribution: unknown[] } }).meta.attribution);
  });

  it("writes a restricted road row's words and ids over, and lets its kind, road, point, times and town stand", () => {
    const { bodies, requests } = applyRules(RAW, { getRoadSituation: "/v1/road-situations/autobahn:erfunden-1--x.y" });
    const m = (bodies["getMotorwayConditions"] as { data: { situations: Record<string, unknown>[]; motorway: { events: Record<string, unknown>[]; plannedNow: Record<string, unknown>[] } } }).data;
    expect(m.situations[0]).toEqual({ ...situation, id: "autobahn:beispiel-001", headline: "A3 Beispielmeldung 1", description: "Synthetischer Beispieltext 1.", subtitle: "Beispielstadt -> Musterstadt", directionText: "Beispiel 1", eventKey: "autobahn:autobahn#beispiel-001", position: { fromKm: 1.5, junctionFrom: "Beispiel 1" } });
    expect(m.situations[1]).toEqual({ id: "frei:1", sourceFamily: "frei", headline: "Bleibt wie gelesen" });
    expect(m.motorway.events[0]).toEqual({ id: "beispiel-001", kind: "closure", title: "Beispielbaustelle 1", siteIds: ["beispiel-001"], jam: { endText: "Beispiel 1" }, lat: 50.5 });
    expect(m.motorway.plannedNow[0]).toEqual({ family: "roadworks_akd", id: "beispiel-002", kind: "maintenanceWorks", name: "Beispielbaustelle 2" });
    expect((bodies["getRoadSituation"] as { data: unknown }).data).toEqual(m.situations[0]);
    expect(requests["getRoadSituation"]).toBe("/v1/road-situations/autobahn:beispiel-001");
    expect(JSON.stringify(bodies)).not.toMatch(/Hierdorf|Dortheim|erfunden-1|erfunden-9|Kreuz Erfunden/u);
  });

  it("gives a board's forecasts the fixed delays, no expected time without one, and the last rows the cancellations", () => {
    const d = (applyRules(RAW, {}).bodies["listStationDepartures"] as { data: { departures: Record<string, unknown>[] } }).data.departures;
    expect(d.map((x) => [x["delayMin"], x["expectedAt"], x["cancelled"]])).toEqual([
      [DELAYS[0], "2030-01-01T10:00:00Z", false],
      [null, null, false],
      [DELAYS[1], "2030-01-01T10:16:00Z", true],
    ]);
  });

  it("cuts the punctuality to the national row and the ten cities, the OpenStreetMap lists under 100 features, and a lorry occupancy figure", () => {
    const { bodies, notes } = applyRules(RAW, {});
    expect((bodies["getNationalSummary"] as { data: { punctuality: unknown[] } }).data.punctuality).toEqual([{ code: "de" }, { code: "05315" }]);
    expect(osmFeatures(RAW["listParkingOptions"])).toBe(123);
    expect(osmFeatures(bodies["listParkingOptions"])).toBe(6);
    expect(Object.values(bodies).reduce<number>((a, b) => a + osmFeatures(b), 0)).toBeLessThanOrEqual(OSM_MAX_FEATURES);
    expect((bodies["listMotorwayParking"] as { data: { occupancy: unknown }[] }).data.map((r) => r.occupancy)).toEqual([null, { free: 1, total: 2 }]);
    expect(notes.map((n) => n.rule)).toEqual(expect.arrayContaining(RULES.filter((r) => r.id !== "no-contact-data-no-credential").map((r) => r.id)));
  });

  it("gives a private person's family a pseudonymous key wherever it occurs, found by the publisher and placed by the new key", () => {
    const pairs = privateFamilies(RAW);
    const [einsDyn, einsStat, zwei] = [pairs.get("afir_eins_erfunden_dyn") ?? "", pairs.get("afir_eins_erfunden_stat") ?? "", pairs.get("afir_zwei_erfundene_stat") ?? ""];
    expect([...pairs.keys()]).toEqual(["afir_eins_erfunden_dyn", "afir_eins_erfunden_stat", "afir_zwei_erfundene_stat"]);
    expect([einsDyn, einsStat, zwei].every((k) => PSEUDONYM.test(k))).toBe(true);
    expect(einsDyn.replace(/_dyn$/u, "")).toBe(einsStat.replace(/_stat$/u, ""));
    expect([einsStat, zwei].sort()).toEqual(["afir_privatperson_1_stat", "afir_privatperson_2_stat"]);
    const { bodies, requests } = applyRules(RAW, { getFuelStation: "/v1/charging-options/afir_zwei_erfundene_stat:1" });
    const reg = bodies["listSources"] as { data: { family: string }[]; meta: { attribution: { family: string }[]; freshness: { family: string }[]; notesByFamily: Record<string, unknown> } };
    const order = ["afir_aaa_stat", "afir_mmm_stat", ...[einsDyn, einsStat, zwei].sort(), "afir_zzz_stat"];
    expect(reg.data.map((r) => r.family)).toEqual(order);
    expect(reg.meta.attribution.map((r) => r.family)).toEqual(order);
    expect(reg.meta.freshness.map((r) => r.family)).toEqual(order);
    expect(reg.meta.notesByFamily).toEqual({ [zwei]: ["eine Notiz"] });
    expect(requests["getFuelStation"]).toBe(`/v1/charging-options/${zwei}:1`);
    expect(JSON.stringify(bodies)).not.toMatch(/eins_erfunden|zwei_erfundene/u);
    expect(noticeOf(bodies, "2030-01-01")).not.toMatch(/erfunden/u);
    expect(noticeOf(bodies, "2030-01-01")).toContain(`${einsDyn}: Ladepunkte: Privatperson via Mobilithek, CC0 1.0`);
  });

  it("numbers the persons by what their rows hold, not by the alphabet of their keys: the same rows under other keys keep their numbers", () => {
    const row = (family: string, staleAfterS: number) => ({ family, publisher: "AFIR Ladepunkte (statisch): Privatperson", staleAfterS });
    const numbers = (names: readonly string[]): string[] => {
      const pairs = privateFamilies({ listSources: { data: names.map((n, i) => row(`afir_${n}_stat`, (i + 1) * 100)) } });
      return names.map((n) => pairs.get(`afir_${n}_stat`) ?? "");
    };
    const forward = numbers(["anna_erfunden", "berta_erfunden", "carla_erfunden", "dora_erfunden", "emma_erfunden"]);
    expect(numbers(["zoe_erfunden", "yara_erfunden", "xenia_erfunden", "wanda_erfunden", "vera_erfunden"])).toEqual(forward);
    expect([...forward].sort()).toEqual([1, 2, 3, 4, 5].map((n) => `afir_privatperson_${n}_stat`));
    expect(forward).not.toEqual([...forward].sort());
  });

  it("finds a private person's key without its feed suffix too, plain and URL-encoded (invented keys)", () => {
    const keys = ["afir_eins_erfunden_stat", "afir_größe erfunden_dyn"];
    const texts = {
      "whole.json": "afir_eins_erfunden_stat",
      "bare.json": '{"url":"https://example.org/quelle/afir_eins_erfunden?seite=2"}',
      "encoded.json": "quelle=afir_gr%C3%B6%C3%9Fe%20erfunden_dyn",
      "encoded-bare.json": "quelle=afir_gr%C3%B6%C3%9Fe%20erfunden&seite=2",
      "encoded-lower.json": "quelle=afir_gr%c3%b6%c3%9fe%20erfunden",
      "clean.json": "afir_privatperson_1_stat, afir_eins, erfunden",
    };
    expect(privateKeysLeft(texts, keys)).toEqual(["whole.json", "bare.json", "encoded.json", "encoded-bare.json", "encoded-lower.json"]);
    const leaky: ReadResult = { ...READ, skipped: { getRoadSituation: "the page of afir_zwei_erfundene names no row" } };
    expect(() => corpusOf(leaky)).toThrow(/private person's recorded family key is left in RECORDED\.json/u);
  });

  it("refuses to write while a private person's recorded key is left anywhere: a file, the NOTICE or the frame (an invented key)", () => {
    expect(privateKeysLeft({ "a.json": '{"note":"siehe afir_eins_erfunden_stat"}', NOTICE: "nichts", "RECORDED.json": "afir_zwei_erfundene_stat" }, ["afir_eins_erfunden_stat", "afir_zwei_erfundene_stat"])).toEqual(["a.json", "RECORDED.json"]);
    expect(corpusOf(READ).privateKeys).toEqual(["afir_eins_erfunden_dyn", "afir_eins_erfunden_stat", "afir_zwei_erfundene_stat"]);
    const leaky: ReadResult = { ...READ, skipped: { getRoadSituation: "the answer of afir_zwei_erfundene_stat names no row" } };
    expect(() => corpusOf(leaky)).toThrow(/private person's recorded family key is left in RECORDED\.json/u);
    const corpus = corpusOf(READ);
    const current = { recorded: { recordedAt: "2029-06-01T00:00:00Z", requests: {}, notRecorded: { getWatch: "asked by afir_eins_erfunden_dyn" } }, bodies: {} };
    expect(() => mergeOf(current, corpus, ["listSources"])).toThrow(/left in RECORDED\.json/u);
    expect(mergeOf({ ...current, recorded: { ...current.recorded, notRecorded: {} } }, corpus, ["listSources"]).files["RECORDED.json"]).not.toMatch(/erfunden/u);
  });

  it("refuses a private person's family that keeps another key (the check reads the publisher, no list of names)", () => {
    const rule = RULES.find((r) => r.id === "private-person-family-pseudonymous");
    expect(rule?.breaches({ listSources: { data: [{ family: "afir_irgendwer_stat", publisher: "AFIR Ladepunkte (statisch): Privatperson" }, { family: "afir_privatperson_7_dyn", publisher: "Privatperson" }, { family: "afir_firma_stat", publisher: "Firma GmbH" }] } })).toEqual(["listSources: a private person's family keeps its recorded key"]);
    expect(PSEUDONYM.test("afir_privatperson_12_stat")).toBe(true);
  });

  it("refuses an e-mail address, an IP address and a credential (invented values)", () => {
    const refuse = RULES.find((r) => r.id === "no-contact-data-no-credential");
    expect(refuse?.breaches({ a: { data: { note: "frag jemand@example.org" } }, b: { data: { host: "192.0.2.7" } }, c: { data: { h: "Bearer abc" } }, d: { data: { version: "2.19.0", extent: "50.1,7.2,50.3,7.4" } } })).toEqual(["a: an e-mail address", "b: an IP address", "c: a credential"]);
  });

  it("does not change the read it was given", () => {
    const before = JSON.stringify(RAW);
    applyRules(RAW, {});
    expect(JSON.stringify(RAW)).toBe(before);
  });
});

describe("the write step", () => {
  it("writes the same bytes for the same read: keys sorted, one line, the frame beside", () => {
    const a = corpusOf(READ);
    expect(corpusOf(READ).files).toEqual(a.files);
    expect(stable({ b: 1, a: { d: [{ z: 1, y: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[{"y":2,"z":1}]},"b":1}\n');
    expect(Object.keys(a.files).sort()).toEqual([...Object.keys(RAW).map((id) => `${id}.json`), "NOTICE", "RECORDED.json"].sort());
    expect(a.recorded).toMatchObject({ recordedAt: "2030-01-01T00:00:00Z", recorderVersion: RECORDER_VERSION, apiVersion: "9.9.9", contractVersion: "0.9" });
    expect((a.recorded["notRecorded"] as Record<string, string>)["listPois"]).toContain("404");
    expect(Object.keys(a.recorded["rules"] as object)).toEqual(RULES.map((r) => r.id));
    expect(a.files["NOTICE"]).toContain("recorded on 2030-01-01");
    expect(a.files["NOTICE"]).toContain("tankerkoenig: Erfundene Zeile");
  });

  it("refuses to write a corpus the rules leave a breach in", () => {
    const leaky: ReadResult = { ...READ, bodies: { ...RAW, getWatch: { data: { note: "frag jemand@example.org" } } }, requests: { ...READ.requests, getWatch: { request: "/v1/watch", status: 200 } } };
    expect(() => corpusOf(leaky)).toThrow(/breach/u);
  });
});

describe("a write of named operations only", () => {
  const current = { recorded: { comment: "the frame stays", recordedAt: "2029-06-01T00:00:00Z", apiVersion: "1.0.0", requests: { getWatch: "/v1/watch", listFuelOptions: "/old" }, notRecorded: { getFuelStation: "was not recorded" } }, bodies: { getWatch: { data: {}, meta: { attribution: [{ family: "frei", text: "Freie Zeile" }] } }, listFuelOptions: { data: [] } } };

  it("replaces those answers alone, names each with its instant, API version and rules, and makes the NOTICE from all", () => {
    const corpus = corpusOf(READ);
    const m = mergeOf(current, corpus, ["listFuelOptions", "getFuelStation"]);
    expect(Object.keys(m.files).sort()).toEqual(["NOTICE", "RECORDED.json", "getFuelStation.json", "listFuelOptions.json"]);
    expect(m.files["listFuelOptions.json"]).toBe(corpus.files["listFuelOptions.json"]);
    expect(m.recorded).toMatchObject({ comment: "the frame stays", recordedAt: "2029-06-01T00:00:00Z", apiVersion: "1.0.0", notRecorded: {} });
    expect(m.recorded["requests"]).toEqual({ getFuelStation: "/v1/fuel-options/00000000-0000-4000-8000-000000000001", getWatch: "/v1/watch", listFuelOptions: "/v1/listFuelOptions" });
    expect((m.recorded["operations"] as Record<string, unknown>)["listFuelOptions"]).toEqual({ recordedAt: "2030-01-01T00:00:00Z", recorderVersion: RECORDER_VERSION, apiVersion: "9.9.9", contractVersion: "0.9", applied: ["fuel-rows-synthetic: 1 row(s) and 0 price figure(s) synthetic"] });
    expect(m.files["NOTICE"]).toContain("recorded on 2029-06-01, and recorded again later: getFuelStation on 2030-01-01, listFuelOptions on 2030-01-01 (see RECORDED.json)");
    expect(m.files["NOTICE"]).toContain("frei: Freie Zeile");
    expect(m.files["NOTICE"]).toContain("tankerkoenig: Erfundene Zeile");
    expect(mergeOf(current, corpus, ["listFuelOptions", "getFuelStation"]).files).toEqual(m.files);
  });

  it("refuses an operation the read did not answer", () => {
    expect(() => mergeOf(current, corpusOf(READ), ["listPois"])).toThrow(/listPois/u);
  });
});

describe("the committed corpus", () => {
  const files = readdirSync(CORPUS_DIR).filter((f) => f.endsWith(".json") && f !== "RECORDED.json");
  const text = (f: string): string => readFileSync(`${CORPUS_DIR}${f}`, "utf8");
  const bodies: Record<string, unknown> = Object.fromEntries(files.map((f) => [f.slice(0, -5), JSON.parse(text(f)) as unknown]));
  const recorded = JSON.parse(text("RECORDED.json")) as { recorderVersion?: number; requests: Record<string, string>; rules: Record<string, string>; operations?: Record<string, { recordedAt: string; recorderVersion: number; apiVersion: string }> };
  /** The answers the recorder wrote: all of them after a whole write, else the ones `operations` names. */
  const written = recorded.recorderVersion === undefined ? Object.keys(recorded.operations ?? {}) : Object.keys(bodies);

  it("names every answer, and every rule as the code has it", () => {
    expect(Object.keys(recorded.requests).sort()).toEqual(Object.keys(bodies).sort());
    expect(recorded.rules).toEqual(Object.fromEntries(RULES.map((r) => [r.id, r.reason])));
  });

  it("names every answer with the request the recorder asks: REQUESTS, or for the two asked by a recorded id its synthetic id", () => {
    const made: Readonly<Record<string, RegExp>> = { getFuelStation: /^\/v1\/fuel-options\/00000000-0000-4000-8000-\d{12}$/u, getRoadSituation: /^\/v1\/road-situations\/autobahn:beispiel-\d{3}$/u };
    expect(Object.keys(recorded.requests).sort()).toEqual(Object.keys(REQUESTS).sort());
    for (const [id, request] of Object.entries(recorded.requests)) {
      const asked = REQUESTS[id];
      if (typeof asked === "string") expect(request, id).toBe(asked);
      else expect(request, id).toMatch(made[id] ?? /^$/u);
    }
  });

  it("names every answer recorded again later in the NOTICE, with its day", () => {
    const first = text("NOTICE").split("\n")[2] ?? "";
    for (const [id, frame] of Object.entries(recorded.operations ?? {})) expect(first).toContain(`${id} on ${frame.recordedAt.slice(0, 10)}`);
  });

  it("holds the recorder's answers in the recorder's format, each with its instant and API version", () => {
    expect(written.length).toBeGreaterThan(0);
    for (const id of written) {
      expect(text(`${id}.json`), id).toBe(stable(bodies[id]));
      const frame = recorded.operations?.[id];
      if (frame === undefined) continue;
      expect(frame.recorderVersion, id).toBe(RECORDER_VERSION);
      expect(frame.apiVersion, id).toMatch(/^\d+\.\d+\.\d+$/u);
      expect((bodies[id] as { meta: { generatedAt: string } }).meta.generatedAt.slice(0, 10), id).toBe(frame.recordedAt.slice(0, 10));
    }
  });

  it("breaks no rule in the recorder's answers: no recorded fuel row, restricted road text, live departure, lorry occupancy, contact datum or credential", () => {
    expect(breachesOf(Object.fromEntries(written.map((id) => [id, bodies[id]])))).toEqual([]);
  });
});

describe("the raw directory lies outside the repository, however it is spelled", () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "vf-rawdir-")));
  const repo = join(base, "repo");
  const sibling = join(base, "repo-daten");
  const outside = join(base, "ausserhalb");
  for (const d of [join(repo, "packages"), sibling, outside]) mkdirSync(d, { recursive: true });
  symlinkSync(join(repo, "packages"), join(outside, "hinein"));
  symlinkSync(repo, join(base, "wurzel"));
  symlinkSync(join(base, "gibt-es-nicht"), join(outside, "leer"));
  afterAll(() => rmSync(base, { recursive: true, force: true }));
  const refused = /must be outside the repository/u;

  it("refuses a relative path that lands inside", () => {
    expect(() => rawDirOf("roh", repo, repo)).toThrow(refused);
    expect(() => rawDirOf("./packages/../roh", repo, repo)).toThrow(refused);
    expect(() => rawDirOf("repo/roh", repo, base)).toThrow(refused);
  });

  it("refuses a path that comes back in through ..", () => {
    expect(() => rawDirOf(join(outside, "..", "repo", "roh"), repo)).toThrow(refused);
    expect(() => rawDirOf("../repo/roh", repo, sibling)).toThrow(refused);
    expect(() => rawDirOf(`${sibling}/../repo`, repo)).toThrow(refused);
  });

  it("refuses a symbolic link into the repository, and a root that is itself named through a link", () => {
    expect(() => rawDirOf(join(outside, "hinein"), repo)).toThrow(refused);
    expect(() => rawDirOf(join(outside, "hinein", "noch", "nicht", "da"), repo)).toThrow(refused);
    expect(() => rawDirOf(join(base, "wurzel", "roh"), repo)).toThrow(refused);
    expect(() => rawDirOf(join(repo, "roh"), join(base, "wurzel"))).toThrow(refused);
    expect(() => rawDirOf(join(outside, "leer", "roh"), repo)).toThrow(/link that points nowhere/u);
  });

  it("refuses the root itself, in any spelling of it", () => {
    expect(() => rawDirOf(repo, repo)).toThrow(refused);
    expect(() => rawDirOf(`${repo}/`, repo)).toThrow(refused);
    expect(() => rawDirOf(".", repo, repo)).toThrow(refused);
    expect(() => rawDirOf(join(base, "REPO", "roh"), repo)).toThrow(refused);
  });

  it("allows a sibling whose name starts with the root's name, and answers with the resolved path", () => {
    expect(rawDirOf(sibling, repo)).toBe(sibling);
    expect(rawDirOf("../repo-daten", repo, repo)).toBe(sibling);
    expect(rawDirOf(join(repo, "..", "repo-daten", "roh"), repo)).toBe(join(sibling, "roh"));
    expect(rawDirOf(base, repo)).toBe(base);
  });

  it("refuses a directory inside any git checkout: a clone's .git directory, a worktree's .git file; a plain directory is allowed", () => {
    const clone = join(base, "klon");
    const worktree = join(base, "arbeitsbaum");
    const plain = join(base, "schlicht");
    for (const d of [join(clone, ".git"), join(clone, "tief", "tiefer"), worktree, plain]) mkdirSync(d, { recursive: true });
    writeFileSync(join(worktree, ".git"), "gitdir: /nirgends\n");
    symlinkSync(join(clone, "tief"), join(plain, "hinein"));
    const checkout = /must be outside every git checkout/u;
    expect(() => rawDirOf(clone, repo)).toThrow(checkout);
    expect(() => rawDirOf(join(clone, "tief", "tiefer"), repo)).toThrow(checkout);
    expect(() => rawDirOf(join(clone, "neu", "roh"), repo)).toThrow(checkout);
    expect(() => rawDirOf(worktree, repo)).toThrow(checkout);
    expect(() => rawDirOf(join(worktree, "neu", "roh"), repo)).toThrow(checkout);
    expect(() => rawDirOf(join(plain, "hinein", "roh"), repo)).toThrow(checkout);
    expect(rawDirOf(plain, repo)).toBe(plain);
    expect(rawDirOf(join(plain, "neu", "roh"), repo)).toBe(join(plain, "neu", "roh"));
  });

  it("judges a directory that does not exist yet by its nearest existing ancestor", () => {
    expect(rawDirOf(join(outside, "neu", "tiefer"), repo)).toBe(join(outside, "neu", "tiefer"));
    expect(rawDirOf("neu/tiefer", repo, outside)).toBe(join(outside, "neu", "tiefer"));
    expect(() => rawDirOf(join(repo, "neu", "tiefer"), repo)).toThrow(refused);
    expect(() => rawDirOf(join(repo, "packages", "..neu"), repo)).toThrow(refused);
  });
});
