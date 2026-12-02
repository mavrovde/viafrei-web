/**
 * The API mock and the site's proposals (viafrei-web#13).
 *
 * `fixtures/api-openapi.json` is viafrei-api's own document, copied byte for byte from its main branch at
 * a3df2451 (api/openapi.json, version label 1.0.0-draft). Its examples are the API's documentation examples, NOT
 * production answers (the families `roads_alpha`, ... are synthetic), so the mock answers with the recorded production
 * answers of `fixtures/api-snapshots/` wherever one was recorded.
 *
 * `fixtures/api-proposed.json` is the site's: what it asks the API to add, each operation and field marked
 * `x-proposed` with its meaning and its source in today's site. Its examples are synthetic as well.
 */
import { afterEach, describe, expect, it } from "vitest";
import { API_GET_OPERATIONS, PENDING_GET_OPERATIONS, PENDING_GET_PARAMETERS, RELEASED_GET_OPERATIONS, apiUrlOf, type ApiGetPath } from "../src/api/client.js";
import { PENDING_KEY_PARAMETERS, PROPOSED_QUERY, keyNotFound } from "../src/api/pending-operations.js";
import { readFileSync, readdirSync } from "node:fs";
import { API_BASE, OPS, PROPOSED, RECORDED, RELEASED, createApiMock, exampleOf, opById, PROPOSED_FIELDS, rowsOf, snapshotOf, withProposedFields } from "./api-mock.js";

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
  it("answers an operation's recorded answer, else its first example, and 404 for a proposed one until a test offers it", async () => {
    const m = mock();
    const r = await m.fetch(`${API_BASE}/v1/germany`, { headers: {}, signal: AbortSignal.timeout(1000) });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(snapshotOf("getNationalSummary"));
    expect(await (await m.fetch(`${API_BASE}/v1/driving-rules?topic=winter_tyres`, { headers: {}, signal: AbortSignal.timeout(1000) })).json()).toEqual(exampleOf("getDrivingRules"));
    expect((await m.fetch(`${API_BASE}/v1/germany/now?needs=jams`, { headers: {}, signal: AbortSignal.timeout(1000) })).status).toBe(404);
    const offered = mock({ offered: ["getGermanyNow"] });
    expect((await offered.fetch(`${API_BASE}/v1/germany/now?needs=jams`, { headers: {}, signal: AbortSignal.timeout(1000) })).status).toBe(200);
    expect(m.calls.map((c) => c.operationId)).toEqual(["getNationalSummary", "getDrivingRules", "getGermanyNow"]);
  });

  it("refuses an undeclared or empty parameter with 400, and records an unmatched path for assertClean", async () => {
    const m = createApiMock();
    expect((await m.fetch(`${API_BASE}/v1/germany?nope=1`, { headers: {}, signal: AbortSignal.timeout(1000) })).status).toBe(400);
    expect((await m.fetch(`${API_BASE}/v1/germany/now?needs=`, { headers: {}, signal: AbortSignal.timeout(1000) })).status).toBe(400);
    await expect(m.fetch(`${API_BASE}/internal/tiles/fuel`, { headers: {}, signal: AbortSignal.timeout(1000) })).rejects.toThrow(/no operation answers/);
    expect(m.refused).toEqual(["getNationalSummary: nope", "getGermanyNow: needs"]);
    expect(() => m.assertClean()).toThrow(/unmatched .*internal\/tiles/);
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
    for (const path of Object.keys(PENDING_GET_OPERATIONS)) {
      expect(RELEASED.paths[path], `${path} is released: delete it from pending-operations.ts`).toBeUndefined();
      expect(RELEASED_GET_OPERATIONS).not.toHaveProperty(path);
      const op = opById(PENDING_GET_OPERATIONS[path as keyof typeof PENDING_GET_OPERATIONS].operationId);
      expect(op.proposed).toBe(true);
      expect([...op.query].sort()).toEqual([...PENDING_GET_OPERATIONS[path as keyof typeof PENDING_GET_OPERATIONS].query].sort());
    }
    expect(apiUrlOf(API_BASE, "/v1/germany/now", { needs: "jams,station" }, "en")).toBe(`${API_BASE}/v1/germany/now?needs=jams%2Cstation&lang=en`);
  });

  it("sends a proposed parameter only where the proposals hold it, on a released operation that does not declare it", () => {
    const proposals = (PROPOSED as unknown as { "x-proposed-parameters": Readonly<Record<string, unknown>> })["x-proposed-parameters"];
    for (const [path, e] of Object.entries(PENDING_GET_PARAMETERS)) {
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
    expect(Object.keys(keys).length).toBeGreaterThanOrEqual(3);
    for (const op of Object.keys(keys)) expect(keyNotFound(op), op).toBe("unavailable");
    expect(keyNotFound("getMotorwayConditions")).toBe("missing");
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
    expect(fields.sort()).toEqual([
      "CatalogueEntry.category",
      "CatalogueEntry.name",
      "CatalogueEntry.sourceFamily",
      "CatalogueEntry.town",
      "GermanyNowMeta.notesByFamily",
      "NowArea.slug",
      "NowMainStation.slug",
      "NowPlace.exitSlugs",
    ]);
    // Fields proposed for schemas the released document already holds ("Meta" is every answer's meta).
    const extra = (PROPOSED as { "x-proposed-fields"?: Readonly<Record<string, { description?: string; "x-source"?: string }>> })["x-proposed-fields"] ?? {};
    expect(Object.keys(extra).length).toBeGreaterThanOrEqual(16);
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
      expect(k, k).toMatch(/^GET \/v1\//u);
      expect(Object.keys(RELEASED.paths), `${k} is released`).not.toContain(k.slice(4));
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
    // the home, the fuel page and the catalogue render from the mock: what they read is final
    for (const k of ["/v1/germany/now", "/v1/catalogue/{kind}"]) expect((PROPOSED.paths[k]?.["get"] as { "x-final"?: unknown })["x-final"], k).toBe(true);
    // Plain data, never the site's page words, in what the API is asked to carry.
    for (const path of Object.keys(PROPOSED.paths)) expect(path, path).not.toMatch(/site|page|tile|board/u);
    // the proposed field's own path: the schema before it is a released name (held above; StopBoard is the API's own)
    expect(Object.keys(extra).filter((k) => /page|tile|board/iu.test(k.split(".").slice(1).join(".")))).toEqual([]);
    const op = PROPOSED.paths["/v1/germany/now"]?.["get"] as { "x-proposed"?: boolean; "x-source"?: string; "x-meaning"?: string };
    expect(op["x-proposed"]).toBe(true);
    expect(op["x-source"]).toMatch(/main app's digest/);
    expect(op["x-meaning"]).toMatch(/\w/);
  });

  it("keeps the examples' frame: every proposed example names itself synthetic", () => {
    expect(Object.keys(opById("getGermanyNow").examples).sort()).toEqual(["example"]);
    const op = PROPOSED.paths["/v1/germany/now"]?.["get"] as unknown as { responses: { "200": { content: { "application/json": { examples: Record<string, { summary: string }> } } } } };
    for (const [k, e] of Object.entries(op.responses["200"].content["application/json"].examples)) expect(e.summary.startsWith("SYNTHETIC"), k).toBe(true);
    for (const [path, item] of Object.entries(PROPOSED.paths)) {
      const ex = (item?.["get"] as unknown as { responses: { "200": { content: { "application/json": { examples: Record<string, { summary: string }> } } } } }).responses["200"].content["application/json"].examples;
      expect(Object.keys(ex).length, path).toBeGreaterThan(0);
      for (const [k, e] of Object.entries(ex)) expect(e.summary.startsWith("SYNTHETIC"), `${path} ${k}`).toBe(true);
    }
  });

  it("gives a proposed field's example rows the API recorded, and adds only that field to them", () => {
    const withExample = Object.entries(PROPOSED_FIELDS).filter(([, f]) => f["x-example"] !== undefined);
    expect(withExample.map(([k]) => k).sort()).toEqual(["AffectedStation.displayName", "AffectedStation.slug", "AreaPunctuality.slug", "BoardWindow.choices", "ChargingSite.bay", "ChargingSite.sourceEnded", "Departure.origin", "FuelStation.address", "FuelStation.slug", "MotorwayRow.counts", "MotorwayRow.ends", "MotorwayRow.worstDelayS", "PlaceItem.slug", "Poi.id", "RoadSituation.eventKey", "StateConditionsData.roads", "Station.slug", "StopBoard.slug"]);
    for (const [k, f] of withExample) {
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
      const after = withProposedFields(ex.operationId, structuredClone(recorded), [k]);
      expect(Object.keys(rowsOf(after, ex.rows)[0] ?? {}).sort(), k).toEqual([...before, field].sort());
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
      expect(body?.meta?.generatedAt?.slice(0, 10), id).toBe(RECORDED.recordedAt.slice(0, 10));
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
