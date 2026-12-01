/**
 * The API plan gate (viafrei-web#63), against a stubbed ops endpoint shaped as viafrei-api#340 describes it.
 * One block per acceptance criterion; AC 1's production half is read after a deploy.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BUDGETS_FILE, DEFAULT_WINDOW_S, OPS_PATH, SEQ_SCAN_MAX_ROWS, SRC_DIR, calledEndpoints, judge, parseBudgets, parseStatements, readOps, runGate,
  type OpsFetch, type StatementBudgets,
} from "../scripts/api-plan-gate.js";

type Raw = { name: string; calls: number; plans: number; plan_ms: number; exec_ms: number; rows: number; shared_blks_read: number; temp_blks: number; seq_scans: { table: string; rows: number }[] };
const st = (name: string, o: Partial<Raw> = {}): Raw => ({ name, calls: 1_000, plans: 0, plan_ms: 0, exec_ms: 2_000, rows: 5_000, shared_blks_read: 10, temp_blks: 0, seq_scans: [], ...o });
const body = (statements: Raw[], window_s = 60) => ({ data: { window_s, statements } });
const budgets: StatementBudgets = { "/v1/germany": { statements: { national_summary: { execMsPerCall: 3 } } }, "/v1/fuel-options": { statements: { fuel_near: { execMsPerCall: 10 }, fuel_brands: { execMsPerCall: 1 } } } };
const called = ["/v1/fuel-options", "/v1/germany"];
const green = () => body([st("national_summary"), st("fuel_near", { exec_ms: 9_000 }), st("fuel_brands", { exec_ms: 500 })]);
const run = (b: unknown, bud: StatementBudgets = budgets, c: readonly string[] = called) => judge(parseStatements(b), bud, c);

describe("green", () => {
  it("every statement planned once, no large scan, no temp blocks, inside its budget", () => {
    const v = run(green());
    expect(v.code).toBe(0);
    expect(v.lines.at(-1)).toMatch(/^✓ api plan gate: 2 endpoint/u);
  });
});

describe("AC1: re-planned 0 %", () => {
  it("one plan in a window of calls is red, naming the statement and the share", () => {
    const v = run(body([st("national_summary", { plans: 1 }), st("fuel_near"), st("fuel_brands", { exec_ms: 500 })]));
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/germany national_summary: re-planned 0.1 % (1 plans in 1000 calls)");
  });
});

describe("AC2: no sequential scan over 10 000 rows, no temp blocks", () => {
  it("a scan of a table over the limit is red; at the limit it passes", () => {
    expect(SEQ_SCAN_MAX_ROWS).toBe(10_000);
    const over = run(body([st("national_summary", { seq_scans: [{ table: "fuel_station", rows: 10_001 }] }), st("fuel_near"), st("fuel_brands", { exec_ms: 500 })]));
    expect(over.code).toBe(1);
    expect(over.lines).toContain("✗ /v1/germany national_summary: sequential scan on fuel_station (10001 rows)");
    expect(run(body([st("national_summary", { seq_scans: [{ table: "land", rows: 10_000 }] }), st("fuel_near"), st("fuel_brands", { exec_ms: 500 })])).code).toBe(0);
  });
  it("a temp block is red", () => {
    const v = run(body([st("national_summary"), st("fuel_near", { temp_blks: 3 }), st("fuel_brands", { exec_ms: 500 })]));
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/fuel-options fuel_near: 3 temp blocks");
  });
});

describe("AC3: exec ms per call within the statement's budget", () => {
  it("over the budget is red; at it passes", () => {
    const over = run(body([st("national_summary", { exec_ms: 3_001 }), st("fuel_near"), st("fuel_brands", { exec_ms: 500 })]));
    expect(over.code).toBe(1);
    expect(over.lines).toContain("✗ /v1/germany national_summary: exec 3.0 ms per call, over its budget of 3 ms");
    expect(run(body([st("national_summary", { exec_ms: 3_000 }), st("fuel_near"), st("fuel_brands", { exec_ms: 500 })])).code).toBe(0);
  });
  it("the budgets live in this repository, one per statement, every endpoint a contract path", () => {
    const real = parseBudgets(JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as unknown);
    expect(Object.keys(real).length).toBeGreaterThan(0);
    expect(() => parseBudgets({ "/v1/nothing": { statements: {} } })).toThrow(/not a GET operation/u);
    expect(() => parseBudgets({ "/v1/germany": { statements: { a: { execMsPerCall: 0 } } } })).toThrow(/positive execMsPerCall/u);
    expect(() => parseBudgets({ "/v1/germany": {} })).toThrow(/no statements object/u);
    expect(() => parseBudgets([])).toThrow(/not an object/u);
  });
});

describe("AC4: every endpoint the site calls is listed with its statements", () => {
  it("an endpoint called and not listed is red", () => {
    const v = run(green(), budgets, [...called, "/v1/stations"]);
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/stations: the site calls it, and api-statements.json lists no statements for it");
  });
  it("a listed endpoint the site no longer calls is red as stale; one with no statements is red", () => {
    expect(run(green(), budgets, ["/v1/germany"]).lines).toContain("✗ /v1/fuel-options: listed in api-statements.json, and the site does not call it (stale)");
    expect(run(green(), { ...budgets, "/v1/meta": { statements: {} } }, [...called, "/v1/meta"]).lines).toContain("✗ /v1/meta: no statements listed");
  });
  it("a listed statement the API does not report is red", () => {
    const v = run(body([st("national_summary"), st("fuel_near")]));
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/fuel-options fuel_brands: the API reports no such statement");
  });
  it("reads the called endpoints from the site's code, and the real file lists each of them", () => {
    const real = calledEndpoints(SRC_DIR);
    expect(real).toContain("/v1/pressure");
    const file = parseBudgets(JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as unknown);
    for (const p of real) expect(Object.keys(file), p).toContain(p);
  });
});

describe("AC5: the report", () => {
  it("lists per statement calls, plans, re-planned %, plan ms/s, exec ms/s", () => {
    const v = run(body([st("national_summary", { calls: 600, plans: 0, plan_ms: 0, exec_ms: 1_200 }), st("fuel_near"), st("fuel_brands", { exec_ms: 500 })], 60));
    expect(v.lines[1]).toMatch(/calls\s+plans\s+re-planned\s+plan ms\/s\s+exec ms\/s/u);
    expect(v.lines.find((l) => l.includes("national_summary"))).toMatch(/national_summary\s+600\s+0\s+0\.0 %\s+0\.0\s+20\.0\s+2\.0/u);
  });
});

describe("AC6: a red or unchecked gate is a non-zero exit", () => {
  const stub = (status: number, b: unknown): OpsFetch => () => Promise.resolve({ status, json: () => Promise.resolve(b) });
  const env = { VIAFREI_API_URL: "http://api.test", VIAFREI_OPS_KEY: "k" };
  const budgetsJson = JSON.stringify({ $comment: "x", ...budgets });

  it("0 green, 1 red, 2 could not check", async () => {
    expect((await runGate({ env, fetchImpl: stub(200, green()), budgetsJson, called })).code).toBe(0);
    expect((await runGate({ env, fetchImpl: stub(200, body([st("national_summary", { plans: 5 }), st("fuel_near"), st("fuel_brands", { exec_ms: 500 })])), budgetsJson, called })).code).toBe(1);
    for (const [why, o] of [
      ["no URL", { env: { VIAFREI_OPS_KEY: "k" } }],
      ["no key", { env: { VIAFREI_API_URL: "http://api.test" } }],
      ["a 403", { fetchImpl: stub(403, {}) }],
      ["a 500", { fetchImpl: stub(500, {}) }],
      ["a refused connection", { fetchImpl: () => Promise.reject(new Error("ECONNREFUSED")) }],
      ["another shape", { fetchImpl: stub(200, { data: { statements: [] } }) }],
      ["a broken budgets file", { budgetsJson: "{" }],
      ["a window over 300 s", { env: { ...env, PLAN_GATE_WINDOW_S: "301" } }],
      ["a statement with no calls", { fetchImpl: stub(200, body([st("national_summary", { calls: 0 }), st("fuel_near"), st("fuel_brands", { exec_ms: 500 })])) }],
    ] as const) {
      const v = await runGate({ env, fetchImpl: stub(200, green()), budgetsJson, called, ...o });
      expect(v.code, why).toBe(2);
      expect(v.lines.at(-1), why).toMatch(/^✗ api plan gate: could not check/u);
    }
  });

  it("asks the ops path with the window and the key as a Bearer", async () => {
    let seen: { url: string; auth: string | undefined } | undefined;
    const f: OpsFetch = (url, init) => { seen = { url, auth: init.headers["authorization"] }; return Promise.resolve({ status: 200, json: () => Promise.resolve(green()) }); };
    await readOps("http://api.test", "k", DEFAULT_WINDOW_S, f);
    expect(seen).toEqual({ url: `http://api.test${OPS_PATH}?window_s=60`, auth: "Bearer k" });
  });

  it("the real budgets file is red today: the API names no statements yet", async () => {
    const v = await runGate({ env, fetchImpl: stub(200, body([])), budgetsJson: readFileSync(BUDGETS_FILE, "utf8"), called: calledEndpoints(SRC_DIR) });
    expect(v.code).toBe(1);
  });
});

describe("the ops answer is read strictly", () => {
  for (const [why, b] of [
    ["no data", {}],
    ["a zero window", { data: { window_s: 0, statements: [] } }],
    ["a statement without a name", body([{ ...st("x"), name: "" }])],
    ["a negative count", body([st("x", { calls: -1 })])],
    ["a twice-reported statement", body([st("x"), st("x")])],
    ["seq_scans not a list", body([{ ...st("x"), seq_scans: null as unknown as [] }])],
    ["a scan with no table", body([st("x", { seq_scans: [{ rows: 1 } as unknown as { table: string; rows: number }] })])],
    ["a statement that is not an object", { data: { window_s: 60, statements: [1] } }],
  ] as const) {
    it(`refuses ${why}`, () => {
      expect(() => parseStatements(b)).toThrow();
    });
  }
});
