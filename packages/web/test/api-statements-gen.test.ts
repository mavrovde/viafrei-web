/**
 * The generator of api-statements.json (viafrei-web#63; review of 68f1a77, finding 2): the committed file is
 * re-derived from the two committed fixtures (the mapper's inputs and the production read it was made from), and
 * every rule of the derivation and of the collection is pinned on small planted inputs.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUDGETS_FILE, rulesOf } from "../scripts/api-plan-gate.js";
import {
  FACTOR, FIXTURES, MAPPER_DIR, generate, FLOOR_MS, MIN_CALLS, NO_STATEMENTS, PLACE_CARDS, carryRead, collectInputs, deriveBudgets, withCaps, type Caps, placePageStatements, render, routesOf, trimRead,
  backgroundBudget, resolveSuccessors, withAcceptedScans, planPrint, seenOf, type AcceptedScansFixture, type SeenStatement, type Background, type Inputs, type Read, type Successors,
} from "../scripts/api-statements-gen.js";

const fixture = <T>(f: string): T => JSON.parse(readFileSync(join(FIXTURES, f), "utf8")) as T;

describe("the committed budgets", () => {
  it("are the derivation of the committed inputs and read, byte for byte", () => {
    const inputs = fixture<Inputs>("inputs.json");
    const r = fixture<Read>("read.json");
    const succ = fixture<Successors>("successors.json");
    expect(render(withAcceptedScans(withCaps(deriveBudgets(inputs, r, fixture<Background>("background.json"), succ), fixture<Caps>("caps.json")), inputs, fixture<AcceptedScansFixture>("accepted-scans.json"), r))).toBe(
      readFileSync(BUDGETS_FILE, "utf8"),
    );
  });
  it("the read fixture holds names, queryIds and figures only, no SQL", () => {
    const read = fixture<Read>("read.json");
    for (const s of read.statements) {
      expect(Object.keys(s).filter((k) => k !== "from").sort()).toEqual(["calls", "execMs", "name", "queryId"]);
      // a statement production has not run yet has no queryId, and no figures
      if (s.queryId === null) expect([s.calls, s.execMs], s.name).toEqual([0, 0]);
      else expect(s.queryId, s.name).toMatch(/^-?\d+$/u);
    }
    expect(Object.keys(read.window).sort()).toEqual(["from", "seconds", "to"]);
  });
  it("the inputs name the API version they were mapped from, and the budgets file carries it as $api", () => {
    const api = fixture<Inputs>("inputs.json").api;
    expect(api).toMatch(/^v\d+\.\d+\.\d+$/u);
    expect((JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as { $api: unknown }).$api).toBe(api);
  });
});

const NO_BG: Background = { measured: "", statements: {} };
const read = (rows: [string, number, number][]): Read => ({
  window: { seconds: 300, from: "2026-12-17T09:17:51.046Z", to: "2026-12-17T09:22:51.046Z" },
  statements: rows.map(([name, calls, execMs]) => ({ name, queryId: null, calls, execMs })),
});
const budgetOf = (calls: number, execMs: number, p95Ms = 800): unknown => {
  const out = deriveBudgets({ api: "v0.0.0", endpoints: { "/v1/x": { p95Ms, statements: ["api_x"] } } }, read([["api_x", calls, execMs]]));
  return (out["/v1/x"] as { statements: Record<string, { execMsPerCall: number }> }).statements["api_x"]!.execMsPerCall;
};

describe("the derivation", () => {
  it("the floor is the gate's PLAN_GATE_MIN_CALLS: a lower one budgets from fewer calls, a bad one is refused", () => {
    const one = (minCalls: number) =>
      (deriveBudgets({ api: "v0.0.0", endpoints: { "/v1/x": { p95Ms: 800, statements: ["api_x"] } } }, read([["api_x", 10, 101]]), undefined, undefined, minCalls)["/v1/x"] as {
        statements: Record<string, { execMsPerCall: number }>;
      }).statements["api_x"]!.execMsPerCall;
    expect([one(MIN_CALLS), one(10)]).toEqual([800, 31]);
    expect(rulesOf({ PLAN_GATE_MIN_CALLS: "10" }).minCalls).toBe(10);
    expect(() => rulesOf({ PLAN_GATE_MIN_CALLS: "0" })).toThrow("PLAN_GATE_MIN_CALLS must be a whole number of calls, at least 1, got 0");
  });
  it(`at ${String(MIN_CALLS)} calls: ${String(FACTOR)} times the mean, rounded up; one call fewer: the class p95`, () => {
    expect(budgetOf(MIN_CALLS, 30 * 10.1)).toBe(31);
    expect(budgetOf(MIN_CALLS - 1, 29 * 10.1)).toBe(800);
  });
  it(`at least ${String(FLOOR_MS)} ms, at most the class p95`, () => {
    expect(budgetOf(100, 1)).toBe(FLOOR_MS);
    expect(budgetOf(100, 100 * 300, 800)).toBe(800);
  });
  it("the comment states the window, the rules, the API version and the limitation", () => {
    const c = deriveBudgets({ api: "v9.9.9", endpoints: {} }, read([])).$comment as string;
    expect(c).toContain("viafrei-api v9.9.9");
    expect(c).toContain("one production read of 300 s (2026-12-17T09:17:51Z to 2026-12-17T09:22:51Z, viafrei-infra's scripts/api-ops-probe.sh): a statement");
    expect(c).toContain("Judged against that same read, the budgets can flag only design-target breaches (the cap); against a later read, a regression past 3 times.");
  });
  it("the comment names the read's own source, and the statements carried from an earlier read", () => {
    const r = { ...read([["api_x", 1, 1]]), source: "a psql read" };
    const c = deriveBudgets({ api: "v9.9.9", endpoints: {} }, { ...r, statements: [{ ...r.statements[0]!, from: "2026-12-01T00:00:00Z" }] }).$comment as string;
    expect(c).toContain("(2026-12-17T09:17:51Z to 2026-12-17T09:22:51Z, a psql read): 1 statement(s) whose queryId is unchanged, or whose new text ran too seldom to be measured, keep the figures of an earlier read (their from in read.json); a statement");
  });
  it("writes the map's API version as $api", () => {
    expect(deriveBudgets({ api: "v9.9.9", endpoints: {} }, read([])).$api).toBe("v9.9.9");
  });
  it("an endpoint with no statement takes its reason from NO_STATEMENTS, else it throws", () => {
    const out = deriveBudgets({ api: "v0", endpoints: { "/v1/pressure": { p95Ms: 50, statements: [] } } }, read([]));
    expect(out["/v1/pressure"]).toEqual({ statements: {}, noStatements: NO_STATEMENTS["/v1/pressure"] });
    expect(() => deriveBudgets({ api: "v0", endpoints: { "/v1/y": { p95Ms: 50, statements: [] } } }, read([]))).toThrow("/v1/y runs no named statement, and NO_STATEMENTS does not say why");
  });
  it("a mapped statement the read does not hold throws", () => {
    expect(() => deriveBudgets({ api: "v0", endpoints: { "/v1/x": { p95Ms: 50, statements: ["api_gone"] } } }, read([]))).toThrow("/v1/x api_gone: not in the read");
  });
});

describe("the background class (the API lane's kept-read statements, 2026-12-17)", () => {
  const bg: Background = { measured: "2026-12-17T10:03Z/2026-12-17T11:05Z", statements: { api_x: { meanMs: 1194, p95Ms: 1471 } } };
  const derive = (b: Background = bg) =>
    (deriveBudgets({ api: "v0", endpoints: { "/v1/x": { p95Ms: 800, statements: ["api_x", "api_y"] } } }, read([["api_x", 100, 100], ["api_y", 100, 100]]), b)["/v1/x"] as {
      statements: Record<string, { execMsPerCall: number }>;
    }).statements;
  it("budgets a background statement from its own measurement, over the request class's p95", () => {
    expect(derive().api_x!.execMsPerCall).toBe(3582);
    expect(derive().api_y!.execMsPerCall).toBe(5);
  });
  it(`${String(FACTOR)} times the mean, at least the measured p95, at least ${String(FLOOR_MS)} ms; a mean with no p95 sampled`, () => {
    expect(backgroundBudget({ meanMs: 1194, p95Ms: 1471 })).toBe(3582);
    expect(backgroundBudget({ meanMs: 1, p95Ms: 30 })).toBe(30);
    expect(backgroundBudget({ meanMs: 1, p95Ms: 3 })).toBe(FLOOR_MS);
    expect(backgroundBudget({ meanMs: 188, p95Ms: null })).toBe(564);
    expect(() => backgroundBudget({ meanMs: Number.NaN, p95Ms: 1 })).toThrow("a background mean must be a number of ms, got NaN");
    expect(() => backgroundBudget({ meanMs: -1, p95Ms: 1 })).toThrow("a background mean must be a number of ms, got -1");
    expect(backgroundBudget({ meanMs: 41, p95Ms: 90, budgetMs: 60, budgetBasis: "derived" })).toBe(60);
    expect(backgroundBudget({ meanMs: 41, p95Ms: 90, budgetMs: FLOOR_MS, budgetBasis: "derived" })).toBe(FLOOR_MS);
    expect(() => backgroundBudget({ meanMs: 41, p95Ms: 90, budgetMs: FLOOR_MS - 1, budgetBasis: "derived" })).toThrow(
      `a background budget must be a whole number of ms, at least ${String(FLOOR_MS)}, got ${String(FLOOR_MS - 1)}`,
    );
    expect(() => backgroundBudget({ meanMs: 41, p95Ms: 90, budgetMs: 60.5, budgetBasis: "derived" })).toThrow("got 60.5");
    expect(() => backgroundBudget({ meanMs: 41, p95Ms: 90, budgetMs: 60 })).toThrow("a background budget of 60 ms needs its budgetBasis");
    expect(() => backgroundBudget({ meanMs: 41, p95Ms: 90, budgetMs: 60, budgetBasis: " " })).toThrow("needs its budgetBasis");
    expect(backgroundBudget({ meanMs: 41, p95Ms: 90, budgetMs: 123, budgetBasis: "derived" })).toBe(123);
    expect(() => backgroundBudget({ meanMs: 41, p95Ms: 90, budgetMs: 124, budgetBasis: "derived" })).toThrow(
      "a background budget may only tighten: 124 ms is above the derived 123 ms",
    );
    expect(() => backgroundBudget({ meanMs: 1, p95Ms: 200, budgetMs: 201, budgetBasis: "derived" })).toThrow("above the derived 200 ms");
  });
  it("a background name no endpoint lists (misspelt, renamed) is refused", () => {
    expect(() => derive({ ...bg, statements: { ...bg.statements, api_xx: { meanMs: 1, p95Ms: 1 } } })).toThrow("background statement api_xx: no endpoint lists it");
  });
  it("the comment names the class when there is one, and not otherwise", () => {
    const withBg = deriveBudgets({ api: "v0", endpoints: { "/v1/x": { p95Ms: 800, statements: ["api_x"] } } }, read([["api_x", 100, 100]]), bg).$comment as string;
    expect(withBg).toContain("The background class: the API's kept-read statements its keepers refresh off the request path (1 named, measured 2026-12-17T10:03Z/2026-12-17T11:05Z");
    expect(deriveBudgets({ api: "v0", endpoints: {} }, read([])).$comment as string).not.toContain("background class");
  });
  it("the committed file gives every background statement its measured budget under every endpoint", () => {
    const b = fixture<Background>("background.json");
    const file = JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as Record<string, { statements?: Record<string, { execMsPerCall: number }> }>;
    const seen = new Set<string>();
    for (const [p, e] of Object.entries(file)) {
      if (p.startsWith("$")) continue;
      for (const [n, m] of Object.entries(b.statements)) {
        const got = e.statements?.[n];
        if (got === undefined) continue;
        seen.add(n);
        expect(got.execMsPerCall, `${p} ${n}`).toBe(backgroundBudget(m));
      }
    }
    // every background statement is listed under at least one endpoint
    expect([...seen].sort()).toEqual(Object.keys(b.statements).sort());
  });
});

describe("the accepted scans (the API lane's EXPLAIN ANALYZE, 2026-12-17), each bound to its statement's queryId", () => {
  const inputs: Inputs = { api: "v2.16.1", endpoints: { "/v1/x": { p95Ms: 800, statements: ["api_x"] } } };
  const scan = { statement: "api_x", relation: "public.t", queryId: "-7", kind: "never-executed", why: "never executed", evidence: "never executed, 0.1 ms", plan: "p1", meanMs: 1, maxMs: 2 };
  const a: AcceptedScansFixture = { measured: "2026-12-17", scans: [scan] };
  const r: Read = { ...read([["api_x", 1, 1]]), statements: [{ name: "api_x", queryId: "-7", calls: 1, execMs: 1 }] };
  it("are written as $acceptedScans with their queryIds, whatever the map's version", () => {
    const w = withAcceptedScans({ $comment: "c" }, inputs, a, r);
    expect(w.$acceptedScans).toEqual({ measured: "2026-12-17", scans: [scan] });
    expect(w.$comment).toMatch(/^c \$acceptedScans: the large sequential scans the gate accepts \(1\)/u);
    expect(withAcceptedScans({ $comment: "c" }, inputs, { ...a, scans: [] }, r)).toEqual({ $comment: "c" });
    expect(withAcceptedScans({}, { ...inputs, api: "v9.0.0" }, a, r).$acceptedScans).toEqual({ measured: "2026-12-17", scans: [scan] });
  });
  const old = { ...a, scans: [{ ...scan, queryId: "8" }] };
  const carry = (seen: ReadonlyMap<string, SeenStatement>): { scans: unknown; notes: string[] } => {
    const notes: string[] = [];
    return { scans: (withAcceptedScans({}, inputs, old, r, seen, notes).$acceptedScans as AcceptedScansFixture).scans, notes };
  };
  it("whose statement's text changed and whose plan did not: bound to the new queryId, naming the one it was measured on", () => {
    const kept = [{ ...scan, queryId: "-7", measuredOn: "8" }];
    const note = "accepted scan api_x public.t: the text changed (queryId 8 to -7), the plan is the one measured and the cost within 2 ms: still accepted";
    for (const meanMs of [0, 2]) expect(carry(new Map([["api_x", { plan: "p1", meanMs }]])), String(meanMs)).toEqual({ scans: kept, notes: [note] });
  });
  it("whose plan or cost is another: left on the old queryId, which the gate judges red, and said", () => {
    const said = (why: string): unknown => ({ scans: old.scans, notes: [`accepted scan api_x public.t: measured on queryId 8, the read reports -7, and ${why}: measure it again`] });
    expect(carry(new Map([["api_x", { plan: "p2", meanMs: 1 }]]))).toEqual(said("its plan is another"));
    expect(carry(new Map([["api_x", { plan: "p1", meanMs: 2.1 }]]))).toEqual(said("2.1 ms per call is over the 2 ms it may take"));
    // a branch that never ran and now does leaves the plan as it was: without a call nobody knows what it costs
    expect(carry(new Map([["api_x", { plan: "p1", meanMs: null }]]))).toEqual(said("no call in the window, cost unknown"));
    expect(carry(new Map([["api_x", { plan: null, meanMs: 1 }]]))).toEqual(said("the read gives no plan"));
    expect(carry(new Map())).toEqual(said("the read gives no plan"));
  });
  it("of a statement no endpoint lists, or the read reports without a queryId: left out, and said", () => {
    const notes: string[] = [];
    expect(withAcceptedScans({ $comment: "c" }, inputs, { ...a, scans: [{ ...scan, statement: "api_y" }] }, r, new Map(), notes)).toEqual({ $comment: "c" });
    expect(withAcceptedScans({}, inputs, a, read([["api_x", 1, 1]]), new Map(), notes)).toEqual({});
    expect(notes).toEqual(["accepted scan api_y public.t: left out, no endpoint lists api_y", "accepted scan api_x public.t: left out, the read reports no queryId"]);
  });
  it("a plan's fingerprint: the day partitions of a table are one node, any other difference is another plan", () => {
    const n = (type: string, relation: string | null = null): { type: string; relation: string | null } => ({ type, relation });
    const base = planPrint([n("Append"), n("Index Scan", "public.e_20261224"), n("Index Scan", "public.e_20261225"), n("Seq Scan", "public.t")]);
    expect(base).toMatch(/^[0-9a-f]{16}$/u);
    expect(planPrint([n("Append"), n("Index Scan", "public.e_20270101"), n("Seq Scan", "public.t")])).toBe(base);
    for (const other of [
      [n("Append"), n("Seq Scan", "public.e_20261225"), n("Seq Scan", "public.t")],
      [n("Append"), n("Index Scan", "public.e_20261225"), n("Result"), n("Seq Scan", "public.t")],
      [n("Append"), n("Index Scan", "public.e_20261225"), n("Seq Scan", "public.u")],
      [n("Index Scan", "public.e_20261225"), n("Append"), n("Seq Scan", "public.t")],
      // a repeated neighbour that is no day partition is one more read of the table
      [n("Append"), n("Index Scan", "public.e_20261225"), n("Seq Scan", "public.t"), n("Seq Scan", "public.t")],
      [n("Append"), n("Append"), n("Index Scan", "public.e_20261225"), n("Seq Scan", "public.t")],
      // the table itself, or one named like it, is not its partitions
      [n("Append"), n("Index Scan", "public.e"), n("Seq Scan", "public.t")],
      [n("Append"), n("Index Scan", "public.e_day"), n("Seq Scan", "public.t")],
      [n("Append"), n("Index Scan", "public.e_20261225"), n("Index Scan", "public.f_20261225"), n("Seq Scan", "public.t")],
    ]) expect(planPrint(other), JSON.stringify(other)).not.toBe(base);
  });
  it("the read's plan and mean count only where the database holds them", () => {
    const plan = [{ type: "Seq Scan", relation: "public.t" }];
    const seen = (o: object): SeenStatement | undefined => {
      const s = { name: "api_x", queryId: "1", since: "2026-12-25T04:19:48Z", held: true, calls: 2, plans: 0, planMs: 0, execMs: 5, rows: 1, sharedBlocksRead: 0, tempBlocksRead: 0, tempBlocksWritten: 0, plan, seqScans: [], explainError: null, ...o };
      return seenOf({ data: { window: { seconds: 300, from: "2026-12-25T04:19:48Z", to: "2026-12-25T04:24:48Z" }, statements: [s] } }).get("api_x");
    };
    const print = planPrint(plan);
    expect(seen({})).toEqual({ plan: print, meanMs: 2.5 });
    for (const o of [{ calls: 0, execMs: 0 }, { held: false }, { since: null }]) expect(seen(o), JSON.stringify(o)).toEqual({ plan: print, meanMs: null });
    for (const o of [{ explainError: "failed" }, { plan: [] }]) expect(seen(o), JSON.stringify(o)).toEqual({ plan: null, meanMs: 2.5 });
  });
  it("the fixture's scans each carry the queryId the committed read reports for their statement", () => {
    const f = fixture<AcceptedScansFixture>("accepted-scans.json");
    const ids = new Map(fixture<Read>("read.json").statements.map((s) => [s.name, s.queryId]));
    expect(f.scans.length).toBeGreaterThan(0);
    for (const x of f.scans) {
      expect(x.queryId, x.statement).toBe(ids.get(x.statement));
      expect(x.plan, x.statement).toMatch(/^[0-9a-f]{16}$/u);
    }
  });
  it("the fixture's maxMs is twice production's mean, at least 1, and never above the statement's lowest budget", () => {
    const map = JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as Record<string, { statements?: Record<string, { execMsPerCall: number }> }>;
    for (const x of fixture<AcceptedScansFixture>("accepted-scans.json").scans) {
      const budgets = Object.values(map).flatMap((e) => e.statements?.[x.statement]?.execMsPerCall ?? []);
      expect(budgets.length, x.statement).toBeGreaterThan(0);
      expect(x.meanMs, x.statement).toBeGreaterThan(0);
      expect(x.evidence, x.statement).toContain(`production's mean ${String(x.meanMs)} ms per call`);
      expect(x.maxMs, x.statement).toBe(Math.min(Math.max(1, Math.ceil(2 * x.meanMs)), ...budgets));
    }
  });
});

describe("a statement that replaces others: the lowest budget it replaces, per endpoint, until a read measures it", () => {
  // #507: api_area_punctuality_snapshot replaces the four reads of an area's punctuality
  const olds = ["api_area_punctuality", "api_area_punctuality_previous", "api_area_punctuality_kreis"];
  const succ: Successors = { statements: { api_snap: { replaces: olds, basis: "viafrei-api#507" } } };
  const prior = {
    $api: "v2.17.2",
    "/v1/a": { statements: { api_area_punctuality: { execMsPerCall: 118 }, api_area_punctuality_previous: { execMsPerCall: 105 }, api_area_punctuality_kreis: { execMsPerCall: 14 } } },
    "/v1/b": { statements: { api_area_punctuality: { execMsPerCall: 90 }, api_area_punctuality_previous: { execMsPerCall: 120 } } },
  };
  const inputs: Inputs = {
    api: "v2.18.0",
    endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_snap", "api_x"] }, "/v1/b": { p95Ms: 200, statements: ["api_snap"] } },
    prepared: ["api_snap", "api_x"],
  };
  const r = read([["api_x", 100, 100]]);
  const resolved = resolveSuccessors(succ, prior, inputs, r);
  const under = (b: Record<string, unknown>, p: string): Record<string, { execMsPerCall: number }> => (b[p] as { statements: Record<string, { execMsPerCall: number }> }).statements;

  it("carries, under each endpoint, the lowest committed budget of the statements it replaces there, with the map they came from", () => {
    expect(resolved).toEqual({ statements: { api_snap: { replaces: olds, basis: "viafrei-api#507", budgets: { "/v1/a": 14, "/v1/b": 90 }, from: "v2.17.2" } } });
    const b = deriveBudgets(inputs, r, NO_BG, resolved);
    expect(under(b, "/v1/a")).toEqual({ api_snap: { execMsPerCall: 14 }, api_x: { execMsPerCall: 5 } });
    expect(under(b, "/v1/b")).toEqual({ api_snap: { execMsPerCall: 90 } });
    expect(b.$comment as string).toContain("The successors: 1 statement(s) that replace others and production has not measured yet carry");
    expect(deriveBudgets({ ...inputs, endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_x"] } } }, r, NO_BG, { statements: {} }).$comment as string).not.toContain("successors");
    // without its carried budget, an unmeasured successor has none
    expect(() => deriveBudgets(inputs, r)).toThrow("/v1/a api_snap: not in the read");
  });
  it("never above any statement it replaces under that endpoint", () => {
    for (const [p, b] of Object.entries(resolved.statements["api_snap"]!.budgets!)) {
      for (const o of olds) {
        const was = (prior as Record<string, unknown>)[p] as { statements: Record<string, { execMsPerCall: number } | undefined> };
        if (was.statements[o] !== undefined) expect(b, `${p} ${o}`).toBeLessThanOrEqual(was.statements[o].execMsPerCall);
      }
    }
  });
  it("a read that measures it replaces the carried budget: the run drops it, and a fixture still carrying it is refused", () => {
    const measured = read([["api_x", 100, 100], ["api_snap", 100, 6000]]);
    expect(resolveSuccessors(succ, prior, inputs, measured)).toEqual({ statements: {} });
    expect(under(deriveBudgets(inputs, measured), "/v1/b")).toEqual({ api_snap: { execMsPerCall: 180 } });
    expect(() => deriveBudgets(inputs, measured, NO_BG, resolved)).toThrow("successor api_snap: the read measures it, so its carried budget is gone: run the generator");
  });
  it("refuses one with no budget to carry, one naming a statement the committed map lacks, and one with no basis or nothing it replaces", () => {
    const onC: Inputs = { ...inputs, endpoints: { ...inputs.endpoints, "/v1/c": { p95Ms: 200, statements: ["api_snap"] } } };
    expect(() => resolveSuccessors(succ, prior, onC, r)).toThrow("/v1/c api_snap: none of api_area_punctuality, api_area_punctuality_previous, api_area_punctuality_kreis has a budget under /v1/c in the committed map");
    expect(() => resolveSuccessors({ statements: { api_snap: { replaces: ["api_misspelt"], basis: "b" } } }, prior, inputs, r)).toThrow("successor api_snap: the committed map holds no api_misspelt");
    expect(() => resolveSuccessors({ statements: { api_snap: { replaces: olds, basis: " " } } }, prior, inputs, r)).toThrow("successor api_snap: no basis");
    expect(() => resolveSuccessors({ statements: { api_snap: { replaces: [], basis: "b" } } }, prior, inputs, r)).toThrow("successor api_snap: it must replace at least one other statement");
    expect(() => resolveSuccessors({ statements: { api_snap: { replaces: ["api_snap"], basis: "b" } } }, prior, inputs, r)).toThrow("it must replace at least one other statement");
    expect(() => deriveBudgets(inputs, r, NO_BG, { statements: { api_snap: { ...resolved.statements["api_snap"]!, budgets: { "/v1/a": 14 } } } })).toThrow(
      "/v1/b api_snap: a successor with no carried budget under /v1/b: run the generator",
    );
    expect(() => deriveBudgets(inputs, r, NO_BG, { statements: { api_snap: { ...resolved.statements["api_snap"]!, budgets: { "/v1/a": 14, "/v1/b": 0 } } } })).toThrow("a successor with no carried budget under /v1/b");
    expect(() => deriveBudgets({ ...inputs, endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_x"] } } }, r, NO_BG, resolved)).toThrow("successor api_snap: no endpoint lists it");
  });
});

describe("the map refuses a name the API does not prepare", () => {
  const inputs: Inputs = { api: "v2.18.0", endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_snap", "api_x"] } }, prepared: ["api_snap", "api_x"] };
  const r: Read = { ...read([]), statements: [{ name: "api_x", queryId: "-7", calls: 100, execMs: 100 }] };
  const succ: Successors = { statements: { api_snap: { replaces: ["api_area_punctuality"], basis: "b", budgets: { "/v1/a": 14 }, from: "v2.17.2" } } };
  it("a listed statement, a background one, a successor or an accepted scan's statement it does not prepare", () => {
    expect(deriveBudgets(inputs, r, NO_BG, succ)["$api"]).toBe("v2.18.0");
    // a statement the API dropped (#507: api_area_punctuality), still listed from an old map
    expect(() => deriveBudgets({ ...inputs, endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_area_punctuality", "api_snap", "api_x"] } } }, read([["api_area_punctuality", 1, 1], ["api_x", 1, 1]]), NO_BG, succ)).toThrow(
      "api_area_punctuality: listed, and the API does not prepare it",
    );
    expect(() => deriveBudgets({ ...inputs, prepared: ["api_snap"] }, r, { measured: "m", statements: { api_x: { meanMs: 1, p95Ms: 1 } } }, succ)).toThrow("api_x: listed, and the API does not prepare it");
    expect(() => deriveBudgets({ ...inputs, prepared: ["api_x"], endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_x"] } } }, r, { measured: "m", statements: {} }, { statements: { ...succ.statements } })).toThrow(
      "successor api_snap: the API does not prepare it",
    );
    const notes: string[] = [];
    const gone = { statement: "api_x", relation: "public.t", queryId: "-7", kind: "never-executed", why: "w", evidence: "e", plan: "p", meanMs: 0.1, maxMs: 1 };
    expect(withAcceptedScans({}, { ...inputs, prepared: ["api_snap"] }, { measured: "m", scans: [gone] }, r, new Map(), notes)).toEqual({});
    expect(notes).toEqual(["accepted scan api_x public.t: left out, the API does not prepare api_x"]);
  });
  it("a background statement it does not prepare, though an endpoint lists it", () => {
    const bgInputs: Inputs = { ...inputs, endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_x"] } }, prepared: ["api_x"] };
    expect(deriveBudgets(bgInputs, r, { measured: "m", statements: { api_x: { meanMs: 1, p95Ms: 1 } } })["$api"]).toBe("v2.18.0");
    expect(() => deriveBudgets({ ...bgInputs, prepared: ["api_x", "api_y"], endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_x", "api_y"] } } }, read([["api_x", 1, 1], ["api_y", 1, 1]]), { measured: "m", statements: { api_z: { meanMs: 1, p95Ms: 1 } } })).toThrow(
      "background statement api_z: no endpoint lists it",
    );
  });
  it("a successor whose replaced statement the API still prepares replaces nothing", () => {
    expect(() => deriveBudgets({ ...inputs, prepared: ["api_area_punctuality", "api_snap", "api_x"] }, r, NO_BG, succ)).toThrow("successor api_snap: the API still prepares api_area_punctuality, which it replaces");
  });
  it("a map made before the prepared names were recorded carries no successor", () => {
    const old: Inputs = { api: inputs.api, endpoints: inputs.endpoints };
    expect(() => deriveBudgets(old, r, NO_BG, succ)).toThrow("successor api_snap: the map does not record the statements the API prepares (prepared): regenerate it");
    expect(deriveBudgets({ ...old, endpoints: { "/v1/a": { p95Ms: 200, statements: ["api_x"] } } }, r)["$api"]).toBe("v2.18.0");
  });
});

describe("carryRead: figures follow the statement's text, not the API version", () => {
  const prior: Read = { window: { seconds: 300, from: "2026-12-01T00:00:00Z", to: "2026-12-01T00:05:00Z" }, statements: [
    { name: "api_same", queryId: "1", calls: 100, execMs: 50 },
    { name: "api_changed", queryId: "2", calls: 100, execMs: 50 },
    { name: "api_unknown", queryId: null, calls: 100, execMs: 50 },
    { name: "api_older", queryId: "4", calls: 7, execMs: 7, from: "2026-11-01T00:00:00Z" },
  ] };
  const next: Read = { ...read([]), statements: [
    { name: "api_same", queryId: "1", calls: 9, execMs: 900 },
    { name: "api_changed", queryId: "3", calls: 90, execMs: 900 },
    { name: "api_unknown", queryId: null, calls: 9, execMs: 900 },
    { name: "api_older", queryId: "4", calls: 9, execMs: 900 },
    { name: "api_new", queryId: "5", calls: 9, execMs: 900 },
  ] };
  it("an unchanged queryId keeps the prior figures and their from; a changed, unknown or new one takes the new read's", () => {
    expect(carryRead(prior, next)).toEqual({ ...next, statements: [
      { name: "api_same", queryId: "1", calls: 100, execMs: 50, from: "2026-12-01T00:00:00Z" },
      { name: "api_changed", queryId: "3", calls: 90, execMs: 900 },
      { name: "api_unknown", queryId: null, calls: 9, execMs: 900 },
      { name: "api_older", queryId: "4", calls: 7, execMs: 7, from: "2026-11-01T00:00:00Z" },
      { name: "api_new", queryId: "5", calls: 9, execMs: 900 },
    ] });
  });
  it("no prior read: the new one as it is", () => {
    expect(carryRead(null, next)).toBe(next);
  });

  it("a changed text the new read holds too few calls of keeps its measured figures: no budget is loosened unmeasured", () => {
    const at = (from: string) => ({ seconds: 300, from, to: from });
    const prior: Read = { window: at("2026-12-20T00:00:00Z"), statements: [{ name: "api_few", queryId: "1", calls: 31, execMs: 710 }, { name: "api_many", queryId: "2", calls: 31, execMs: 710 }, { name: "api_never", queryId: "3", calls: 2, execMs: 9 }] };
    const next: Read = { window: at("2026-12-22T00:00:00Z"), statements: [{ name: "api_few", queryId: "11", calls: 29, execMs: 9000 }, { name: "api_many", queryId: "12", calls: 30, execMs: 9000 }, { name: "api_never", queryId: "13", calls: 1, execMs: 5 }] };
    expect(carryRead(prior, next, 30).statements).toEqual([
      { name: "api_few", queryId: "11", calls: 31, execMs: 710, from: "2026-12-20T00:00:00Z" },
      next.statements[1],
      next.statements[2],
    ]);
  });

  it("a cap holds a budget under every endpoint, loosens none, and refuses a name no endpoint lists", () => {
    const b = { "/v1/a": { statements: { api_x: { execMsPerCall: 60 }, api_y: { execMsPerCall: 60 } } }, "/v1/b": { statements: { api_x: { execMsPerCall: 9 } } } };
    const capped = withCaps(b, { statements: { api_x: { maxMs: 25, basis: "b" } } });
    expect(capped["/v1/a"]).toEqual({ statements: { api_x: { execMsPerCall: 25 }, api_y: { execMsPerCall: 60 } } });
    expect(capped["/v1/b"]).toEqual(b["/v1/b"]);
    expect(withCaps(b, null)).toBe(b);
    expect(() => withCaps(b, { statements: { api_z: { maxMs: 25, basis: "b" } } })).toThrow(/cap api_z: no endpoint lists it/u);
  });
});

describe("trimRead", () => {
  it("keeps the window, a source it names, and each statement's name, queryId, calls and exec ms", () => {
    const r = trimRead({ data: { window: { seconds: 60, from: "a", to: "b", extra: 1 }, statements: [{ name: "api_x", calls: 2, execMs: 3, plan: [], queryId: "1" }, { name: "api_y", calls: 0, execMs: 0, queryId: null }] } });
    expect(r).toEqual({ window: { seconds: 60, from: "a", to: "b" }, statements: [{ name: "api_x", queryId: "1", calls: 2, execMs: 3 }, { name: "api_y", queryId: null, calls: 0, execMs: 0 }] });
    expect(trimRead({ data: { window: { seconds: 60, from: "a", to: "b" }, source: "psql", statements: [] } }).source).toBe("psql");
    expect(trimRead({ data: { window: { seconds: 60, from: "a", to: "b" }, source: " ", statements: [] } })).not.toHaveProperty("source");
  });
  it("throws on another shape", () => {
    for (const b of [{}, { data: { window: { seconds: 1, from: "a", to: "b" } } }, { data: { statements: [] } }]) expect(() => trimRead(b)).toThrow("the read is not an ops answer");
  });
});

const serverGo = `
		{id: "getFuel", method: http.MethodGet, path: "/v1/fuel", surface: onPublic, register: registerFuel},
		{id: "getWeather", method: http.MethodGet, path: "/v1/weather", register: registerWeather},
		{id: "getCards", method: http.MethodGet, path: "/v1/place-cards", register: registerPlaceCards},
		{id: "postRefresh", method: http.MethodPost, path: "/v1/refreshes", register: registerRefresh},
		{id: "getPressure", method: http.MethodGet, path: "/v1/pressure", register: registerPressure},
`;
const cardsGo = `{name: "fuel", op: "getFuel", path: "/v1/fuel", query: atQuery()},\n{name: "weather", op: "getWeather", path: "/v1/weather"},`;
const warmGo = `var placePageStatements = []string{\n\t"api_page_a", "api_page_gone",\n}\nvar other = []string{"api_not_this"}`;
const classesTsv = "# class p50 p95 p99\nlookup\t20\t50\t80\nheavy\t200\t800\t1200\n";
const operationsTsv = "# operation\tclass\ngetFuel\tlookup\ngetWeather\theavy\ngetCards\theavy\ngetPressure\tlookup\n";
const map = { registerFuel: ["api_fuel"], registerWeather: ["api_weather", "api_fuel"], registerPlaceCards: [], registerPressure: [] };
const base = { api: "v1.2.3", serverGo, cardsGo, warmGo, classesTsv, operationsTsv, map, readNames: new Set(["api_fuel", "api_weather", "api_page_a"]) };

describe("the collection", () => {
  it("routes: the GET rows only, path to id and register function", () => {
    const r = routesOf(serverGo);
    expect([...r.keys()]).toEqual(["/v1/fuel", "/v1/weather", "/v1/place-cards", "/v1/pressure"]);
    expect(r.get("/v1/fuel")).toEqual({ id: "getFuel", register: "registerFuel" });
  });
  it("placePageStatements: the API's list, nothing after it; a source without it throws", () => {
    expect(placePageStatements(warmGo)).toEqual(["api_page_a", "api_page_gone"]);
    expect(() => placePageStatements("var x = 1")).toThrow("warm_statements.go has no placePageStatements");
  });
  it("per endpoint, sorted: its class p95 and the map's statements; place-cards the union of its cards and the page's held list", () => {
    const i = collectInputs({ ...base, endpoints: ["/v1/weather", PLACE_CARDS, "/v1/fuel", "/v1/pressure"] });
    expect(i).toEqual({
      api: "v1.2.3",
      endpoints: {
        "/v1/fuel": { p95Ms: 50, statements: ["api_fuel"] },
        "/v1/place-cards": { p95Ms: 800, statements: ["api_fuel", "api_page_a", "api_weather"] },
        "/v1/pressure": { p95Ms: 50, statements: [] },
        "/v1/weather": { p95Ms: 800, statements: ["api_weather", "api_fuel"] },
      },
    });
  });
  it("records the names the API prepares, sorted, when the mapper gives them", () => {
    expect(collectInputs({ ...base, endpoints: ["/v1/fuel"], prepared: new Set(["api_weather", "api_fuel"]) }).prepared).toEqual(["api_fuel", "api_weather"]);
    expect(collectInputs({ ...base, endpoints: ["/v1/fuel"] })).not.toHaveProperty("prepared");
  });
  it("throws on an endpoint the API does not route, the map does not hold, or with no class", () => {
    expect(() => collectInputs({ ...base, endpoints: ["/v1/nope"] })).toThrow("the API has no GET route /v1/nope");
    expect(() => collectInputs({ ...base, map: {}, endpoints: ["/v1/fuel"] })).toThrow("the map has no entry for registerFuel (/v1/fuel)");
    expect(() => collectInputs({ ...base, operationsTsv: "getWeather\theavy\n", endpoints: ["/v1/fuel"] })).toThrow("no latency class p95 for getFuel (/v1/fuel)");
    expect(() => collectInputs({ ...base, classesTsv: "lookup\t20\tx\n", endpoints: ["/v1/fuel"] })).toThrow("no latency class p95 for getFuel (/v1/fuel)");
  });
});

describe("the run", () => {
  it("usage without both arguments is 64", () => {
    const io = { read: () => "", write: () => undefined, exec: () => "", tempFile: () => "", endpoints: () => [] };
    expect(generate([], io)).toEqual({ code: 64, out: "usage: api-statements-gen.ts <viafrei-api checkout> <read.json>" });
    expect(generate(["/api"], io).code).toBe(64);
  });
  it("maps every route's register function against the read's names, then writes the inputs, the read and the budgets", () => {
    const files: Record<string, string> = {
      "/r.json": JSON.stringify({ data: { window: { seconds: 300, from: "2026-12-17T09:17:51Z", to: "2026-12-17T09:22:51Z" }, statements: [{ name: "api_fuel", queryId: "11", calls: 40, execMs: 400, plan: [] }] } }),
      "internal/adapters/httpapi/server.go": serverGo,
      "internal/adapters/httpapi/cards.go": cardsGo,
      "internal/adapters/store/warm_statements.go": warmGo,
      "test/perf/classes.tsv": classesTsv,
      "test/perf/operations.tsv": operationsTsv,
      [join(FIXTURES, "background.json")]: JSON.stringify({ measured: "m", statements: { api_fuel: { meanMs: 100, p95Ms: 150 } } }),
      [join(FIXTURES, "accepted-scans.json")]: JSON.stringify({ measured: "m", scans: [] }),
    };
    const enoent = (p: string): never => {
      throw Object.assign(new Error(`no ${p}`), { code: "ENOENT" });
    };
    const written: Record<string, string> = {};
    const calls: [string, readonly string[], string][] = [];
    const r = generate(["/api", "/r.json"], {
      // the API's paths keyed below the checkout (a key naming its internal tree would trip no-digest-references)
      read: (p) => files[p.replace(/^\/api\//u, "")] ?? files[p] ?? enoent(p),
      write: (p, text) => { written[p] = text; },
      exec: (cmd, a, cwd) => { calls.push([cmd, a, cwd]); return cmd === "go" ? JSON.stringify({ registerFuel: ["api_fuel"], $prepared: ["api_fuel"] }) : "v1.2.3\n"; },
      tempFile: (n) => `/tmp/x/${n}`,
      endpoints: () => ["/v1/fuel"],
    });
    expect(r).toEqual({ code: 0, out: "api-statements.json: 1 endpoint(s) from viafrei-api v1.2.3; 0 statement(s) keep an earlier read's figures" });
    expect(calls).toEqual([
      ["go", ["run", ".", "/api", "/tmp/x/names.json", "registerFuel", "registerWeather", "registerPlaceCards", "registerPressure"], MAPPER_DIR],
      ["git", ["describe", "--tags"], "/api"],
    ]);
    expect(JSON.parse(written["/tmp/x/names.json"]!)).toEqual(["api_fuel"]);
    expect(JSON.parse(written[join(FIXTURES, "inputs.json")]!)).toEqual({ api: "v1.2.3", endpoints: { "/v1/fuel": { p95Ms: 50, statements: ["api_fuel"] } }, prepared: ["api_fuel"] });
    expect(written).not.toHaveProperty(join(FIXTURES, "successors.json"));
    expect(JSON.parse(written[join(FIXTURES, "read.json")]!).statements).toEqual([{ name: "api_fuel", queryId: "11", calls: 40, execMs: 400 }]);
    expect(JSON.parse(written[BUDGETS_FILE]!)["/v1/fuel"]).toEqual({ statements: { api_fuel: { execMsPerCall: 300 } } });
    expect(JSON.parse(written[BUDGETS_FILE]!).$api).toBe("v1.2.3");

    // a second run at another API version: the committed read's unchanged statement keeps its figures
    files[join(FIXTURES, "read.json")] = written[join(FIXTURES, "read.json")]!;
    files["/r.json"] = JSON.stringify({ data: { window: { seconds: 300, from: "2026-12-20T09:00:00Z", to: "2026-12-20T09:05:00Z" }, statements: [{ name: "api_fuel", queryId: "11", calls: 90, execMs: 9000 }] } });
    const again = generate(["/api", "/r.json"], {
      read: (p) => files[p.replace(/^\/api\//u, "")] ?? files[p] ?? enoent(p),
      write: (p, text) => { written[p] = text; },
      exec: (cmd) => (cmd === "go" ? JSON.stringify({ registerFuel: ["api_fuel"], $prepared: ["api_fuel"] }) : "v1.3.0\n"),
      tempFile: (n) => `/tmp/x/${n}`,
      endpoints: () => ["/v1/fuel"],
    });
    expect(again.out).toBe("api-statements.json: 1 endpoint(s) from viafrei-api v1.3.0; 1 statement(s) keep an earlier read's figures");
    expect(JSON.parse(written[join(FIXTURES, "read.json")]!).statements).toEqual([{ name: "api_fuel", queryId: "11", calls: 40, execMs: 400, from: "2026-12-17T09:17:51Z" }]);
    expect(JSON.parse(written[BUDGETS_FILE]!)["/v1/fuel"]).toEqual({ statements: { api_fuel: { execMsPerCall: 300 } } });
    expect(JSON.parse(written[BUDGETS_FILE]!).$api).toBe("v1.3.0");

    // a third run at a version whose api_fuel_new replaces api_fuel: mapped by its name, carried from the committed map
    files[join(FIXTURES, "read.json")] = written[join(FIXTURES, "read.json")]!;
    files[BUDGETS_FILE] = written[BUDGETS_FILE]!;
    files[join(FIXTURES, "background.json")] = JSON.stringify({ measured: "m", statements: {} });
    files[join(FIXTURES, "successors.json")] = JSON.stringify({ statements: { api_fuel_new: { replaces: ["api_fuel"], basis: "viafrei-api#1" } } });
    const names: string[][] = [];
    const third = generate(["/api", "/r.json"], {
      read: (p) => files[p.replace(/^\/api\//u, "")] ?? files[p] ?? enoent(p),
      write: (p, text) => { written[p] = text; },
      exec: (cmd, a) => {
        if (cmd !== "go") return "v1.4.0\n";
        names.push(JSON.parse(written[a[3]!]!) as string[]);
        return JSON.stringify({ registerFuel: ["api_fuel_new"], $prepared: ["api_fuel_new"] });
      },
      tempFile: (n) => `/tmp/x/${n}`,
      endpoints: () => ["/v1/fuel"],
    });
    expect(third.code).toBe(0);
    expect(names).toEqual([["api_fuel", "api_fuel_new"]]);
    expect(JSON.parse(written[join(FIXTURES, "successors.json")]!)).toEqual({ statements: { api_fuel_new: { replaces: ["api_fuel"], basis: "viafrei-api#1", budgets: { "/v1/fuel": 300 }, from: "v1.3.0" } } });
    expect(JSON.parse(written[BUDGETS_FILE]!)["/v1/fuel"]).toEqual({ statements: { api_fuel_new: { execMsPerCall: 300 } } });
  });
  it("an API release that changes an accepted statement's text does not stop the run: the scan follows its unchanged plan", () => {
    const plan = [{ type: "Result", relation: null }, { type: "Seq Scan", relation: "public.fuel_stations" }];
    const figures = { calls: 1, plans: 0, planMs: 0, execMs: 5, rows: 1, sharedBlocksRead: 0, tempBlocksRead: 0, tempBlocksWritten: 0 };
    const now = { name: "api_fuel", queryId: "12", since: "2026-12-25T04:19:48Z", held: true, ...figures, plan, seqScans: [], explainError: null };
    const files: Record<string, string> = {
      "/r.json": JSON.stringify({ data: { window: { seconds: 300, from: "2026-12-25T04:19:48Z", to: "2026-12-25T04:24:48Z" }, statements: [now] } }),
      "internal/adapters/httpapi/server.go": serverGo,
      "internal/adapters/httpapi/cards.go": cardsGo,
      "internal/adapters/store/warm_statements.go": warmGo,
      "test/perf/classes.tsv": classesTsv,
      "test/perf/operations.tsv": operationsTsv,
      [join(FIXTURES, "background.json")]: JSON.stringify({ measured: "m", statements: {} }),
      [join(FIXTURES, "accepted-scans.json")]: JSON.stringify({
        measured: "m",
        scans: [{ statement: "api_fuel", relation: "public.fuel_stations", queryId: "11", kind: "never-executed", why: "w", evidence: "e", plan: planPrint(plan), meanMs: 7.2, maxMs: 15 }],
      }),
    };
    const written: Record<string, string> = {};
    const out = generate(["/api", "/r.json"], {
      read: (p) => files[p.replace(/^\/api\//u, "")] ?? files[p] ?? (() => { throw Object.assign(new Error(`no ${p}`), { code: "ENOENT" }); })(),
      write: (p, text) => { written[p] = text; },
      exec: (cmd) => (cmd === "go" ? JSON.stringify({ registerFuel: ["api_fuel"], $prepared: ["api_fuel"] }) : "v1.2.3\n"),
      tempFile: (n) => `/tmp/x/${n}`,
      endpoints: () => ["/v1/fuel"],
    });
    expect(out.code).toBe(0);
    expect(out.out).toContain("\naccepted scan api_fuel public.fuel_stations: the text changed (queryId 11 to 12), the plan is the one measured and the cost within 15 ms: still accepted");
    const map = JSON.parse(written[BUDGETS_FILE]!) as { $acceptedScans: AcceptedScansFixture };
    expect(map.$acceptedScans.scans).toMatchObject([{ queryId: "12", measuredOn: "11" }]);
  });
  it("the run reads PLAN_GATE_MIN_CALLS as the gate does: 20 calls budget a statement at 10, not at the default 30; a bad one stops it", () => {
    const files: Record<string, string> = {
      "/r.json": JSON.stringify({ data: { window: { seconds: 300, from: "2026-12-17T09:17:51Z", to: "2026-12-17T09:22:51Z" }, statements: [{ name: "api_fuel", queryId: "11", calls: 20, execMs: 200, plan: [] }] } }),
      "internal/adapters/httpapi/server.go": serverGo,
      "internal/adapters/httpapi/cards.go": cardsGo,
      "internal/adapters/store/warm_statements.go": warmGo,
      "test/perf/classes.tsv": classesTsv,
      "test/perf/operations.tsv": operationsTsv,
      [join(FIXTURES, "background.json")]: JSON.stringify({ measured: "m", statements: {} }),
      [join(FIXTURES, "accepted-scans.json")]: JSON.stringify({ measured: "m", scans: [] }),
    };
    const budget = (env?: Record<string, string>): unknown => {
      const written: Record<string, string> = {};
      generate(["/api", "/r.json"], {
        read: (p) => files[p.replace(/^\/api\//u, "")] ?? files[p] ?? (() => { throw Object.assign(new Error(`no ${p}`), { code: "ENOENT" }); })(),
        write: (p, text) => { written[p] = text; },
        exec: (cmd) => (cmd === "go" ? JSON.stringify({ registerFuel: ["api_fuel"], $prepared: ["api_fuel"] }) : "v1.2.3\n"),
        tempFile: (n) => `/tmp/x/${n}`,
        endpoints: () => ["/v1/fuel"],
        ...(env === undefined ? {} : { env }),
      });
      return (JSON.parse(written[BUDGETS_FILE]!) as Record<string, { statements: Record<string, { execMsPerCall: number }> }>)["/v1/fuel"]!.statements["api_fuel"]!.execMsPerCall;
    };
    expect([budget(), budget({ PLAN_GATE_MIN_CALLS: "30" }), budget({ PLAN_GATE_MIN_CALLS: "10" })]).toEqual([50, 50, Math.max(FLOOR_MS, Math.ceil(FACTOR * 10))]);
    expect(() => budget({ PLAN_GATE_MIN_CALLS: "x" })).toThrow("PLAN_GATE_MIN_CALLS must be a whole number of calls, at least 1, got x");
  });
  it("the command line passes its environment: the entry under a bad PLAN_GATE_MIN_CALLS stops on it before reading anything", () => {
    // no API checkout and no read are needed: the setting is validated first, so the run touches no file and no network
    const entry = join(import.meta.dirname, "..", "scripts", "api-statements-gen.ts");
    const tsx = join(import.meta.dirname, "..", "..", "..", "node_modules", ".bin", "tsx");
    const run = (): string => {
      try {
        execFileSync(tsx, [entry, "/no/api", "/no/read.json"], { env: { ...process.env, PLAN_GATE_MIN_CALLS: "x" }, encoding: "utf8", stdio: "pipe" });
        return "exit 0";
      } catch (e) {
        return String((e as { stderr?: unknown }).stderr);
      }
    };
    const err = run();
    expect(err).toContain("PLAN_GATE_MIN_CALLS must be a whole number of calls, at least 1, got x");
    expect(err).not.toContain("ENOENT");
  }, 30_000);
  it("a mapper answer without $prepared is an error", () => {
    const io = {
      read: (p: string) => {
        if (p === "/r.json") return JSON.stringify({ data: { window: { seconds: 1, from: "a", to: "b" }, statements: [] } });
        if (p.endsWith("server.go")) return serverGo;
        throw Object.assign(new Error("absent"), { code: "ENOENT" });
      },
      write: () => undefined, exec: () => JSON.stringify({ registerFuel: [] }), tempFile: () => "/tmp/n", endpoints: () => [],
    };
    expect(() => generate(["/api", "/r.json"], io)).toThrow("the mapper gave no $prepared");
  });
  it("a committed read that cannot be read for another reason than its absence is an error, not a fresh start", () => {
    const io = {
      read: (p: string) => {
        if (p.endsWith("read.json")) throw Object.assign(new Error("denied"), { code: "EACCES" });
        return p === "/r.json" ? JSON.stringify({ data: { window: { seconds: 1, from: "a", to: "b" }, statements: [] } }) : "";
      },
      write: () => undefined, exec: () => "", tempFile: () => "", endpoints: () => [],
    };
    expect(() => generate(["/api", "/r.json"], io)).toThrow("denied");
  });
});
