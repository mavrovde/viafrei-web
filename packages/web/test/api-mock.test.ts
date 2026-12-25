/**
 * The API mock and the site's proposals (viafrei-web#13).
 *
 * `fixtures/api-openapi.json` is viafrei-api's own document (api/openapi.json), copied byte for byte at the commit
 * `src/generated/api-operations.ts` names (ecee25e5, after release 2.4.1). Its examples
 * are the API's documentation examples, NOT production answers (the families `roads_alpha`, ... are synthetic), so the
 * mock answers with the recorded production answers of `fixtures/api-snapshots/` wherever one was recorded, else with
 * the synthetic answers of `fixtures/api-unrecorded.json` (what the contract took from the proposals after the
 * recording), else with the document's example.
 *
 * `fixtures/api-proposed.json` is the site's: what it asks the API to add, each operation and field marked
 * `x-proposed` with its meaning and its source in today's site. Its examples are synthetic as well.
 */
import { afterEach, describe, expect, it } from "vitest";
import { API_GET_OPERATIONS, PENDING_GET_OPERATIONS, PENDING_GET_PARAMETERS, RELEASED_GET_OPERATIONS, apiUrlOf, type ApiGetPath } from "../src/api/client.js";
import { PLACE_CARDS_DEADLINE, PLACE_CARDS_PATH } from "../src/api/place-cards.js";
import { PENDING_KEY_PARAMETERS, PROPOSED_QUERY, keyNotFound } from "../src/api/pending-operations.js";
import { readFileSync, readdirSync } from "node:fs";
import { API_BASE, OPS, PROPOSED_CHANGES, RELEASE_A, PROPOSED, RECORDED, RELEASED, UNRECORDED, createApiMock, exampleOf, opById, PROPOSED_FIELDS, rowsOf, snapshotOf, withAddedFields } from "./api-mock.js";

type Schema = { readonly properties?: Readonly<Record<string, Schema & { readonly "x-proposed"?: boolean; readonly "x-source"?: string; readonly description?: string }>>; readonly "x-proposed"?: boolean };

const mocks: ReturnType<typeof createApiMock>[] = [];
const mock = (o?: Parameters<typeof createApiMock>[0]) => {
  const m = createApiMock(o);
  mocks.push(m);
  return m;
};
afterEach(() => {
  for (const m of mocks.splice(0)) m.assertClean();
});

describe("the mock answers the contract and nothing else", () => {
  it("answers an operation's recorded answer, else its unrecorded synthetic one, else its first example, and 404 for a proposed one until a test offers it", async () => {
    const m = mock();
    const get = (path: string) => m.fetch(`${API_BASE}${path}`, { headers: {}, signal: AbortSignal.timeout(1000) });
    const r = await get("/v1/germany");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(snapshotOf("getNationalSummary"));
    expect(await (await get("/v1/germany/now?needs=jams")).json()).toEqual(UNRECORDED.answers["getGermanyNow"]?.["example"]?.value);
    expect(await (await get("/v1/driving-rules?topic=winter_tyres")).json()).toEqual(exampleOf("getDrivingRules"));
    // released in 2.7.1: the towns below a road answer the contract's example, no longer a proposal's 404
    expect((await get("/v1/motorways/A3/places")).status).toBe(200);
    expect(m.calls.map((c) => c.operationId)).toEqual(["getNationalSummary", "getGermanyNow", "getDrivingRules", "listMotorwayPlaces"]);
  });

  it("refuses an undeclared or empty parameter with 400, and records an unmatched path for assertClean", async () => {
    const m = createApiMock();
    expect((await m.fetch(`${API_BASE}/v1/germany?nope=1`, { headers: {}, signal: AbortSignal.timeout(1000) })).status).toBe(400);
    expect((await m.fetch(`${API_BASE}/v1/germany/now?needs=`, { headers: {}, signal: AbortSignal.timeout(1000) })).status).toBe(400);
    await expect(m.fetch(`${API_BASE}/v1/no-such-read`, { headers: {}, signal: AbortSignal.timeout(1000) })).rejects.toThrow(/no operation answers/);
    expect(m.refused).toEqual(["getNationalSummary: nope", "getGermanyNow: needs"]);
    expect(() => m.assertClean()).toThrow(/unmatched .*no-such-read/);
  });

  it("refuses a value outside the contract's enum with 400 (lesson §345), a list's items one by one", async () => {
    const m = createApiMock({ respond: { listPlaces: () => ({ status: 200, body: { data: [], meta: {} } }), listNearby: () => ({ status: 200, body: { data: [], meta: {} } }) } });
    const get = async (u: string) => (await m.fetch(`${API_BASE}${u}`, { headers: {}, signal: AbortSignal.timeout(1000) })).status;
    expect(await get("/v1/places?q=Berlin&kind=locality")).toBe(200);
    expect(await get("/v1/places?q=Berlin&kind=nope")).toBe(400);
    expect(await get("/v1/nearby?at=52.5,13.4&categories=fuel,charging")).toBe(200);
    expect(await get("/v1/nearby?at=52.5,13.4&categories=fuel,nope")).toBe(400);
    expect(m.refused).toEqual(["listPlaces: kind", "listNearby: categories"]);
  });

  it("serves what Release A took into the contract with nothing offered: the 22 languages, the POI and the national fuel", async () => {
    const today = createApiMock();
    const get = (m: ReturnType<typeof createApiMock>, p: string) => m.fetch(`${API_BASE}${p}`, { headers: {}, signal: AbortSignal.timeout(1000) }).then((r) => r.status);
    expect(await get(today, "/v1/place-cards?at=50.9,6.9&lang=ru")).toBe(200);
    expect(await get(today, "/v1/road-conditions?at=50.9,6.9&lang=lv")).toBe(200);
    expect(await get(today, "/v1/road-conditions?at=50.9,6.9&lang=xx")).toBe(400);
    expect(await get(today, "/v1/pois/4711")).toBe(200);
    expect(await get(today, "/v1/fuel/national")).toBe(200);
    // the contract holds every widening and every parameter the proposals asked for: the catalogue's kinds, with the
    // parted fuel and stops sitemaps' two, and the time the cards' caller waits (viafrei-api 2.22.0)
    expect(Object.keys(PROPOSED_CHANGES)).toEqual([]);
    expect(PROPOSED_QUERY).toEqual({ listSpeedCameras: ["cursor"] });
    const declared = (path: string, name: string) => {
      const op = RELEASED.paths[path]?.["get"] as { readonly parameters?: readonly { readonly name?: string; readonly schema?: Readonly<Record<string, unknown>> }[] } | undefined;
      return op?.parameters?.find((p) => p.name === name)?.schema;
    };
    expect(declared("/v1/catalogue/{kind}", "kind")?.["enum"]).toEqual(["stations", "places", "charging", "roads", "states", "exits", "fuel", "stops"]);
    const budget = declared(PLACE_CARDS_PATH, PLACE_CARDS_DEADLINE.param);
    expect(budget).toMatchObject({ type: "integer", minimum: 100, maximum: PLACE_CARDS_DEADLINE.maxMs });
    // the document's floor is the lowest an API may be set to; its text names the default run time's, which the site keeps to
    expect(String(budget?.["description"])).toContain(`(${String(PLACE_CARDS_DEADLINE.minMs)} by default)`);
    expect(await get(today, "/v1/place-cards?at=50.9,6.9&time_budget_ms=1200")).toBe(200);
    const params = (PROPOSED as unknown as { "x-proposed-parameters": Readonly<Record<string, unknown>> })["x-proposed-parameters"];
    for (const k of RELEASE_A) expect(PROPOSED_CHANGES[k] ?? params[k] ?? OPS.find((o) => o.operationId === k)?.proposed, k).toBeTruthy();
  });

  it("matches a literal segment before a parameter", async () => {
    const m = mock();
    await m.fetch(`${API_BASE}/v1/places/coverage`, { headers: {}, signal: AbortSignal.timeout(1000) });
    await m.fetch(`${API_BASE}/v1/places/0911/overview`, { headers: {}, signal: AbortSignal.timeout(1000) });
    expect(m.calls.map((c) => c.operationId)).toEqual(["getPlacesCoverage", "getPlaceOverview"]);
  });
});

describe("the site's client against the API's document", () => {
  it("knows only operations the document holds, with parameters it declares (the proposed ones from api-proposed.json)", () => {
    for (const [path, op] of Object.entries(API_GET_OPERATIONS) as [ApiGetPath, (typeof API_GET_OPERATIONS)[ApiGetPath]][]) {
      const m = OPS.find((o) => o.path === path);
      expect(m, path).toBeDefined();
      expect(m?.operationId, path).toBe(op.operationId);
      for (const q of op.query) expect(m?.query, `${path} ${q}`).toContain(q);
    }
  });

  it("lists exactly the proposed paths as pending, and none the released document already holds", () => {
    expect(Object.keys(PENDING_GET_OPERATIONS).sort()).toEqual(Object.keys(PROPOSED.paths).sort());
    const pending: Readonly<Record<string, { readonly operationId: string; readonly query: readonly string[] }>> = PENDING_GET_OPERATIONS;
    for (const [path, entry] of Object.entries(pending)) {
      expect(RELEASED.paths[path], `${path} is released: delete it from pending-operations.ts`).toBeUndefined();
      expect(RELEASED_GET_OPERATIONS).not.toHaveProperty(path);
      const op = opById(entry.operationId);
      expect(op.proposed).toBe(true);
      expect([...op.query].sort()).toEqual([...entry.query].sort());
    }
    expect(apiUrlOf(API_BASE, "/v1/germany/now", { needs: "jams,station" }, "en")).toBe(`${API_BASE}/v1/germany/now?needs=jams%2Cstation&lang=en`);
  });

  it("sends a proposed parameter only where the proposals hold it, on a released operation that does not declare it", () => {
    const proposals = (PROPOSED as unknown as { "x-proposed-parameters": Readonly<Record<string, unknown>> })["x-proposed-parameters"];
    for (const [path, e] of Object.entries(PENDING_GET_PARAMETERS as Readonly<Record<string, { readonly operationId: string; readonly query: readonly string[] }>>)) {
      const released = (RELEASED_GET_OPERATIONS as Readonly<Record<string, { operationId: string; query: readonly string[] }>>)[path];
      expect(released?.operationId, path).toBe(e.operationId);
      for (const q of released?.query ?? []) expect(e.query, `${path} keeps ${q}`).toContain(q);
      const added = e.query.filter((q) => !(released?.query ?? []).includes(q));
      expect(added, path).toEqual(PROPOSED_QUERY[e.operationId]);
      for (const n of added) expect(proposals, `${e.operationId}.${n}`).toHaveProperty([`${e.operationId}.${n}`]);
    }
  });

  it("reads a 404 for a stable key as unavailable exactly while the proposals hold that key parameter", () => {
    const proposals = (PROPOSED as unknown as { "x-proposed-parameters": Readonly<Record<string, unknown>> })["x-proposed-parameters"];
    const released = Object.values(RELEASED_GET_OPERATIONS as Readonly<Record<string, { operationId: string; path: readonly string[] }>>);
    // the proposals that widen a released operation's PATH parameter, by operation id
    const keys = Object.fromEntries(
      Object.keys(proposals)
        .map((k) => k.split("."))
        .filter(([op, name]) => released.some((r) => r.operationId === op && r.path.includes(name ?? "")))
        .map(([op, name]) => [op, name]),
    );
    expect(PENDING_KEY_PARAMETERS).toEqual(keys);
    for (const op of Object.keys(keys)) expect(keyNotFound(op), op).toBe("unavailable");
    // the contract at ecee25e5 takes the slugs: a 404 for one is the 404 page
    for (const op of ["getPlaceOverview", "getStationPage", "listStationDepartures", "listStationFacilities", "getChargingSite", "getMotorwayConditions"]) expect(keyNotFound(op), op).toBe("missing");
  });

  it("gives every proposed schema and field its meaning and its source in today's site", () => {
    const fields: string[] = [];
    const walk = (s: Schema, at: string): void => {
      for (const [k, v] of Object.entries(s.properties ?? {})) {
        if (v["x-proposed"] === true) {
          fields.push(`${at}.${k}`);
          expect(v.description, `${at}.${k}`).toMatch(/\w/);
          expect(v["x-source"], `${at}.${k}`).toMatch(/main app's digest/);
        }
        walk(v, `${at}.${k}`);
      }
    };
    const schemas = (PROPOSED.components?.schemas ?? {}) as Readonly<Record<string, Schema>>;
    for (const [name, s] of Object.entries(schemas)) {
      expect(s["x-proposed"], name).toBe(true);
      expect(RELEASED.components?.schemas?.[name], `${name} is released`).toBeUndefined();
      walk(s, name);
    }
    // the proposed paths' schemas are proposed whole; a field proposed for a released schema is an x-proposed-field
    expect(fields).toEqual([]);
    // Fields proposed for schemas the released document already holds ("Meta" is every answer's meta).
    const extra = (PROPOSED as { "x-proposed-fields"?: Readonly<Record<string, { description?: string; "x-source"?: string }>> })["x-proposed-fields"] ?? {};
    expect(Object.keys(extra).length).toBeGreaterThanOrEqual(1);
    for (const [k, v] of Object.entries(extra)) {
      // <Schema>.<field>, or <Schema>.<property>.<field> for a field of a released property's object.
      const [schema, ...path] = k.split(".");
      const field = path.pop() ?? "";
      if (schema !== "Meta") expect(RELEASED.components?.schemas?.[schema ?? ""], `${k}: no released schema`).toBeDefined();
      const props = (RELEASED.components?.schemas?.[schema ?? ""] as Schema | undefined)?.properties ?? {};
      if (path.length === 0) expect(props[field], `${k} is released`).toBeUndefined();
      else expect(props[path[0] ?? ""], `${k}: ${path.join(".")} is a released property`).toBeDefined();
      expect(v.description, k).toMatch(/\w/u);
      expect(v["x-source"], k).toMatch(/main app's digest/u);
    }
    // Operations, parameters and fixes beside them: each says what it means and where the site shows it today.
    const doc = PROPOSED as unknown as Readonly<Record<string, Readonly<Record<string, unknown>> | undefined>>;
    const released = new Set(Object.values(RELEASED.paths).flatMap((p) => Object.values(p ?? {}).map((o) => (o as { operationId?: string }).operationId)));
    for (const [k, v] of Object.entries(doc["x-proposed-operations"] ?? {})) {
      expect(k, k).toMatch(/^(?:GET|POST) \/v1\//u);
      expect(Object.keys(RELEASED.paths), `${k} is released`).not.toContain(k.split(" ")[1]);
      expect((v as { description?: string }).description, k).toMatch(/\w/u);
      expect((v as { "x-source"?: string })["x-source"], k).toMatch(/main app's digest/u);
    }
    for (const [k, v] of Object.entries(doc["x-proposed-parameters"] ?? {})) {
      const [id, name] = k.split(".");
      expect(released.has(id), `${k}: no released operation`).toBe(true);
      expect(opById(id ?? "").query.filter((q) => !opById(id ?? "").proposedQuery.includes(q)), `${k} is released`).not.toContain(name);
      expect((v as { description?: string }).description, k).toMatch(/\w/u);
    }
    for (const [k, v] of Object.entries(doc["x-api-fixes"] ?? {})) expect((v as { description?: string }).description, k).toMatch(/\w/u);
    // The API is shared with viafrei-mcp and never forks for the site (owner decision 8): each proposal names its consumers and
    // whether it breaks one; an additive proposal never does, and a breaking one says why.
    const tagged: [string, unknown][] = [
      ...(["x-proposed-fields", "x-proposed-operations", "x-proposed-parameters", "x-api-fixes"] as const).flatMap((s) => Object.entries(doc[s] ?? {}).map(([k, v]): [string, unknown] => [`${s} ${k}`, v])),
      ...Object.entries(PROPOSED.paths).map(([k, v]): [string, unknown] => [k, v?.["get"]]),
    ];
    for (const [k, v] of tagged) {
      const t = v as { "x-consumers"?: unknown; "x-breaksConsumers"?: unknown; "x-breaksReason"?: unknown };
      expect(t["x-consumers"], k).toSatisfy((c: unknown) => Array.isArray(c) && c.includes("web") && c.every((x) => x === "web" || x === "mcp"));
      expect(typeof t["x-breaksConsumers"], k).toBe("boolean");
      if (t["x-breaksConsumers"] === true) expect(t["x-breaksReason"], k).toMatch(/\w/u);
      // the API lane builds what is final: every proposal says whether its shape is settled
      expect(typeof (v as { "x-final"?: unknown })["x-final"], k).toBe("boolean");
    }
    // what the contract took leaves the proposals: the home's and the catalogue's operations are served
    for (const k of ["/v1/germany/now", "/v1/catalogue/{kind}"]) expect(PROPOSED.paths[k], k).toBeUndefined();
    // Plain data, never the site's page words, in what the API is asked to carry.
    for (const path of Object.keys(PROPOSED.paths)) expect(path, path).not.toMatch(/site|page|tile|board/u);
    // the proposed field's own path: the schema before it is a released name (held above; StopBoard is the API's own)
    expect(Object.keys(extra).filter((k) => /page|tile|board/iu.test(k.split(".").slice(1).join(".")))).toEqual([]);
    for (const [path, item] of Object.entries(PROPOSED.paths)) {
      const op = item?.["get"] as { "x-proposed"?: boolean; "x-source"?: string; "x-meaning"?: string };
      expect(op["x-proposed"], path).toBe(true);
      expect(op["x-source"], path).toMatch(/main app's digest/);
      expect(op["x-meaning"], path).toMatch(/\w/);
    }
  });

  it("keeps the examples' frame: every proposed example names itself synthetic", () => {
    expect(Object.keys(opById("getGermanyNow").examples).sort()).toEqual(["example"]);
    expect(Object.keys(UNRECORDED.answers).sort()).toEqual(["getFuelNational", "getGermanyNow", "getMapRailDelays", "getMotorwayAround", "getMotorwayTimeline", "getPlaceByAgs", "getPoi", "getStateFacts", "getStateTimeline", "listCatalogue", "listMotorwayCrossings", "listMotorwayFuelOptions", "listMotorwayRoadWeather", "listMotorwayWeatherWarnings", "listNeighbouringPlaces", "listRoadSituations"]);
    for (const [id, exs] of Object.entries(UNRECORDED.answers)) {
      expect(OPS.find((o) => o.operationId === id)?.proposed, `${id} is served`).toBe(false);
      expect(snapshotOf(id), `${id} is recorded: its unrecorded answer leaves`).toBeUndefined();
      for (const [k, e] of Object.entries(exs)) expect(e.summary.startsWith("SYNTHETIC"), `${id} ${k}`).toBe(true);
    }
    for (const [path, item] of Object.entries(PROPOSED.paths)) {
      const ex = (item?.["get"] as unknown as { responses: { "200": { content: { "application/json": { examples: Record<string, { summary: string }> } } } } }).responses["200"].content["application/json"].examples;
      expect(Object.keys(ex).length, path).toBeGreaterThan(0);
      for (const [k, e] of Object.entries(ex)) expect(e.summary.startsWith("SYNTHETIC"), `${path} ${k}`).toBe(true);
    }
  });

  it("gives a proposed field's example rows the API recorded, and adds only that field to them", () => {
    const withExample = Object.entries(PROPOSED_FIELDS).filter(([, f]) => f["x-example"] !== undefined);
    // ChargingSite.terms, the one proposed field with an example, is the contract's now (an UNRECORDED field)
    expect(withExample.map(([k]) => k).sort()).toEqual([]);
    for (const [k, f] of [...withExample, ...Object.entries(UNRECORDED.fields)]) {
      const ex = f["x-example"];
      if (ex === undefined) continue;
      expect(ex.summary.startsWith("SYNTHETIC"), k).toBe(true);
      const recorded = snapshotOf<{ data: unknown }>(ex.operationId);
      const rows = rowsOf(recorded, ex.rows);
      expect(rows.length, k).toBeGreaterThan(0);
      const keys = new Set(rows.map((r) => String(r[ex.by])));
      for (const v of Object.keys(ex.values)) expect(keys.has(v), `${k}: ${v} is no recorded row`).toBe(true);
      const field = k.split(".").pop() ?? "";
      const before = Object.keys(rows[0] ?? {});
      expect(before, k).not.toContain(field);
      const after = withAddedFields(ex.operationId, structuredClone(recorded), [k]);
      for (const [i, row] of rowsOf(after, ex.rows).entries()) {
        const named = Object.hasOwn(ex.values, String(row[ex.by])) || Object.hasOwn(ex, "otherwise");
        expect(Object.keys(row).sort(), `${k} row ${String(i)}`).toEqual((named ? [...Object.keys(rowsOf(recorded, ex.rows)[i] ?? {}), field] : Object.keys(rowsOf(recorded, ex.rows)[i] ?? {})).sort());
      }
    }
  });

  it("adds a field the contract serves and the recording predates: declared by the contract, never proposed", () => {
    expect(Object.keys(UNRECORDED.fields).sort()).toEqual(["AffectedStation.displayName", "AffectedStation.slug", "AreaPunctuality.slug", "BoardWindow.choices", "ChargingFamilySummary.register", "ChargingSite.bay", "ChargingSite.sourceEnded", "ChargingSite.terms", "Departure.origin", "FuelStation.address", "FuelStation.slug", "MotorwayRow.counts", "MotorwayRow.ends", "MotorwayRow.worstDelayS", "PlaceItem.slug", "Poi.id", "RoadSituation.eventKey", "RoadSituation.state", "RoadSituation.town", "StateConditionsData.roads", "Station.slug", "StopBoard.alerts", "StopBoard.lines", "StopBoard.slug", "SummaryCount.spaces"]);
    const schemas = (RELEASED.components?.schemas ?? {}) as Readonly<Record<string, Schema>>;
    for (const k of Object.keys(UNRECORDED.fields)) {
      const [schema, field] = k.split(".");
      expect(schemas[schema ?? ""]?.properties?.[field ?? ""], `${k} is declared by the contract`).toBeDefined();
      expect(PROPOSED_FIELDS[k], `${k} is still proposed`).toBeUndefined();
    }
  });
});

describe("the recorded production answers", () => {
  it("each is an operation of the document, recorded for a path and parameters it declares, in the API's envelope", () => {
    expect(Object.keys(RECORDED.requests).length).toBeGreaterThanOrEqual(40);
    expect(RECORDED.apiVersion).toMatch(/^\d+\.\d+\.\d+$/u);
    for (const [id, request] of Object.entries(RECORDED.requests)) {
      const op = opById(id);
      expect(op.proposed, id).toBe(false);
      const url = new URL(request, API_BASE);
      expect(new RegExp(`^${op.path.replace(/\{[^}]+\}/gu, "[^/]+")}$`, "u").test(url.pathname), `${id} ${request}`).toBe(true);
      for (const k of url.searchParams.keys()) expect(op.query, `${id} ${k}`).toContain(k);
      const body = snapshotOf<{ data?: unknown; meta?: { generatedAt?: string } }>(id);
      expect(body?.data, id).toBeDefined();
      // an operation recorded later than the corpus around it carries its own instant (RECORDED.json operations)
      expect(body?.meta?.generatedAt?.slice(0, 10), id).toBe((RECORDED.operations?.[id]?.recordedAt ?? RECORDED.recordedAt).slice(0, 10));
    }
  });

  it("holds no key, token, address of a machine or private host (the repository is public)", () => {
    const dir = new URL("./fixtures/api-snapshots/", import.meta.url);
    for (const f of readdirSync(dir)) {
      const text = readFileSync(new URL(f, dir), "utf8");
      expect(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/u.test(text), `${f}: an IP address`).toBe(false);
      expect(/api[_-]?key|bearer |authorization:|password|secret|localhost|svc\.cluster/iu.test(text), `${f}: a credential or private host`).toBe(false);
    }
  });
});
