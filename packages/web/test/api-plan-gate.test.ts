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
  BUDGETS_FILE, DEFAULT_WINDOW_S, OPS_PATH, READ_TIMEOUT_MS, SEQ_SCAN_MAX_ROWS, SRC_DIR, calledEndpoints, judge, parseBudgets, parseStatements, readOps, runGate,
  type OpsFetch, type StatementBudgets,
} from "../scripts/api-plan-gate.js";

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
const run = (b: unknown, bud: StatementBudgets = budgets, c: readonly string[] = called) => judge(parseStatements(b), bud, c);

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
  it("as published, is red on the lorry rules' plan and leaves the unheld schema facts unjudged", () => {
    const v = run(example.response);
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/fuel-options api_lorry_rules: re-planned 14.3 % (1 plans in 7 calls)");
    expect(v.lines).toContain("? /v1/fuel-options api_schema_facts: the database holds no statistics for it at the window's end (held: false), not judged");
  });
});

describe("green", () => {
  it("every statement planned once, no large scan, no temp blocks, inside its budget", () => {
    const v = run(answer());
    expect(v.code).toBe(0);
    expect(v.lines.at(-1)).toMatch(/^✓ api plan gate: 2 endpoint/u);
  });
});

describe("AC1: re-planned 0 %", () => {
  it("one plan in a window of calls is red, naming the statement and the share", () => {
    const v = run(answer({ api_lookup_eva: { plans: 1 } }));
    expect(v.code).toBe(1);
    expect(v.lines).toContain("✗ /v1/germany api_lookup_eva: re-planned 0.8 % (1 plans in 118 calls)");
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
  it("temp blocks read or written are red", () => {
    const read = run(answer({ api_lookup_eva: { tempBlocksRead: 3 } }));
    expect(read.code).toBe(1);
    expect(read.lines).toContain("✗ /v1/germany api_lookup_eva: 3 temp blocks (3 read, 0 written)");
    expect(run(answer({ api_lookup_eva: { tempBlocksWritten: 2 } })).lines).toContain("✗ /v1/germany api_lookup_eva: 2 temp blocks (0 read, 2 written)");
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
  const env = { VIAFREI_API_URL: "http://api.test", VIAFREI_OPS_KEY: "k" };
  const budgetsJson = JSON.stringify({ $comment: "x", ...budgets });
  const unjudged = async (b: unknown, why: string, line: string) => {
    const v = await runGate({ env, fetchImpl: stub(200, b), budgetsJson, called });
    expect(v.code, why).toBe(2);
    expect(v.lines, why).toContain(line);
    expect(v.lines.at(-1), why).toMatch(/^✗ api plan gate: could not check/u);
  };

  it("0 green, 1 red", async () => {
    expect((await runGate({ env, fetchImpl: stub(200, answer()), budgetsJson, called })).code).toBe(0);
    expect((await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: { plans: 5 } })), budgetsJson, called })).code).toBe(1);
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
    await unjudged(answer({ api_lookup_eva: { calls: 0, execMs: 0 } }), "no calls", "? /v1/germany api_lookup_eva: no calls in the window, not judged");
    await unjudged(answer({ api_lookup_eva: { held: false } }), "held false", "? /v1/germany api_lookup_eva: the database holds no statistics for it at the window's end (held: false), not judged");
    await unjudged(answer({ api_lookup_eva: { since: null } }), "since null", "? /v1/germany api_lookup_eva: only the newest sample asked for it, so its figures are zero (since: null), not judged");
    await unjudged(answer({ api_lookup_eva: { explainError: "relation \"stops\" does not exist" } }), "explain error", "? /v1/germany api_lookup_eva: its last explain failed (relation \"stops\" does not exist), not judged");
    await unjudged(answer({ api_lookup_eva: { plan: [], queryId: null } }), "empty plan", "? /v1/germany api_lookup_eva: no plan explained yet (an empty plan), not judged");
    await unjudged(answer({ api_lorry_rules: { seqScans: [{ relation: "public.lorry_rules", bytes: null, rows: 1312 }] } }), "bytes null", "? /v1/fuel-options api_lorry_rules: sequential scan on public.lorry_rules of unknown size (bytes: null), not judged");
    await unjudged(answer({ api_lorry_rules: { seqScans: [{ relation: "public.lorry_rules", bytes: 106_496, rows: null }] } }), "rows null", "? /v1/fuel-options api_lorry_rules: sequential scan on public.lorry_rules of unknown size (rows: null), not judged");
  });

  it("a statement named with a null budget (not measured yet): its plan judged, its exec time not, the gate 2", async () => {
    const pending = JSON.stringify({ ...budgets, "/v1/germany": { statements: { api_lookup_eva: { execMsPerCall: null } } } });
    const v = await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: { execMs: 1e6 } })), budgetsJson: pending, called });
    expect(v.code).toBe(2);
    expect(v.lines).toContain("? /v1/germany api_lookup_eva: no exec budget set in api-statements.json yet, exec ms per call not judged");
    // the rules that need no budget still judge it: a re-plan is red
    expect((await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: { plans: 2 } })), budgetsJson: pending, called })).code).toBe(1);
  });

  it("an unjudged plan does not hide a red figure: the gate is 1", async () => {
    const v = await runGate({ env, fetchImpl: stub(200, answer({ api_lookup_eva: { plan: [], plans: 2 } })), budgetsJson, called });
    expect(v.code).toBe(1);
    expect(v.lines).toContain("? /v1/germany api_lookup_eva: no plan explained yet (an empty plan), not judged");
  });

  it("asks the ops path with windowS, the ops key as a Bearer, and a plain 30 s timeout", async () => {
    let seen: { url: string; auth: string | undefined } | undefined;
    const f: OpsFetch = (url, init) => {
      seen = { url, auth: init.headers["authorization"] };
      return Promise.resolve({ status: 200, json: () => Promise.resolve(answer()) });
    };
    await readOps("http://api.test", "k", DEFAULT_WINDOW_S, f);
    expect(seen).toEqual({ url: `http://api.test${example.request}`, auth: "Bearer k" });
    expect(READ_TIMEOUT_MS).toBe(30_000);
  });

  it("the real budgets file is red today: it names the place cards' statements only, none measured yet", async () => {
    const file = parseBudgets(JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as unknown);
    const v = await runGate({ env, fetchImpl: stub(200, answer()), budgetsJson: readFileSync(BUDGETS_FILE, "utf8"), called: calledEndpoints(SRC_DIR) });
    expect(v.code).toBe(1);
    const listed = ["/v1/place-cards", "/v1/fuel/board"];
    for (const p of calledEndpoints(SRC_DIR).filter((x) => !listed.includes(x))) expect(v.lines).toContain(`✗ ${p}: no statements listed`);
    // the fuel board's two statements (viafrei-api's fuel.go), not measured yet
    expect(Object.entries(file["/v1/fuel/board"]!.statements)).toEqual([["api_fuel_board", { execMsPerCall: null }], ["api_fuel_summary", { execMsPerCall: null }]]);
    expect(v.lines).not.toContain("✗ /v1/fuel/board: no statements listed");
    // the bundle's: the 45 statements the API's PlacePageStatements() names, each without a budget yet
    const cards = Object.entries(file["/v1/place-cards"]!.statements);
    expect(cards).toHaveLength(45);
    expect(cards.every(([n, b]) => n.startsWith("api_") && b.execMsPerCall === null)).toBe(true);
    expect(v.lines).not.toContain("✗ /v1/place-cards: no statements listed");
    expect(v.lines).toContain("✗ /v1/place-cards api_zones_at: the API reports no such statement");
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
