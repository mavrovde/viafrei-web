/**
 * The API plan gate (viafrei-web#63), against the API's own example of `listStatementStats`
 * (`fixtures/api-ops/listStatementStats.json`, a byte copy of viafrei-api's `api/examples/listStatementStats.json`
 * from #340, as of its commit 5cadfd8f, which adds `seqScans[].rows`). Every answer below is that example,
 * changed only where a case says so. One block per acceptance criterion; AC 1's production half is read
 * after a deploy.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BUDGETS_FILE, DEFAULT_MIN_CALLS, DEFAULT_MIN_EXERCISED, DEFAULT_REPLAN_MAX_SHARE, DEFAULT_REPLAN_MIN_CALLS, DEFAULT_RULES, rulesOf, DEFAULT_WINDOW_S, MIN_ROW_BYTES, OPS_PATH, READ_TIMEOUT_MS, SEQ_SCAN_MAX_ROWS, SRC_DIR, calledEndpoints, checkMapVersion, judge, parseAcceptedScans, parseBudgets, parseMapVersion, parseStatements, readApiVersion, readOps, readOpsFile, runGate,
  type GateRules, type OpsFetch, type StatementBudgets,
} from "../scripts/api-plan-gate.js";
import { MIN_CALLS } from "../scripts/api-statements-gen.js";

type Example = { request: string; response: { data: { window: { from: string; to: string; seconds: number }; statements: Row[] } } };
type Row = Record<string, unknown> & { name: string };
const example = JSON.parse(readFileSync(new URL("./fixtures/api-ops/listStatementStats.json", import.meta.url), "utf8")) as Example;
const clone = <T>(v: T): T => structuredClone(v);
const row = (name: string): Row => {
  const r = example.response.data.statements.find((s) => s.name === name);
  if (r === undefined) throw new Error(`the example has no ${name}`);
  return clone(r);
};

/** The example's three statements, made green: the lorry rules planned once before the window, the schema facts held. */
const greenRows = (): Record<string, Row> => ({
  api_lookup_eva: row("api_lookup_eva"),
  api_lorry_rules: { ...row("api_lorry_rules"), plans: 0, planMs: 0 },
  api_schema_facts: { ...row("api_schema_facts"), held: true, calls: 30, execMs: 6 },
});
/** The example's envelope with its rows changed: `{ name: { field: value } }`; `null` drops a row. */
const answer = (changes: Record<string, Record<string, unknown> | null> = {}, window: Record<string, unknown> = {}) => {
  const b = clone(example.response) as unknown as { data: { window: Record<string, unknown>; statements: Row[] } };
  b.data.window = { ...b.data.window, ...window };
  b.data.statements = Object.values(greenRows())
    .filter((r) => changes[r.name] !== null)
    .map((r) => ({ ...r, ...(changes[r.name] ?? {}) }));
  return b;
};
const budgets: StatementBudgets = {
  "/v1/germany": { statements: { api_lookup_eva: { execMsPerCall: 1 } } },
  "/v1/fuel-options": { statements: { api_lorry_rules: { execMsPerCall: 1 }, api_schema_facts: { execMsPerCall: 0.5 } } },
};
const called = ["/v1/fuel-options", "/v1/germany"];
/** A statement re-planned on every one of its calls, over the rule's floor: the defect rule 1 is for. */
const EVERY_CALL = { calls: 400, plans: 400 };
/**
 * The API's example is a 60 s window whose statements have a few calls each: the tests of the other rules read it
 * with that window and judge every exercised statement's figures (EX, R1). The defaults (300 s, 30 calls) have
 * tests of their own ("the min-calls floor").
 */
const EX = { PLAN_GATE_WINDOW_S: "60", PLAN_GATE_MIN_CALLS: "1" } as const;
const R1: GateRules = { ...DEFAULT_RULES, minCalls: 1 };
const run = (b: unknown, bud: StatementBudgets = budgets, c: readonly string[] = called) => judge(parseStatements(b), bud, c, R1);

describe("the contract fixture", () => {
  it("is the API's example as published, asked with windowS", () => {
    expect(example.request).toBe(`${OPS_PATH}?windowS=60`);
    const ops = parseStatements(example.response);
    expect(ops.window).toEqual({ seconds: 60, from: "2026-03-29T23:59:00Z", to: "2026-03-30T00:00:00Z" });
    expect([...ops.statements.keys()]).toEqual(["api_lookup_eva", "api_lorry_rules", "api_schema_facts"]);
    expect(ops.statements.get("api_lorry_rules")).toMatchObject({
      queryId: "-2093845712093847561", since: "2026-03-29T23:59:30Z", held: true, calls: 7, plans: 1, planMs: 0.82, execMs: 3.5,
      sharedBlocksRead: 0, tempBlocksRead: 0, tempBlocksWritten: 0, explainError: null,
      plan: [{ type: "Sort", relation: null }, { type: "Seq Scan", relation: "public.lorry_rules" }],
      seqScans: [{ relation: "public.lorry_rules", bytes: 106_496, rows: 1312 }],
    });
  });
  it("as published, is green: the lorry rules' one plan in 7 calls is under the re-plan floor; the schema facts, never called in it, were not exercised", () => {
    const v = run(example.response);
    expect(v.code).toBe(0);
    expect(v.lines.some((l) => /^ {2}api_lorry_rules +7 +1 +14\.3 %/u.test(l))).toBe(true);
    expect(v.lines.some((l) => /^ {2}api_schema_facts +0 {2}not exercised in the window$/u.test(l))).toBe(true);
    expect(v.lines).toContain("  1 statement(s) not exercised in the window: plans judged, figures not");
    expect(v.lines.some((l) => l.startsWith("?"))).toBe(false);
  });
});

describe("green", () => {
  it("no statement re-planned on most of its calls, no large scan, no temp blocks, inside its budget", () => {
    const v = run(answer());
    expect(v.code).toBe(0);
    expect(v.lines.at(-1)).toMatch(/^✓ api plan gate: 2 endpoint/u);
  });
});

describe("AC1: no statement re-planned on most of its calls (the API lane, 2026-12-17)", () => {
  it(`defaults: at least ${String(DEFAULT_REPLAN_MIN_CALLS)} calls, more than ${String(DEFAULT_REPLAN_MAX_SHARE * 100)} % of them re-planned`, () => {
    expect([DEFAULT_REPLAN_MIN_CALLS, DEFAULT_REPLAN_MAX_SHARE]).toEqual([200, 0.5]);
  });
  it("a plan on every call is red, naming the statement, the share and the limit", () => {
    const v = run(answer({ api_lookup_eva: EVERY_CALL }));
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/germany api_lookup_eva: re-planned 100.0 % (400 plans in 400 calls), over the 50.0 % allowed");
  });
  it("a live database's groups pass: 16 after an ANALYZE plus 16 connections' five custom plans in 200 calls (48 %)", () => {
    expect(run(answer({ api_lookup_eva: { calls: 200, plans: 96 } })).code).toBe(0);
  });
  it("the share boundary: half the calls passes, one plan more is red", () => {
    expect(run(answer({ api_lookup_eva: { calls: 200, plans: 100 } })).code).toBe(0);
    expect(run(answer({ api_lookup_eva: { calls: 200, plans: 101 } })).code).toBe(1);
  });
  it("the calls floor: under it a plan on every call is not judged (the custom-plan phase), at it it is", () => {
    expect(run(answer({ api_lookup_eva: { calls: 199, plans: 199 } })).code).toBe(0);
    expect(run(answer({ api_lookup_eva: { calls: 200, plans: 200 } })).code).toBe(1);
  });
  it("the settings move both limits", () => {
    const strict = { ...R1, replanMinCalls: 1, replanMaxShare: 0 };
    expect(judge(parseStatements(answer({ api_lookup_eva: { plans: 1 } })), budgets, called, strict).code).toBe(1);
    expect(judge(parseStatements(answer({ api_lookup_eva: { calls: 200, plans: 150 } })), budgets, called, { ...R1, replanMaxShare: 0.75 }).code).toBe(0);
  });
  it("each setting is read from the environment and checked; a bad one is a 2", async () => {
    expect(rulesOf({})).toEqual(DEFAULT_RULES);
    expect(rulesOf({ PLAN_GATE_REPLAN_MIN_CALLS: "50", PLAN_GATE_REPLAN_MAX_SHARE: "0", PLAN_GATE_MIN_EXERCISED: "1" })).toEqual({ minExercised: 1, minCalls: 30, replanMinCalls: 50, replanMaxShare: 0 });
    expect(rulesOf({ PLAN_GATE_MIN_CALLS: "5" }).minCalls).toBe(5);
    const env = { ...EX, VIAFREI_API_URL: "http://api.test", VIAFREI_OPS_KEY: "k" };
    const fetchImpl: OpsFetch = () => Promise.resolve({ status: 200, json: () => Promise.resolve(answer()) });
    for (const [k, bad, why] of [
      ["PLAN_GATE_MIN_CALLS", "0", "a whole number of calls, at least 1"],
      ["PLAN_GATE_MIN_CALLS", "29.5", "a whole number of calls, at least 1"],
      ["PLAN_GATE_MIN_CALLS", "", "a whole number of calls, at least 1"],
      ["PLAN_GATE_REPLAN_MIN_CALLS", "0", "a whole number of calls, at least 1"],
      ["PLAN_GATE_REPLAN_MIN_CALLS", "2.5", "a whole number of calls, at least 1"],
      ["PLAN_GATE_REPLAN_MIN_CALLS", "", "a whole number of calls, at least 1"],
      ["PLAN_GATE_REPLAN_MAX_SHARE", "1", "a share of at least 0 and under 1"],
      ["PLAN_GATE_REPLAN_MAX_SHARE", "-0.1", "a share of at least 0 and under 1"],
      ["PLAN_GATE_REPLAN_MAX_SHARE", "x", "a share of at least 0 and under 1"],
    ] as const) {
      const v = await runGate({ env: { ...env, [k]: bad }, fetchImpl, budgetsJson: JSON.stringify(budgets), called });
      expect(v, `${k}=${bad}`).toEqual({ code: 2, lines: [`✗ api plan gate: could not check — ${k} must be ${why}, got ${bad}`] });
    }
  });
});

describe("AC2: no sequential scan over 10 000 rows, no temp blocks", () => {
  const scan = (rows: number) => ({ api_lorry_rules: { seqScans: [{ relation: "public.lorry_rules", bytes: 106_496, rows }] } });
  it("a scan of a relation over the limit is red; at the limit it passes", () => {
    expect(SEQ_SCAN_MAX_ROWS).toBe(10_000);
    const over = run(answer(scan(10_001)));
    expect(over.code).toBe(1);
    expect(over.lines).toContain("✗ /v1/fuel-options api_lorry_rules: sequential scan on public.lorry_rules (10001 rows)");
    expect(run(answer(scan(10_000))).code).toBe(0);
  });
  it("a scan with no row estimate is judged by its relation's bytes: too small to hold over the limit passes", () => {
    expect(MIN_ROW_BYTES).toBe(28);
    const small = (bytes: number) => ({ api_lorry_rules: { seqScans: [{ relation: "control.family_status_sources", bytes, rows: null }] } });
    // 16 KB, production's family_status_sources (2026-12-17): at most 585 rows
    expect(run(answer(small(16_384))).code).toBe(0);
    expect(run(answer(small(SEQ_SCAN_MAX_ROWS * MIN_ROW_BYTES - 1))).code).toBe(0);
    // from 280 000 bytes it could hold more: unknown, not judged
    const big = run(answer(small(SEQ_SCAN_MAX_ROWS * MIN_ROW_BYTES)));
    expect(big.code).toBe(2);
    expect(big.lines).toContain("? /v1/fuel-options api_lorry_rules: sequential scan on control.family_status_sources of unknown size (rows: null), not judged");
  });
  it("temp blocks read or written are red", () => {
    const read = run(answer({ api_lookup_eva: { tempBlocksRead: 3 } }));
    expect(read.code).toBe(1);
    expect(read.lines).toContain("✗ /v1/germany api_lookup_eva: 3 temp blocks (3 read, 0 written)");
    expect(run(answer({ api_lookup_eva: { tempBlocksWritten: 2 } })).lines).toContain("✗ /v1/germany api_lookup_eva: 2 temp blocks (0 read, 2 written)");
  });
});

describe("AC2: accepted scans, each bound to its statement's queryId", () => {
  const big = { api_lorry_rules: { seqScans: [{ relation: "public.lorry_rules", bytes: 106_496, rows: 20_000 }] } };
  /** The example's api_lorry_rules queryId: the scan was measured on this text of the statement. */
  const QID = "-2093845712093847561";
  const entry = { statement: "api_lorry_rules", relation: "public.lorry_rules", queryId: QID, kind: "never-executed", why: "never executed", evidence: "EXPLAIN ANALYZE: never executed" };
  const raw = { $acceptedScans: { measured: "2026-12-17", scans: [entry] } };
  const accepted = parseAcceptedScans(raw);

  it("an accepted scan is not red and is named in the report; another scan of the same statement still is", () => {
    const v = judge(parseStatements(answer(big)), budgets, called, R1, accepted);
    expect(v.code).toBe(0);
    expect(v.lines).toContain("  1 large scan(s) accepted (measured 2026-12-17, each on its queryId): api_lorry_rules public.lorry_rules (never-executed: never executed)");
    const other = judge(parseStatements(answer({ api_lorry_rules: { seqScans: [{ relation: "public.other", bytes: 106_496, rows: 20_000 }] } })), budgets, called, R1, accepted);
    expect(other.lines).toContain("✗ /v1/fuel-options api_lorry_rules: sequential scan on public.other (20000 rows)");
    // without the list, the same scan is red
    expect(run(answer(big)).code).toBe(1);
  });

  it("a statement whose queryId changed (its text changed in an API release) loses the acceptance: red, naming both ids", () => {
    const changed = judge(parseStatements(answer({ api_lorry_rules: { ...big.api_lorry_rules, queryId: "42" } })), budgets, called, R1, accepted);
    expect(changed.code).toBe(1);
    expect(changed.lines).toContain(
      `✗ /v1/fuel-options api_lorry_rules: sequential scan on public.lorry_rules (20000 rows), accepted for queryId ${QID} and the API runs 42: the statement changed, measure the scan again`,
    );
    const none = judge(parseStatements(answer({ api_lorry_rules: { ...big.api_lorry_rules, queryId: null } })), budgets, called, R1, accepted);
    expect(none.lines).toContain(
      `✗ /v1/fuel-options api_lorry_rules: sequential scan on public.lorry_rules (20000 rows), accepted for queryId ${QID} and the API runs no queryId: the statement changed, measure the scan again`,
    );
  });

  it("is read strictly: when measured, and each entry's statement, relation, queryId, why and evidence", () => {
    expect(parseAcceptedScans({})).toEqual({ measured: "", scans: new Map() });
    expect(accepted).toEqual({ measured: "2026-12-17", scans: new Map([["api_lorry_rules public.lorry_rules", { why: "never-executed: never executed", queryId: QID }]]) });
    expect(() => parseAcceptedScans({ $acceptedScans: [] })).toThrow("api-statements.json: $acceptedScans is not an object");
    expect(() => parseAcceptedScans({ $acceptedScans: { measured: " ", scans: [] } })).toThrow("api-statements.json: $acceptedScans does not say when it was measured");
    expect(() => parseAcceptedScans({ $acceptedScans: { measured: "d" } })).toThrow(/scans is not a list/u);
    expect(() => parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [1] } })).toThrow("api-statements.json: $acceptedScans.scans[0] is not an object");
    for (const k of ["statement", "relation", "queryId", "kind", "why", "evidence"]) {
      expect(() => parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [{ ...entry, [k]: " " }] } }), k).toThrow(`api-statements.json: $acceptedScans.scans[0] has no ${k}`);
    }
    for (const id of ["v2.14.1", "12a", "1.5", "123456789012345678901"]) {
      expect(() => parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [{ ...entry, queryId: id }] } }), id).toThrow(
        `api-statements.json: $acceptedScans.scans[0]: queryId ${id} is not a queryId (a signed 64-bit integer)`,
      );
    }
    expect(() => parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [{ ...entry, kind: "cheap" }] } })).toThrow(
      "api-statements.json: $acceptedScans.scans[0]: kind cheap is not one of never-executed, one-row, whole-table, rare",
    );
    // a rare scan names its counted basis and what removes it
    const rare = { ...entry, kind: "rare", basis: "18 calls in a month", removedBy: "an index" };
    expect(parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [rare] } }).scans.get("api_lorry_rules public.lorry_rules")).toEqual({ why: "rare: never executed", queryId: QID });
    for (const k of ["basis", "removedBy"]) {
      expect(() => parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [{ ...rare, [k]: "" }] } }), k).toThrow(`api-statements.json: $acceptedScans.scans[0]: a rare scan has no ${k}`);
    }
    // a scan carried to the statement's new text says the queryId it was measured on
    expect(parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [{ ...entry, measuredOn: "-3" }] } }).scans.get(`${entry.statement} ${entry.relation}`)?.why).toBe(
      `${entry.kind}: ${entry.why}, measured on queryId -3, the text changed and the plan did not`,
    );
    for (const on of ["x", 3]) expect(() => parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [{ ...entry, measuredOn: on }] } })).toThrow("scans[0]: measuredOn is not a queryId");
    expect(() => parseAcceptedScans({ $acceptedScans: { measured: "d", scans: [entry, entry] } })).toThrow("api-statements.json: $acceptedScans.scans[1]: api_lorry_rules public.lorry_rules is accepted twice");
  });

  it("an API version bump that leaves the statement alone keeps the acceptance: no version is asked for the scans", async () => {
    const readJson = JSON.stringify(answer(big));
    const never: OpsFetch = () => Promise.reject(new Error("no live read with a file"));
    expect((await runGate({ env: EX, fetchImpl: never, budgetsJson: JSON.stringify({ ...raw, ...budgets }), called, readJson })).code).toBe(0);
  });
});

describe("the map's API version ($api): a bump meets a regenerated map, or the gate cannot check", () => {
  const budgetsJson = JSON.stringify({ $api: "v2.16.1", ...budgets });

  it("is read strictly; a file naming none has no version to check", () => {
    expect(parseMapVersion({ $api: "v2.16.1" })).toBe("2.16.1");
    expect(parseMapVersion({ $api: "2.16.1" })).toBe("2.16.1");
    expect(parseMapVersion({})).toBeNull();
    for (const bad of ["latest", 2, ""]) expect(() => parseMapVersion({ $api: bad }), String(bad)).toThrow("api-statements.json: $api is not the API version it maps");
  });

  it("another API version, or none known, cannot be judged: regenerate", () => {
    expect(() => checkMapVersion("2.16.1", "2.16.1")).not.toThrow();
    expect(() => checkMapVersion("2.16.1", "v2.16.1")).not.toThrow();
    expect(() => checkMapVersion("2.16.1", "2.17.0")).toThrow("api-statements.json maps viafrei-api 2.16.1, the API runs 2.17.0: regenerate it for 2.17.0 (scripts/api-statements-gen.ts)");
    expect(() => checkMapVersion("2.16.1", undefined)).toThrow(/the API's version is unknown, and api-statements.json maps viafrei-api 2.16.1/u);
    expect(() => checkMapVersion("2.16.1", "dev")).toThrow("the API's version is not a version: dev");
    expect(() => checkMapVersion(null, undefined)).not.toThrow();
  });

  it("the gate reads the version: /v1/meta live, PLAN_GATE_API_VERSION with a read; a mismatch is exit 2", async () => {
    const seen: string[] = [];
    const fetchImpl = (version: unknown): OpsFetch => (u) => {
      seen.push(new URL(u).pathname);
      return Promise.resolve({ status: 200, json: () => Promise.resolve(u.includes("/v1/meta") ? { data: { apiVersion: version } } : answer()) });
    };
    const env = { ...EX, VIAFREI_API_URL: "http://api.test", VIAFREI_OPS_KEY: "k" };
    expect((await runGate({ env, fetchImpl: fetchImpl("2.16.1"), budgetsJson, called })).code).toBe(0);
    expect(seen).toEqual(["/v1/ops/statements", "/v1/meta"]);
    expect(await runGate({ env, fetchImpl: fetchImpl("2.17.0"), budgetsJson, called })).toEqual({
      code: 2,
      lines: ["✗ api plan gate: could not check — api-statements.json maps viafrei-api 2.16.1, the API runs 2.17.0: regenerate it for 2.17.0 (scripts/api-statements-gen.ts)"],
    });
    expect((await runGate({ env, fetchImpl: fetchImpl(7), budgetsJson, called })).lines).toEqual(["✗ api plan gate: could not check — the meta answer has no apiVersion"]);
    const readJson = JSON.stringify(answer());
    expect((await runGate({ env: { ...EX, PLAN_GATE_API_VERSION: "v2.16.1" }, fetchImpl: fetchImpl("x"), budgetsJson, called, readJson })).code).toBe(0);
    expect((await runGate({ env: { ...EX, PLAN_GATE_API_VERSION: "2.14.1" }, fetchImpl: fetchImpl("x"), budgetsJson, called, readJson })).code).toBe(2);
    expect((await runGate({ env: EX, fetchImpl: fetchImpl("x"), budgetsJson, called, readJson })).code).toBe(2);
    // a file with no $api asks no version
    seen.length = 0;
    expect((await runGate({ env, fetchImpl: fetchImpl("x"), budgetsJson: JSON.stringify(budgets), called })).code).toBe(0);
    expect(seen).toEqual(["/v1/ops/statements"]);
  });

  it("the meta read: a refusal or no answer cannot be judged", async () => {
    await expect(readApiVersion("http://api.test", () => Promise.resolve({ status: 503, json: () => Promise.resolve({}) }))).rejects.toThrow("the meta endpoint answered 503");
    await expect(readApiVersion("http://api.test", () => Promise.reject(new Error("down")))).rejects.toThrow("the meta endpoint did not answer: down");
  });

  it("the real file maps one API version, its accepted scans carry queryIds, and the national energy scan stays red", () => {
    const raw = JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as unknown;
    expect(parseMapVersion(raw)).toMatch(/^\d+\.\d+\.\d+$/u);
    const real = parseAcceptedScans(raw);
    expect(real.scans.size).toBeGreaterThan(0);
    for (const a of real.scans.values()) expect(a.queryId).toMatch(/^-?\d+$/u);
    expect(real.scans.has("api_national_energy public.fuel_stations")).toBe(false);
    expect(real.scans.get("api_feeding_holdings public.fuel_stations")?.why).toMatch(/^never-executed: /u);
    expect(real.scans.get("api_line_in_timetable public.routes")?.why).toMatch(/^rare: /u);
  });
});

describe("AC3: exec ms per call within the statement's budget", () => {
  it("over the budget is red; at it passes", () => {
    const over = run(answer({ api_lookup_eva: { execMs: 118.1 } }));
    expect(over.code).toBe(1);
    expect(over.lines).toContain("✗ /v1/germany api_lookup_eva: exec 1.0 ms per call, over its budget of 1 ms");
    expect(run(answer({ api_lookup_eva: { execMs: 118 } })).code).toBe(0);
  });
  it("the budgets live in this repository, one per statement, every endpoint a contract path", () => {
    const real = parseBudgets(JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as unknown);
    expect(Object.keys(real).length).toBeGreaterThan(0);
    expect(() => parseBudgets({ "/v1/nothing": { statements: {} } })).toThrow(/not a GET operation/u);
    expect(() => parseBudgets({ "/v1/germany": { statements: { a: { execMsPerCall: 0 } } } })).toThrow(/positive execMsPerCall/u);
    // null is a budget not set yet; a missing one is no budget at all
    expect(parseBudgets({ "/v1/germany": { statements: { a: { execMsPerCall: null } } } })).toEqual({ "/v1/germany": { statements: { a: { execMsPerCall: null } } } });
    expect(() => parseBudgets({ "/v1/germany": { statements: { a: {} } } })).toThrow(/positive execMsPerCall/u);
    expect(() => parseBudgets({ "/v1/germany": {} })).toThrow(/no statements object/u);
    // an endpoint with no statement says why
    expect(parseBudgets({ "/v1/pressure": { statements: {}, noStatements: "memory" } })).toEqual({ "/v1/pressure": { statements: {}, noStatements: "memory" } });
    expect(() => parseBudgets({ "/v1/pressure": { statements: {}, noStatements: " " } })).toThrow(/not a reason/u);
    expect(() => parseBudgets({ "/v1/pressure": { statements: {}, noStatements: 1 } })).toThrow(/not a reason/u);
    expect(() => parseBudgets({ "/v1/germany": { statements: { a: { execMsPerCall: 1 } }, noStatements: "memory" } })).toThrow(/says it has none/u);
    expect(() => parseBudgets([])).toThrow(/not an object/u);
  });
});

describe("AC4: every endpoint the site calls is listed with its statements", () => {
  it("an endpoint called and not listed is red", () => {
    const v = run(answer(), budgets, [...called, "/v1/stations"]);
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/stations: the site calls it, and api-statements.json lists no statements for it");
  });
  it("a listed endpoint the site no longer calls is red as stale; one with no statements is red", () => {
    expect(run(answer(), budgets, ["/v1/germany"]).lines).toContain("✗ /v1/fuel-options: listed in api-statements.json, and the site does not call it (stale)");
    expect(run(answer(), { ...budgets, "/v1/meta": { statements: {} } }, [...called, "/v1/meta"]).lines).toContain("✗ /v1/meta: no statements listed");
    // one that says why it has none is not
    const said = run(answer(), { ...budgets, "/v1/meta": { statements: {}, noStatements: "memory" } }, [...called, "/v1/meta"]);
    expect(said.code).toBe(0);
  });
  it("a listed statement the API does not report is red", () => {
    const v = run(answer({ api_schema_facts: null }));
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/fuel-options api_schema_facts: the API reports no such statement");
  });
  it("reads the called endpoints from the site's code, and the real file lists each of them", () => {
    const real = calledEndpoints(SRC_DIR);
    expect(real).toContain("/v1/pressure");
    const file = parseBudgets(JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as unknown);
    expect(Object.keys(file).sort()).toEqual([...real].sort());
  });
});

describe("AC5: the report", () => {
  it("lists per statement calls, plans, re-planned %, plan ms/s, exec ms/s over the window", () => {
    const v = run(answer({ api_lookup_eva: { calls: 600, execMs: 120 } }));
    expect(v.lines[0]).toBe("  window 60 s, 2026-03-29T23:59:00Z to 2026-03-30T00:00:00Z");
    expect(v.lines[1]).toMatch(/calls\s+plans\s+re-planned\s+plan ms\/s\s+exec ms\/s/u);
    expect(v.lines.find((l) => l.includes("api_lookup_eva"))).toMatch(/api_lookup_eva\s+600\s+0\s+0\.0 %\s+0\.0\s+2\.0\s+0\.2$/u);
  });
  it("a statement explained anew inside the window is rated over its own span, from its since", () => {
    // The example's lorry rules start at 23:59:30, 30 s before the window's end.
    const v = run(answer({ api_lorry_rules: { execMs: 3 } }));
    expect(v.lines.find((l) => l.includes("api_lorry_rules"))).toMatch(/api_lorry_rules\s+7\s+0\s+0\.0 %\s+0\.0\s+0\.1\s+0\.4$/u);
  });
});

describe("AC6: a red or unchecked gate is a non-zero exit", () => {
  const stub = (status: number, b: unknown): OpsFetch => () => Promise.resolve({ status, json: () => Promise.resolve(b) });
  const env = { ...EX, VIAFREI_API_URL: "http://api.test", VIAFREI_OPS_KEY: "k" };
  const budgetsJson = JSON.stringify({ $comment: "x", ...budgets });
  const unjudged = async (b: unknown, why: string, line: string) => {
    const v = await runGate({ env, fetchImpl: stub(200, b), budgetsJson, called });
    expect(v.code, why).toBe(2);
    expect(v.lines, why).toContain(line);
    expect(v.lines.at(-1), why).toMatch(/^✗ api plan gate: could not check/u);
  };

  it("0 green, 1 red", async () => {
    expect((await runGate({ env, fetchImpl: stub(200, answer()), budgetsJson, called })).code).toBe(0);
    expect((await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: EVERY_CALL })), budgetsJson, called })).code).toBe(1);
  });

  it("2 when the gate cannot run or the answer cannot be read", async () => {
    // each case overrides some of the defaults: a partial of the gate's options, so `env` given first may be replaced
    const cases: readonly (readonly [string, Partial<Parameters<typeof runGate>[0]>])[] = [
      ["no URL", { env: { VIAFREI_OPS_KEY: "k" } }],
      ["no key", { env: { VIAFREI_API_URL: "http://api.test" } }],
      ["a 401", { fetchImpl: stub(401, {}) }],
      ["a 403", { fetchImpl: stub(403, {}) }],
      ["a 503", { fetchImpl: stub(503, {}) }],
      ["a refused connection", { fetchImpl: () => Promise.reject(new Error("ECONNREFUSED")) }],
      ["another shape", { fetchImpl: stub(200, { data: { statements: [] } }) }],
      ["a broken budgets file", { budgetsJson: "{" }],
      ["a window over 300 s", { env: { ...env, PLAN_GATE_WINDOW_S: "301" } }],
      ["a window that is not whole", { env: { ...env, PLAN_GATE_WINDOW_S: "1.5" } }],
    ];
    for (const [why, o] of cases) {
      const v = await runGate({ env, fetchImpl: stub(200, answer()), budgetsJson, called, ...o });
      expect(v.code, why).toBe(2);
      expect(v.lines.at(-1), why).toMatch(/^✗ api plan gate: could not check/u);
    }
  });

  it("2 when the API holds a shorter window than the one asked", async () => {
    const v = await runGate({ env, fetchImpl: stub(200, answer({}, { from: "2026-03-29T23:59:15Z", seconds: 45 })), budgetsJson, called });
    expect(v.code).toBe(2);
    expect(v.lines).toEqual(["✗ api plan gate: could not check — the API holds a window of 45 s, shorter than the 60 s asked"]);
    expect((await runGate({ env, fetchImpl: stub(200, answer({}, { from: "2026-03-29T23:58:30Z", seconds: 90 })), budgetsJson, called })).code).toBe(0);
  });

  it("2 for each statement that cannot be judged", async () => {
    await unjudged(answer({ api_lookup_eva: { held: false } }), "held false", "? /v1/germany api_lookup_eva: the database holds no statistics for it at the window's end (held: false), not judged");
    await unjudged(answer({ api_lookup_eva: { since: null } }), "since null", "? /v1/germany api_lookup_eva: only the newest sample asked for it, so its figures are zero (since: null), not judged");
    await unjudged(answer({ api_lookup_eva: { explainError: "relation \"stops\" does not exist" } }), "explain error", "? /v1/germany api_lookup_eva: its last explain failed (relation \"stops\" does not exist), not judged");
    await unjudged(answer({ api_lookup_eva: { plan: [], queryId: null } }), "empty plan", "? /v1/germany api_lookup_eva: no plan explained yet (an empty plan), not judged");
    await unjudged(answer({ api_lorry_rules: { seqScans: [{ relation: "public.lorry_rules", bytes: null, rows: 1312 }] } }), "bytes null", "? /v1/fuel-options api_lorry_rules: sequential scan on public.lorry_rules of unknown size (bytes: null), not judged");
    await unjudged(answer({ api_lorry_rules: { seqScans: [{ relation: "public.lorry_rules", bytes: 1_064_960, rows: null }] } }), "rows null", "? /v1/fuel-options api_lorry_rules: sequential scan on public.lorry_rules of unknown size (rows: null), not judged");
  });

  it("a statement not called in the window: its plan judged, its figures not, and no 2 for it", async () => {
    const idle = await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: { calls: 0, execMs: 0, plans: 0 } })), budgetsJson, called });
    expect(idle.code).toBe(0);
    expect(idle.lines).toContain("  1 statement(s) not exercised in the window: plans judged, figures not");
    // held false or since null with no calls is the same: nothing ran
    expect((await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: { calls: 0, execMs: 0, held: false, since: null } })), budgetsJson, called })).code).toBe(0);
    // its plan is still judged
    const scan = await runGate({ env, fetchImpl: stub(200, answer({ api_lorry_rules: { calls: 0, plans: 0, seqScans: [{ relation: "public.lorry_rules", bytes: 106_496, rows: 20_000 }] } })), budgetsJson, called });
    expect(scan.code).toBe(1);
    expect(scan.lines).toContain("✗ /v1/fuel-options api_lorry_rules: sequential scan on public.lorry_rules (20000 rows)");
  });

  it("a statement named with a null budget (not measured yet): its plan judged, its exec time not, the gate 2", async () => {
    const pending = JSON.stringify({ ...budgets, "/v1/germany": { statements: { api_lookup_eva: { execMsPerCall: null } } } });
    const v = await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: { execMs: 1e6 } })), budgetsJson: pending, called });
    expect(v.code).toBe(2);
    expect(v.lines).toContain("? /v1/germany api_lookup_eva: no exec budget set in api-statements.json yet, exec ms per call not judged");
    // the rules that need no budget still judge it: a re-plan is red
    expect((await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: EVERY_CALL })), budgetsJson: pending, called })).code).toBe(1);
  });

  it("an unjudged plan does not hide a red figure: the gate is 1", async () => {
    const v = await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: { ...EVERY_CALL, plan: [] } })), budgetsJson, called });
    expect(v.code).toBe(1);
    expect(v.lines).toContain("? /v1/germany api_lookup_eva: no plan explained yet (an empty plan), not judged");
  });

  it("asks the ops path with windowS, the ops key as a Bearer, and a plain 30 s timeout", async () => {
    let seen: { url: string; auth: string | undefined } | undefined;
    const f: OpsFetch = (url, init) => {
      seen = { url, auth: init.headers["authorization"] };
      return Promise.resolve({ status: 200, json: () => Promise.resolve(answer()) });
    };
    await readOps("http://api.test", "k", 60, f);
    expect(seen).toEqual({ url: `http://api.test${example.request}`, auth: "Bearer k" });
    expect(READ_TIMEOUT_MS).toBe(30_000);
  });

  it("the real budgets file: every endpoint the site calls, each statement with a positive budget, or a reason for none", () => {
    const file = parseBudgets(JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as unknown);
    const ends = calledEndpoints(SRC_DIR);
    expect(Object.keys(file).sort()).toEqual([...ends].sort());
    for (const [p, e] of Object.entries(file)) {
      const budgetsOf = Object.values(e.statements).map((b) => b.execMsPerCall);
      if (budgetsOf.length === 0) expect(e.noStatements, p).toMatch(/\S/u);
      for (const b of budgetsOf) expect(typeof b === "number" && b > 0, p).toBe(true);
    }
    // the two that reach no named statement, by the map of viafrei-api 2.16.1
    expect(Object.entries(file).filter(([, e]) => Object.keys(e.statements).length === 0).map(([p]) => p)).toEqual(["/v1/pressure", "/v1/refreshes/{id}", "/v1/roads/{road}/facts"]);
    // the fuel board's own two statements (viafrei-api's fuel.go) are among its list
    expect(Object.keys(file["/v1/fuel/board"]!.statements)).toEqual(expect.arrayContaining(["api_fuel_board", "api_fuel_summary"]));
  });
});

describe("PLAN_GATE_MIN_EXERCISED: a read with too little traffic is not green (review of 68f1a77, finding 1)", () => {
  const env = { ...EX, VIAFREI_API_URL: "http://api.test", VIAFREI_OPS_KEY: "k" };
  const stub = (b: unknown): OpsFetch => () => Promise.resolve({ status: 200, json: () => Promise.resolve(b) });
  const budgetsJson = JSON.stringify(budgets);
  const idle = { calls: 0, execMs: 0, plans: 0, planMs: 0 };
  const gate = (b: unknown, extra: Record<string, string> = {}) => runGate({ env: { ...env, ...extra }, fetchImpl: stub(b), budgetsJson, called });

  it("defaults to a quarter of the distinct listed statements", () => {
    expect(DEFAULT_MIN_EXERCISED).toBe(0.25);
  });
  it("an all-idle read (an idle or wrong instance) is a 2, naming the count and the share", async () => {
    const v = await gate(answer({ api_lookup_eva: idle, api_lorry_rules: idle, api_schema_facts: idle }));
    expect(v.code).toBe(2);
    expect(v.lines).toContain("? 0 of 3 listed statement(s) had calls in the window (0.0 %), under the 25.0 % PLAN_GATE_MIN_EXERCISED asks: an idle or wrong instance, not judged");
    expect(v.lines.at(-1)).toBe("✗ api plan gate: could not check — 1 finding(s) not judged");
  });
  it("at the floor passes, one statement under it is a 2", async () => {
    const twoThirds = { PLAN_GATE_MIN_EXERCISED: String(2 / 3) };
    expect((await gate(answer({ api_schema_facts: idle }), twoThirds)).code).toBe(0);
    const under = await gate(answer({ api_schema_facts: idle, api_lorry_rules: idle }), twoThirds);
    expect(under.code).toBe(2);
    expect(under.lines).toContain("? 1 of 3 listed statement(s) had calls in the window (33.3 %), under the 66.7 % PLAN_GATE_MIN_EXERCISED asks: an idle or wrong instance, not judged");
  });
  it("a red finding still wins: an idle read with a large scan is a 1", async () => {
    const v = await gate(answer({ api_lookup_eva: idle, api_schema_facts: idle, api_lorry_rules: { ...idle, seqScans: [{ relation: "public.lorry_rules", bytes: 106_496, rows: 20_000 }] } }));
    expect(v.code).toBe(1);
  });
  it("a setting that is not a share above 0 and at most 1 is a 2", async () => {
    for (const bad of ["0", "-0.1", "1.5", "x", ""]) {
      const v = await gate(answer(), { PLAN_GATE_MIN_EXERCISED: bad });
      expect(v.code, bad).toBe(2);
      expect(v.lines, bad).toEqual([`✗ api plan gate: could not check — PLAN_GATE_MIN_EXERCISED must be a share above 0 and at most 1, got ${bad}`]);
    }
    expect((await gate(answer(), { PLAN_GATE_MIN_EXERCISED: "1" })).code).toBe(0);
  });
  it("the green line names what was not exercised instead of calling it inside its budget", async () => {
    expect((await gate(answer())).lines.at(-1)).toBe("✓ api plan gate: 2 endpoint(s), no statement re-planned on most of its calls, no large scan, no temp blocks; each inside its budget");
    expect((await gate(answer({ api_schema_facts: idle }))).lines.at(-1)).toBe(
      "✓ api plan gate: 2 endpoint(s), no statement re-planned on most of its calls, no large scan, no temp blocks; the 2 exercised inside their budgets, 1 not exercised (figures not judged)",
    );
  });
  it("a file listing no statement at all has nothing to exercise", () => {
    const none: StatementBudgets = { "/v1/pressure": { statements: {}, noStatements: "answers from memory" } };
    expect(judge(parseStatements(answer()), none, ["/v1/pressure"], R1).code).toBe(0);
  });
});

describe("PLAN_GATE_READ: a read the operators took on production", () => {
  const budgetsJson = JSON.stringify(budgets);
  const never: OpsFetch = () => Promise.reject(new Error("no live read with a file"));
  it("is judged under the same rules, with no URL, no key and no live read", async () => {
    const green = await runGate({ env: EX, fetchImpl: never, budgetsJson, called, readJson: JSON.stringify(answer()) });
    expect(green.code).toBe(0);
    const red = await runGate({ env: EX, fetchImpl: never, budgetsJson, called, readJson: JSON.stringify(answer({ api_lookup_eva: EVERY_CALL })) });
    expect(red.code).toBe(1);
  });
  it("2 for a read that is not JSON, of another shape, or of a shorter window than the one asked", async () => {
    for (const [why, readJson, env] of [
      ["not JSON", "{", {}],
      ["another shape", JSON.stringify({ data: { statements: [] } }), {}],
      ["a shorter window", JSON.stringify(answer()), { PLAN_GATE_WINDOW_S: "300" }],
      ["a window over 300 s asked", JSON.stringify(answer()), { PLAN_GATE_WINDOW_S: "301" }],
    ] as const) {
      const v = await runGate({ env, fetchImpl: never, budgetsJson, called, readJson });
      expect(v.code, why).toBe(2);
      expect(v.lines.at(-1), why).toMatch(/^✗ api plan gate: could not check/u);
    }
    expect(() => readOpsFile(JSON.stringify(answer()), 300)).toThrow("the read holds a window of 60 s, shorter than the 300 s asked");
    expect(() => readOpsFile("{", 60)).toThrow(/^the read is not JSON/u);
  });
});

describe("the ops answer is read strictly", () => {
  const withRow = (r: Record<string, unknown>) => answer({ api_lookup_eva: r });
  const w = example.response.data.window;
  for (const [why, b] of [
    ["no data", {}],
    ["no window", { data: { statements: [] } }],
    ["a zero window", answer({}, { seconds: 0 })],
    ["a window end that is not a time", answer({}, { to: "soon" })],
    ["a statement that is not an object", { data: { window: w, statements: [1] } }],
    ["a statement without a name", withRow({ name: "" })],
    ["a negative count", withRow({ calls: -1 })],
    ["a snake_case field instead of camelCase", { data: { window: w, statements: [{ ...row("api_lookup_eva"), execMs: undefined, exec_ms: 1 }] } }],
    ["a twice-reported statement", { data: { window: w, statements: [row("api_lookup_eva"), row("api_lookup_eva")] } }],
    ["held that is not a boolean", withRow({ held: "yes" })],
    ["since that is not a time", withRow({ since: "yesterday" })],
    ["a numeric queryId", withRow({ queryId: 1 })],
    ["plan not a list", withRow({ plan: null })],
    ["a plan node with no type", withRow({ plan: [{ relation: null }] })],
    ["seqScans not a list", withRow({ seqScans: null })],
    ["a scan with no relation", withRow({ seqScans: [{ bytes: 1, rows: 1 }] })],
    ["a scan with a missing rows field", withRow({ seqScans: [{ relation: "public.x", bytes: 1 }] })],
    ["an explainError that is not text", withRow({ explainError: 7 })],
  ] as const) {
    it(`refuses ${why}`, () => {
      expect(() => parseStatements(b)).toThrow();
    });
  }
});

describe("the min-calls floor (owner 2026-12-21)", () => {
  const never: OpsFetch = () => Promise.reject(new Error("no live read in these tests"));
  const two = (calls: number, execMs: number) => answer({ api_lookup_eva: { calls, plans: 0, planMs: 0, execMs } });
  it(`defaults: a ${String(DEFAULT_WINDOW_S)} s window, and ${String(DEFAULT_MIN_CALLS)} calls, the generator's own floor`, () => {
    expect([DEFAULT_WINDOW_S, DEFAULT_MIN_CALLS, DEFAULT_RULES.minCalls, MIN_CALLS]).toEqual([300, 30, 30, 30]);
  });
  it("a statement over its budget under the floor is not judged and says so, with its calls; at the floor it is red", () => {
    const under = judge(parseStatements(two(DEFAULT_MIN_CALLS - 1, 29.5)), budgets, called);
    expect(under.code).toBe(0);
    expect(under.lines.some((l) => /^ {2}api_lookup_eva +29 .* {2}not judged \(29 calls\)$/u.test(l))).toBe(true);
    expect(under.lines.some((l) => l.includes("not judged on their exec ms per call, under the 30 calls PLAN_GATE_MIN_CALLS asks: api_lookup_eva"))).toBe(true);
    expect(under.lines.at(-1)).toMatch(/under 30 calls \(exec not judged\)/u);
    const at = judge(parseStatements(two(DEFAULT_MIN_CALLS, 1e4)), budgets, called);
    expect(at.code).toBe(1);
    expect(at.lines).toContain("✗ /v1/germany api_lookup_eva: exec 333.3 ms per call, over its budget of 1 ms");
    expect(at.lines.some((l) => l.startsWith("  api_lookup_eva") && l.includes("not judged ("))).toBe(false);
  });
  it("under the floor, a total over budget x floor is a proven red; at budget x floor it is not judged", () => {
    const over = judge(parseStatements(two(5, 30.1)), budgets, called);
    expect(over.code).toBe(1);
    expect(over.lines).toContain("✗ /v1/germany api_lookup_eva: exec 30.1 ms in 5 calls, over its budget 1 ms × 30 calls");
    expect(over.lines.some((l) => l.includes("PLAN_GATE_MIN_CALLS asks: api_lookup_eva"))).toBe(false);
    const at = judge(parseStatements(two(5, 30)), budgets, called);
    expect(at.code).toBe(0);
    expect(at.lines.some((l) => l.includes("PLAN_GATE_MIN_CALLS asks: api_lookup_eva"))).toBe(true);
    // the proof uses the configured floor, not the default: 20 ms in 5 calls is over 1 ms x 10, under 1 ms x 30
    const ten = { ...rulesOf({}), minCalls: 10 };
    expect(judge(parseStatements(two(5, 20)), budgets, called, ten).lines).toContain("✗ /v1/germany api_lookup_eva: exec 20.0 ms in 5 calls, over its budget 1 ms × 10 calls");
  });
  it("under the floor, the other rules still judge: temp blocks are red", () => {
    expect(judge(parseStatements(answer({ api_lookup_eva: { calls: 3, plans: 0, tempBlocksWritten: 4 } })), budgets, called).code).toBe(1);
  });
  it("PLAN_GATE_MIN_CALLS moves the floor, and the default window refuses a shorter read", async () => {
    const budgetsJson = JSON.stringify(budgets);
    const readJson = JSON.stringify(two(5, 6));
    expect((await runGate({ env: { PLAN_GATE_WINDOW_S: "60" }, fetchImpl: never, budgetsJson, called, readJson })).code).toBe(0);
    expect((await runGate({ env: { PLAN_GATE_WINDOW_S: "60", PLAN_GATE_MIN_CALLS: "5" }, fetchImpl: never, budgetsJson, called, readJson })).code).toBe(1);
    expect((await runGate({ env: {}, fetchImpl: never, budgetsJson, called, readJson })).lines).toEqual([
      "✗ api plan gate: could not check — the read holds a window of 60 s, shorter than the 300 s asked",
    ]);
  });
});
