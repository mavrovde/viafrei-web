/**
 * The generator of api-statements.json (viafrei-web#63; review of 68f1a77, finding 2): the committed file is
 * re-derived from the two committed fixtures (the mapper's inputs and the production read it was made from), and
 * every rule of the derivation and of the collection is pinned on small planted inputs.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUDGETS_FILE } from "../scripts/api-plan-gate.js";
import {
  FACTOR, FIXTURES, MAPPER_DIR, generate, FLOOR_MS, MIN_CALLS, NO_STATEMENTS, PLACE_CARDS, carryRead, collectInputs, deriveBudgets, placePageStatements, render, routesOf, trimRead,
  backgroundBudget, withAcceptedScans, type AcceptedScansFixture, type Background, type Inputs, type Read,
} from "../scripts/api-statements-gen.js";

const fixture = <T>(f: string): T => JSON.parse(readFileSync(join(FIXTURES, f), "utf8")) as T;

describe("the committed budgets", () => {
  it("are the derivation of the committed inputs and read, byte for byte", () => {
    const inputs = fixture<Inputs>("inputs.json");
    const r = fixture<Read>("read.json");
    expect(render(withAcceptedScans(deriveBudgets(inputs, r, fixture<Background>("background.json")), inputs, fixture<AcceptedScansFixture>("accepted-scans.json"), r))).toBe(
      readFileSync(BUDGETS_FILE, "utf8"),
    );
  });
  it("the read fixture holds names, queryIds and figures only, no SQL", () => {
    const read = fixture<Read>("read.json");
    for (const s of read.statements) {
      expect(Object.keys(s).filter((k) => k !== "from").sort()).toEqual(["calls", "execMs", "name", "queryId"]);
      expect(s.queryId, s.name).toMatch(/^-?\d+$/u);
    }
    expect(Object.keys(read.window).sort()).toEqual(["from", "seconds", "to"]);
  });
  it("the inputs name the API version they were mapped from, and the budgets file carries it as $api", () => {
    const api = fixture<Inputs>("inputs.json").api;
    expect(api).toMatch(/^v\d+\.\d+\.\d+$/u);
    expect((JSON.parse(readFileSync(BUDGETS_FILE, "utf8")) as { $api: unknown }).$api).toBe(api);
  });
});

const read = (rows: [string, number, number][]): Read => ({
  window: { seconds: 300, from: "2026-12-17T09:17:51.046Z", to: "2026-12-17T09:22:51.046Z" },
  statements: rows.map(([name, calls, execMs]) => ({ name, queryId: null, calls, execMs })),
});
const budgetOf = (calls: number, execMs: number, p95Ms = 800): unknown => {
  const out = deriveBudgets({ api: "v0.0.0", endpoints: { "/v1/x": { p95Ms, statements: ["api_x"] } } }, read([["api_x", calls, execMs]]));
  return (out["/v1/x"] as { statements: Record<string, { execMsPerCall: number }> }).statements["api_x"]!.execMsPerCall;
};

describe("the derivation", () => {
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
    expect(c).toContain("(2026-12-17T09:17:51Z to 2026-12-17T09:22:51Z, a psql read): 1 statement(s) whose queryId is unchanged keep the figures of an earlier read (their from in read.json); a statement");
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
  const scan = { statement: "api_x", relation: "public.t", queryId: "-7", kind: "never-executed", why: "never executed", evidence: "never executed, 0.1 ms" };
  const a: AcceptedScansFixture = { measured: "2026-12-17", scans: [scan] };
  const r: Read = { ...read([["api_x", 1, 1]]), statements: [{ name: "api_x", queryId: "-7", calls: 1, execMs: 1 }] };
  it("are written as $acceptedScans with their queryIds, whatever the map's version", () => {
    const w = withAcceptedScans({ $comment: "c" }, inputs, a, r);
    expect(w.$acceptedScans).toEqual({ measured: "2026-12-17", scans: [scan] });
    expect(w.$comment).toMatch(/^c \$acceptedScans: the large sequential scans the gate accepts \(1\)/u);
    expect(withAcceptedScans({ $comment: "c" }, inputs, { ...a, scans: [] }, r)).toEqual({ $comment: "c" });
    expect(withAcceptedScans({}, { ...inputs, api: "v9.0.0" }, a, r).$acceptedScans).toEqual({ measured: "2026-12-17", scans: [scan] });
  });
  it("measured on another queryId than the read reports (the text changed), or on a statement no endpoint lists: refused", () => {
    expect(() => withAcceptedScans({}, inputs, { ...a, scans: [{ ...scan, queryId: "8" }] }, r)).toThrow("accepted scan api_x public.t: measured on queryId 8, the read reports -7: measure it again");
    expect(() => withAcceptedScans({}, inputs, a, read([["api_x", 1, 1]]))).toThrow("accepted scan api_x public.t: measured on queryId -7, the read reports none: measure it again");
    expect(() => withAcceptedScans({}, inputs, { ...a, scans: [{ ...scan, statement: "api_y" }] }, r)).toThrow("accepted scan api_y public.t: no endpoint lists api_y");
  });
  it("the fixture's scans each carry the queryId the committed read reports for their statement", () => {
    const f = fixture<AcceptedScansFixture>("accepted-scans.json");
    const ids = new Map(fixture<Read>("read.json").statements.map((s) => [s.name, s.queryId]));
    expect(f.scans.length).toBeGreaterThan(0);
    for (const x of f.scans) expect(x.queryId, x.statement).toBe(ids.get(x.statement));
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
    { name: "api_changed", queryId: "3", calls: 9, execMs: 900 },
    { name: "api_unknown", queryId: null, calls: 9, execMs: 900 },
    { name: "api_older", queryId: "4", calls: 9, execMs: 900 },
    { name: "api_new", queryId: "5", calls: 9, execMs: 900 },
  ] };
  it("an unchanged queryId keeps the prior figures and their from; a changed, unknown or new one takes the new read's", () => {
    expect(carryRead(prior, next)).toEqual({ ...next, statements: [
      { name: "api_same", queryId: "1", calls: 100, execMs: 50, from: "2026-12-01T00:00:00Z" },
      { name: "api_changed", queryId: "3", calls: 9, execMs: 900 },
      { name: "api_unknown", queryId: null, calls: 9, execMs: 900 },
      { name: "api_older", queryId: "4", calls: 7, execMs: 7, from: "2026-11-01T00:00:00Z" },
      { name: "api_new", queryId: "5", calls: 9, execMs: 900 },
    ] });
  });
  it("no prior read: the new one as it is", () => {
    expect(carryRead(null, next)).toBe(next);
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
      exec: (cmd, a, cwd) => { calls.push([cmd, a, cwd]); return cmd === "go" ? JSON.stringify({ registerFuel: ["api_fuel"] }) : "v1.2.3\n"; },
      tempFile: (n) => `/tmp/x/${n}`,
      endpoints: () => ["/v1/fuel"],
    });
    expect(r).toEqual({ code: 0, out: "api-statements.json: 1 endpoint(s) from viafrei-api v1.2.3; 0 statement(s) keep an earlier read's figures (queryId unchanged)" });
    expect(calls).toEqual([
      ["go", ["run", ".", "/api", "/tmp/x/names.json", "registerFuel", "registerWeather", "registerPlaceCards", "registerPressure"], MAPPER_DIR],
      ["git", ["describe", "--tags"], "/api"],
    ]);
    expect(JSON.parse(written["/tmp/x/names.json"]!)).toEqual(["api_fuel"]);
    expect(JSON.parse(written[join(FIXTURES, "inputs.json")]!)).toEqual({ api: "v1.2.3", endpoints: { "/v1/fuel": { p95Ms: 50, statements: ["api_fuel"] } } });
    expect(JSON.parse(written[join(FIXTURES, "read.json")]!).statements).toEqual([{ name: "api_fuel", queryId: "11", calls: 40, execMs: 400 }]);
    expect(JSON.parse(written[BUDGETS_FILE]!)["/v1/fuel"]).toEqual({ statements: { api_fuel: { execMsPerCall: 300 } } });
    expect(JSON.parse(written[BUDGETS_FILE]!).$api).toBe("v1.2.3");

    // a second run at another API version: the committed read's unchanged statement keeps its figures
    files[join(FIXTURES, "read.json")] = written[join(FIXTURES, "read.json")]!;
    files["/r.json"] = JSON.stringify({ data: { window: { seconds: 300, from: "2026-12-20T09:00:00Z", to: "2026-12-20T09:05:00Z" }, statements: [{ name: "api_fuel", queryId: "11", calls: 90, execMs: 9000 }] } });
    const again = generate(["/api", "/r.json"], {
      read: (p) => files[p.replace(/^\/api\//u, "")] ?? files[p] ?? enoent(p),
      write: (p, text) => { written[p] = text; },
      exec: (cmd) => (cmd === "go" ? JSON.stringify({ registerFuel: ["api_fuel"] }) : "v1.3.0\n"),
      tempFile: (n) => `/tmp/x/${n}`,
      endpoints: () => ["/v1/fuel"],
    });
    expect(again.out).toBe("api-statements.json: 1 endpoint(s) from viafrei-api v1.3.0; 1 statement(s) keep an earlier read's figures (queryId unchanged)");
    expect(JSON.parse(written[join(FIXTURES, "read.json")]!).statements).toEqual([{ name: "api_fuel", queryId: "11", calls: 40, execMs: 400, from: "2026-12-17T09:17:51Z" }]);
    expect(JSON.parse(written[BUDGETS_FILE]!)["/v1/fuel"]).toEqual({ statements: { api_fuel: { execMsPerCall: 300 } } });
    expect(JSON.parse(written[BUDGETS_FILE]!).$api).toBe("v1.3.0");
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
