/**
 * The generator of `api-statements.json` (viafrei-web#63): which of the API's named statements each endpoint the
 * site calls runs, and each statement's exec budget in ms per call. Never edit that file by hand: run this.
 *
 * Two steps, so the second can be checked in CI without the API's source:
 *
 * 1. collect (needs a checkout of viafrei-api at the version production runs, and Go): the call-graph mapper in
 *    `api-statements-map/` (go/ssa: from each route's register function, every function it reaches and every
 *    package variable those read, matched against the statement names of the read) gives the statements of each
 *    operation; this script adds each endpoint's latency class p95 (the API's test/perf/classes.tsv and
 *    operations.tsv) and writes `test/fixtures/api-statements/inputs.json`. The read itself is kept as
 *    `test/fixtures/api-statements/read.json`, trimmed to what the budgets use (names and figures, no SQL).
 * 2. derive (pure): budgets from the inputs and the read, written as `api-statements.json`. The test re-derives
 *    them from the two fixtures and expects the committed file byte for byte.
 *
 * Run: `npx tsx packages/web/scripts/api-statements-gen.ts <viafrei-api checkout> <read.json>`, where the read is
 * one production answer of the ops endpoint (viafrei-infra's `scripts/api-ops-probe.sh run 300`), with the checkout
 * at the tag production runs. viafrei-infra's plan-gate step runs it on each deploy whose API version the file does
 * not map (`$api`), so the map follows the deployed version.
 *
 * Budgets carry across versions: a statement whose queryId (PostgreSQL's fingerprint of its text) is the same in the
 * committed read and the new one keeps the committed figures (and their `from`), so a regeneration at an API bump
 * still judges the unchanged statements against an earlier read, and only a new or changed statement is budgeted
 * from the read it is judged against; a changed one the new read holds too few calls of keeps its figures too. A
 * budget held by decision is a cap (`test/fixtures/api-statements/caps.json`, with its `basis`): never more than that. The accepted scans are bound by queryId the same way.
 *
 * A statement that replaces others in a release (`test/fixtures/api-statements/successors.json`: what it `replaces`
 * and why, its `basis`) has no production read until that release runs. Under every endpoint that lists it, it
 * carries the lowest committed budget of the statements it replaces under that endpoint, never more than any of
 * them, written back to the fixture as its `budgets` with the map they came `from`. The first read that measures
 * it replaces the carried budget, and the run drops the entry. The map records every statement the API prepares
 * (`prepared`, the mapper's `$prepared`): a listed, background or successor name the API does not prepare is refused
 * (an accepted scan of one is left out, and said), and so is a successor whose replaced statement the API still prepares.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUDGETS_FILE, DEFAULT_MIN_CALLS, SRC_DIR, calledEndpoints, parseStatements, rulesOf } from "./api-plan-gate.js";

/** A statement with at least this many calls in the read gets a budget from its own mean. */
/**
 * The fewest calls a budget is measured from by default: the plan gate's own floor (DEFAULT_MIN_CALLS). A run reads
 * PLAN_GATE_MIN_CALLS through the gate's own rulesOf, so the generator and the gate share one validated setting.
 */
export const MIN_CALLS = DEFAULT_MIN_CALLS;
/** That budget: this many times its mean exec ms per call, */
export const FACTOR = 3;
/** and at least this many ms. */
export const FLOOR_MS = 5;

/** The endpoints the site calls that run no named statement, and why (the file's `noStatements`). */
export const NO_STATEMENTS: Readonly<Record<string, string>> = {
  "/v1/pressure": "answers from the API's memory (its read slots), no SQL",
  "/v1/refreshes/{id}":
    "runs no named statement: its one read is the access store's unnamed query on live.refresh_requests (internal/adapters/accessstore/refresh.go), which the ops endpoint does not report",
  "/v1/roads/{road}/facts":
    "not mapped yet: the operation is newer than the mapped API version; its statements (api_road_facts_*) are listed and budgeted by the run of this generator at the API release that first has it",
};

/** The composite endpoint: the union of the operations it composes (cards.go) and the API's placePageStatements. */
export const PLACE_CARDS = "/v1/place-cards";

/** One statement of a read: its figures, its queryId (null when the database holds none), and `from`, the start of the earlier read its figures were carried from. */
export type ReadStatement = { readonly name: string; readonly queryId: string | null; readonly calls: number; readonly execMs: number; readonly from?: string };
/** A read: its window, its statements and, when it was not the ops endpoint's answer, how it was taken (`source`). */
export type Read = {
  readonly window: { readonly seconds: number; readonly from: string; readonly to: string };
  readonly source?: string;
  readonly statements: readonly ReadStatement[];
};
export type Inputs = {
  readonly api: string;
  readonly endpoints: Readonly<Record<string, { readonly p95Ms: number; readonly statements: readonly string[] }>>;
  /** Every statement name the API prepares, of those the mapper was given (its `$prepared`); absent in maps made before it. */
  readonly prepared?: readonly string[];
};

/** A statement that replaces others: what it `replaces`, why (`basis`), and, once resolved, its carried budget per endpoint and the map version they came `from`. */
export type Successor = {
  readonly replaces: readonly string[];
  readonly basis: string;
  readonly budgets?: Readonly<Record<string, number>>;
  readonly from?: string;
};
export type Successors = { readonly statements: Readonly<Record<string, Successor>> };
export const NO_SUCCESSORS: Successors = { statements: {} };
type Budgets = Record<string, unknown>;

/** The read as the derivation uses it: the window, its source if it names one and, per statement, its name, queryId, calls and exec ms. */
export function trimRead(answer: unknown): Read {
  const d = (answer as { data?: { window?: Read["window"]; source?: unknown; statements?: ReadStatement[] } }).data;
  if (d?.window === undefined || !Array.isArray(d.statements)) throw new Error("the read is not an ops answer (data.window, data.statements)");
  return {
    window: { seconds: d.window.seconds, from: d.window.from, to: d.window.to },
    ...(typeof d.source === "string" && d.source.trim() !== "" ? { source: d.source } : {}),
    statements: d.statements.map((s) => ({ name: s.name, queryId: typeof s.queryId === "string" ? s.queryId : null, calls: s.calls, execMs: s.execMs })),
  };
}

/**
 * The new read with each statement whose queryId is unchanged since the prior read (the same name and the same
 * queryId, neither null) carrying the prior figures and their `from`. So does a statement whose text changed while the
 * new read holds fewer than `minCalls` calls of it and the prior one enough: a budget is loosened by a measurement,
 * never by the lack of one. Every other statement takes the new read's.
 */
export function carryRead(prior: Read | null, next: Read, minCalls: number = MIN_CALLS): Read {
  if (prior === null) return next;
  const old = new Map(prior.statements.map((s) => [s.name, s]));
  return {
    ...next,
    statements: next.statements.map((s) => {
      const o = old.get(s.name);
      if (o === undefined || o.queryId === null || s.queryId === null) return s;
      if (o.queryId !== s.queryId && !(s.calls < minCalls && o.calls >= minCalls)) return s;
      return { name: s.name, queryId: s.queryId, calls: o.calls, execMs: o.execMs, from: o.from ?? prior.window.from };
    }),
  };
}

/** Code-point order, the order the generated file has always had (not the locale's). */
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : Number(a > b));

const rows = (tsv: string): string[][] =>
  tsv
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.startsWith("#"))
    .map((l) => l.trim().split(/\s+/));

/** The GET routes of the API's server.go: path to operation id and register function. */
export function routesOf(serverGo: string): Map<string, { readonly id: string; readonly register: string }> {
  const out = new Map<string, { id: string; register: string }>();
  for (const m of serverGo.matchAll(/\{id: "(\w+)", method: http\.Method(\w+), path: "([^"]+)"[^}]*register: (\w+)\}/g)) {
    if (m[2] === "Get") out.set(m[3]!, { id: m[1]!, register: m[4]! });
  }
  return out;
}

/** The API's placePageStatements (warm_statements.go). */
export function placePageStatements(warmGo: string): string[] {
  const i = warmGo.indexOf("var placePageStatements");
  if (i < 0) throw new Error("warm_statements.go has no placePageStatements");
  return [...warmGo.slice(i, warmGo.indexOf("}", i)).matchAll(/"(api_[a-z0-9_]+)"/g)].map((m) => m[1]!);
}

/** Step 1 after the mapper: per endpoint the site calls, its class p95 and its statements. */
export function collectInputs(o: {
  readonly api: string;
  readonly serverGo: string;
  readonly cardsGo: string;
  readonly warmGo: string;
  readonly classesTsv: string;
  readonly operationsTsv: string;
  readonly map: Readonly<Record<string, readonly string[]>>;
  readonly readNames: ReadonlySet<string>;
  readonly endpoints: readonly string[];
  /** The mapper's `$prepared`: every given name the API's source states. */
  readonly prepared?: ReadonlySet<string>;
}): Inputs {
  const routes = routesOf(o.serverGo);
  const p95 = new Map(rows(o.classesTsv).map((r) => [r[0]!, Number(r[2])]));
  const cls = new Map(rows(o.operationsTsv).map((r) => [r[0]!, r[1]!]));
  const route = (p: string): { id: string; register: string } => {
    const r = routes.get(p);
    if (r === undefined) throw new Error(`the API has no GET route ${p}`);
    return r;
  };
  const statementsOf = (p: string): string[] => {
    if (p === PLACE_CARDS) {
      const cards = [...new Set([...o.cardsGo.matchAll(/path: "(\/v1\/[^"]*)"/g)].map((m) => m[1]!))];
      const all = new Set([...cards.flatMap(statementsOf), ...placePageStatements(o.warmGo).filter((n) => o.readNames.has(n))]);
      return [...all].sort(byCodePoint);
    }
    const names = o.map[route(p).register];
    if (names === undefined) throw new Error(`the map has no entry for ${route(p).register} (${p})`);
    return [...names];
  };
  const endpoints: Record<string, { p95Ms: number; statements: string[] }> = {};
  for (const p of [...o.endpoints].sort(byCodePoint)) {
    const c = cls.get(route(p).id);
    const ms = c === undefined ? undefined : p95.get(c);
    if (ms === undefined || !Number.isFinite(ms)) throw new Error(`no latency class p95 for ${route(p).id} (${p})`);
    endpoints[p] = { p95Ms: ms, statements: statementsOf(p) };
  }
  return { api: o.api, endpoints, ...(o.prepared === undefined ? {} : { prepared: [...o.prepared].sort(byCodePoint) }) };
}

/** Step 2: the budgets file from the inputs and the read. */
/**
 * The API's background kept-read statements with their own measurement (test/fixtures/api-statements/background.json,
 * sent by the API lane): they run in the keepers' refresh, not on a request, so the request's latency class does not
 * bound them.
 */
export type BackgroundFigures = {
  readonly meanMs: number;
  readonly p95Ms: number | null;
  /** A budget set from the figures by hand, with its derivation in `budgetBasis`, where FACTOR times the mean would also pass the SQL a release replaced. */
  readonly budgetMs?: number;
  readonly budgetBasis?: string;
};
export type Background = {
  readonly measured: string;
  readonly statements: Readonly<Record<string, BackgroundFigures>>;
};
export const NO_BACKGROUND: Background = { measured: "", statements: {} };

/**
 * A background statement's budget: its `budgetMs` when the fixture sets one (at least FLOOR_MS, at most the derived
 * budget, so it can only tighten, with a `budgetBasis`),
 * else FACTOR times its measured mean, at least its measured p95 and FLOOR_MS.
 */
export function backgroundBudget(m: BackgroundFigures): number {
  if (!(Number.isFinite(m.meanMs) && m.meanMs >= 0)) throw new Error(`a background mean must be a number of ms, got ${String(m.meanMs)}`);
  if (m.budgetMs !== undefined) {
    if (!(Number.isInteger(m.budgetMs) && m.budgetMs >= FLOOR_MS)) throw new Error(`a background budget must be a whole number of ms, at least ${String(FLOOR_MS)}, got ${String(m.budgetMs)}`);
    if (m.budgetBasis === undefined || m.budgetBasis.trim() === "") throw new Error(`a background budget of ${String(m.budgetMs)} ms needs its budgetBasis`);
    const derived = derivedBackgroundBudget(m);
    if (m.budgetMs > derived) throw new Error(`a background budget may only tighten: ${String(m.budgetMs)} ms is above the derived ${String(derived)} ms`);
    return m.budgetMs;
  }
  return derivedBackgroundBudget(m);
}

/** FACTOR times the measured mean, at least the measured p95 and FLOOR_MS. */
function derivedBackgroundBudget(m: BackgroundFigures): number {
  return Math.max(FLOOR_MS, Math.ceil(FACTOR * m.meanMs), Math.ceil(m.p95Ms ?? 0));
}

/**
 * The names the map may hold: with `prepared`, every listed name (a background one is listed, or refused before)
 * and every successor is one the API prepares, and no statement a successor replaces is; without it (a map made
 * before it), no successor.
 */
function checkPrepared(inputs: Inputs, listed: ReadonlySet<string>, background: Background, successors: Successors): void {
  const names = Object.keys(successors.statements);
  if (inputs.prepared === undefined) {
    if (names.length > 0) throw new Error(`successor ${names[0]!}: the map does not record the statements the API prepares (prepared): regenerate it`);
    return;
  }
  const prepared = new Set(inputs.prepared);
  for (const n of [...listed].sort(byCodePoint)) if (!prepared.has(n)) throw new Error(`${n}: listed, and the API does not prepare it`);
  for (const [n, x] of Object.entries(successors.statements)) {
    if (!prepared.has(n)) throw new Error(`successor ${n}: the API does not prepare it`);
    for (const r of x.replaces) if (prepared.has(r)) throw new Error(`successor ${n}: the API still prepares ${r}, which it replaces`);
  }
}

/** A successor's own fields: at least one statement it replaces, not itself, and its basis. */
function checkSuccessor(n: string, x: Successor): void {
  if (x.replaces.length === 0 || x.replaces.includes(n)) throw new Error(`successor ${n}: it must replace at least one other statement`);
  if (x.basis.trim() === "") throw new Error(`successor ${n}: no basis`);
}

/**
 * The successors with their carried budgets (the run's step, before the derivation): under each endpoint that lists
 * one, the lowest budget the committed map (`prior`) gives a statement it replaces under that endpoint. A successor
 * the read measures is dropped: the read budgets it. A successor under an endpoint where none of the statements it
 * replaces had a budget, or naming a statement the committed map does not hold, is refused.
 */
export function resolveSuccessors(successors: Successors, prior: Budgets, inputs: Inputs, read: Read): Successors {
  const measured = new Set(read.statements.map((s) => s.name));
  const priorOf = (p: string): Record<string, { execMsPerCall?: unknown }> =>
    (prior[p] as { statements?: Record<string, { execMsPerCall?: unknown }> } | undefined)?.statements ?? {};
  const inPrior = new Set(
    Object.keys(prior)
      .filter((k) => !k.startsWith("$"))
      .flatMap((p) => Object.keys(priorOf(p))),
  );
  const out: Record<string, Successor> = {};
  for (const [n, x] of Object.entries(successors.statements).sort(([a], [b]) => byCodePoint(a, b))) {
    checkSuccessor(n, x);
    if (measured.has(n)) continue;
    for (const r of x.replaces) if (!inPrior.has(r)) throw new Error(`successor ${n}: the committed map holds no ${r}`);
    const budgets: Record<string, number> = {};
    for (const [p, e] of Object.entries(inputs.endpoints)) {
      if (!e.statements.includes(n)) continue;
      const carried = x.replaces.map((r) => priorOf(p)[r]?.execMsPerCall).filter((v): v is number => typeof v === "number");
      if (carried.length === 0) throw new Error(`${p} ${n}: none of ${x.replaces.join(", ")} has a budget under ${p} in the committed map`);
      budgets[p] = Math.min(...carried);
    }
    out[n] = { replaces: [...x.replaces], basis: x.basis, budgets, from: typeof prior["$api"] === "string" ? prior["$api"] : "" };
  }
  return { statements: out };
}

export function deriveBudgets(
  inputs: Inputs,
  read: Read,
  background: Background = NO_BACKGROUND,
  successors: Successors = NO_SUCCESSORS,
  minCalls: number = MIN_CALLS,
): Budgets {
  const listed = new Set(Object.values(inputs.endpoints).flatMap((e) => e.statements));
  for (const n of Object.keys(background.statements)) if (!listed.has(n)) throw new Error(`background statement ${n}: no endpoint lists it`);
  checkPrepared(inputs, listed, background, successors);
  const ops = new Map(read.statements.map((s) => [s.name, s]));
  for (const [n, x] of Object.entries(successors.statements)) {
    checkSuccessor(n, x);
    if (ops.has(n)) throw new Error(`successor ${n}: the read measures it, so its carried budget is gone: run the generator`);
    if (!listed.has(n)) throw new Error(`successor ${n}: no endpoint lists it`);
  }
  const successorCount = Object.keys(successors.statements).length;
  const w = read.window;
  const carried = read.statements.filter((s) => s.from !== undefined).length;
  const out: Budgets = {
    $comment:
      "viafrei-web#63: per endpoint the site calls, the API's named statements behind it and each one's exec budget in ms " +
      `per call (scripts/api-plan-gate.ts). The statements: a call-graph map of viafrei-api ${inputs.api} (the version on ` +
      "production when it was made): from each operation's handler, every function it reaches (static calls; interface " +
      "calls to every implementation; function values as VTA resolves them) and every package variable those read, " +
      "matched against the statement names production reports; /v1/place-cards is the union of the ten operations it " +
      "composes (internal/adapters/httpapi/cards.go) and the API's own placePageStatements. It over-approximates: a " +
      "statement a branch never takes is still listed, and the gate judges it when it runs. The budgets, from one " +
      `production read of ${String(w.seconds)} s (${w.from.slice(0, 19)}Z to ${w.to.slice(0, 19)}Z, ` +
      `${read.source ?? "viafrei-infra's scripts/api-ops-probe.sh"}): ` +
      (carried === 0 ? "" : `${String(carried)} statement(s) whose queryId is unchanged, or whose new text ran too seldom to be measured, keep the figures of an earlier read (their from in read.json); `) +
      `a statement with at least ${String(minCalls)} calls in it gets ${String(FACTOR)} times ` +
      `its mean exec ms per call, at least ${String(FLOOR_MS)} ms; every budget is capped at the p95 of its operation's latency ` +
      "class in the API (test/perf/classes.tsv, operations.tsv: no statement may take longer than its whole answer's " +
      `design target), and a statement with fewer than ${String(minCalls)} calls gets that p95. Judged against that same read, ` +
      `the budgets can flag only design-target breaches (the cap); against a later read, a regression past ${String(FACTOR)} times. ` +
      (Object.keys(background.statements).length === 0
        ? ""
        : `The background class: the API's kept-read statements its keepers refresh off the request path (${String(Object.keys(background.statements).length)} named, ` +
          `measured ${background.measured} as plan + exec ms per call, judged against exec ms per call) get ${String(FACTOR)} times their measured mean, at least their measured p95 ` +
          `and ${String(FLOOR_MS)} ms, under every endpoint that lists them; no request class caps them. `) +
      (successorCount === 0
        ? ""
        : `The successors: ${String(successorCount)} statement(s) that replace others and production has not measured yet carry, under each endpoint, ` +
          "the lowest committed budget of the statements they replace there, never more (successors.json); the first read that measures one replaces it. ") +
      "Generated by scripts/api-statements-gen.ts (inputs, read, background and accepted scans in test/fixtures/api-statements/), never by hand.",
    $api: inputs.api,
  };
  for (const [p, e] of Object.entries(inputs.endpoints)) {
    if (e.statements.length === 0) {
      const why = NO_STATEMENTS[p];
      if (why === undefined) throw new Error(`${p} runs no named statement, and NO_STATEMENTS does not say why`);
      out[p] = { statements: {}, noStatements: why };
      continue;
    }
    const statements: Record<string, { execMsPerCall: number }> = {};
    for (const n of e.statements) {
      const succ = successors.statements[n];
      if (succ !== undefined) {
        const b = succ.budgets?.[p];
        if (b === undefined || !Number.isInteger(b) || b < 1) throw new Error(`${p} ${n}: a successor with no carried budget under ${p}: run the generator`);
        statements[n] = { execMsPerCall: b };
        continue;
      }
      const s = ops.get(n);
      if (s === undefined) throw new Error(`${p} ${n}: not in the read`);
      const bg = background.statements[n];
      if (bg !== undefined) {
        statements[n] = { execMsPerCall: backgroundBudget(bg) };
        continue;
      }
      const measured = s.calls >= minCalls ? Math.max(FLOOR_MS, Math.ceil((FACTOR * s.execMs) / s.calls)) : e.p95Ms;
      statements[n] = { execMsPerCall: Math.min(measured, e.p95Ms) };
    }
    out[p] = { statements };
  }
  return out;
}

/** Budgets held by decision (test/fixtures/api-statements/caps.json): the most ms per call, and why. */
export type Caps = { readonly statements: Readonly<Record<string, { readonly maxMs: number; readonly basis: string }>> };

/** The budgets with every capped statement at its cap at most, under each endpoint. A cap no endpoint lists is refused. */
export function withCaps(budgets: Budgets, caps: Caps | null): Budgets {
  const names = Object.keys(caps?.statements ?? {});
  if (caps === null || names.length === 0) return budgets;
  const out: Budgets = { ...budgets };
  const seen = new Set<string>();
  for (const [p, e] of Object.entries(budgets)) {
    if (typeof e !== "object" || e === null || !("statements" in e)) continue;
    const statements = { ...(e.statements as Readonly<Record<string, { readonly execMsPerCall: number }>>) };
    for (const n of names) {
      const b = statements[n];
      if (b === undefined) continue;
      seen.add(n);
      statements[n] = { ...b, execMsPerCall: Math.min(b.execMsPerCall, caps.statements[n]!.maxMs) };
    }
    out[p] = { ...e, statements };
  }
  for (const n of names) if (!seen.has(n)) throw new Error(`cap ${n}: no endpoint lists it`);
  out["$comment"] = `${typeof budgets["$comment"] === "string" ? budgets["$comment"] : ""} Held by decision at a cap (caps.json): ${names.join(", ")}.`;
  return out;
}

/** One accepted scan as the fixture holds it, with the statement's queryId it was measured on; a `rare` one also carries its counted `basis` and what `removedBy`. */
export type AcceptedScanEntry = {
  readonly statement: string;
  readonly relation: string;
  readonly queryId: string;
  readonly kind: string;
  readonly why: string;
  readonly evidence: string;
  /** The fingerprint (planPrint) of the statement's plan on production when the scan was measured. */
  readonly plan: string;
  /** The statement's mean ms per call on production when the scan was measured. */
  readonly meanMs: number;
  /** The mean ms per call a changed text of the statement may take and keep the scan accepted: twice `meanMs`, at least 1, never above the statement's lowest budget. */
  readonly maxMs: number;
  readonly basis?: string;
  readonly removedBy?: string;
};

/** The API lane's accepted scans (test/fixtures/api-statements/accepted-scans.json): measured with EXPLAIN ANALYZE, each on its statement's queryId. */
export type AcceptedScansFixture = {
  readonly measured: string;
  readonly scans: readonly AcceptedScanEntry[];
};

/** What the read says of a statement the accepted scans name: the fingerprint of its plan (null without one) and its mean ms per call (null when the window holds none). */
export type SeenStatement = { readonly plan: string | null; readonly meanMs: number | null };

/**
 * A plan's fingerprint: its nodes in order, each its type and relation. Neighbouring reads of the same kind of one
 * table's day partitions are one node, as the partitions change every day; every other node counts, a repeated one too.
 *
 * What it cannot see: the ops answer gives a node's type and relation and nothing else. Another index of the same
 * table, another filter or guard, a branch that never ran and now does, or a table that has grown leave it as it was,
 * and show only in the mean ms per call: that is why a changed text also needs a call in the window and a mean within
 * `maxMs`. A change that costs less than that allows is not seen by either.
 */
export function planPrint(plan: readonly { readonly type: string; readonly relation: string | null }[]): string {
  const nodes = plan.map((n) => {
    const relation = n.relation ?? "-";
    const table = relation.replace(/_\d{8}$/u, "");
    // the "*" stands in no table name, so a partition is never taken for a table
    return { day: table !== relation, text: `${n.type} ${table}${table === relation ? "" : "_*"}` };
  });
  const kept = nodes.filter((n, i) => !n.day || n.text !== nodes[i - 1]?.text);
  return createHash("sha256").update(kept.map((n) => n.text).join("\n")).digest("hex").slice(0, 16);
}

/** Each statement of the ops answer as the accepted scans compare it; figures the database does not hold are none, and so is a plan it could not explain. */
export const seenOf = (body: unknown): ReadonlyMap<string, SeenStatement> =>
  new Map(
    [...parseStatements(body).statements.values()].map((s) => [
      s.name,
      {
        plan: s.explainError !== null || s.plan.length === 0 ? null : planPrint(s.plan),
        meanMs: s.calls === 0 || !s.held || s.since === null ? null : s.execMs / s.calls,
      },
    ]),
  );

/** Why a scan measured on another text of its statement does not hold for the text the read reports, or null when it does. */
function changedWhy(x: AcceptedScanEntry, seen: SeenStatement | undefined): string | null {
  if (seen === undefined || seen.plan === null) return "the read gives no plan";
  if (seen.plan !== x.plan) return "its plan is another";
  if (seen.meanMs === null) return "no call in the window, cost unknown";
  return seen.meanMs <= x.maxMs ? null : `${seen.meanMs.toFixed(1)} ms per call is over the ${String(x.maxMs)} ms it may take`;
}

/**
 * The budgets with the accepted scans as `$acceptedScans`, each bound to its statement's queryId. An API release that
 * changes a statement's text changes its queryId: its scan stays accepted, bound to the new queryId and naming the one
 * it was measured on (`measuredOn`), when production's plan of the new text is the plan measured (planPrint, which says
 * what it cannot see) and its mean ms per call in the window is within `maxMs`; without a call its cost is unknown. Otherwise the entry stays on the old queryId, and the gate judges that one scan red
 * ("measure the scan again") and everything else as ever. An entry whose statement the API no longer prepares, lists
 * or reports is left out. `notes` says each of these; none of them stops the run, or the gate would judge nothing.
 */
export function withAcceptedScans(
  budgets: Budgets, inputs: Inputs, a: AcceptedScansFixture, read: Read, seen: ReadonlyMap<string, SeenStatement> = new Map(), notes: string[] = [],
): Budgets {
  const listed = new Set(Object.values(inputs.endpoints).flatMap((e) => e.statements));
  const ids = new Map(read.statements.map((s) => [s.name, s.queryId]));
  const prepared = inputs.prepared === undefined ? null : new Set(inputs.prepared);
  const scans = a.scans.flatMap((x) => {
    const at = `accepted scan ${x.statement} ${x.relation}`;
    const now = ids.get(x.statement) ?? null;
    const gone = goneWhy(x.statement, listed, prepared, now);
    if (gone !== null || now === null) {
      notes.push(`${at}: left out, ${gone ?? "the read reports no queryId"}`);
      return [];
    }
    if (now === x.queryId) return [{ ...x }];
    const why = changedWhy(x, seen.get(x.statement));
    if (why !== null) {
      notes.push(`${at}: measured on queryId ${x.queryId}, the read reports ${now}, and ${why}: measure it again`);
      return [{ ...x }];
    }
    notes.push(`${at}: the text changed (queryId ${x.queryId} to ${now}), the plan is the one measured and the cost within ${String(x.maxMs)} ms: still accepted`);
    return [{ ...x, queryId: now, measuredOn: x.queryId }];
  });
  if (scans.length === 0) return budgets;
  return {
    ...budgets,
    $comment:
      `${typeof budgets["$comment"] === "string" ? budgets["$comment"] : ""} $acceptedScans: the large sequential scans the gate accepts (${String(scans.length)}), each with its kind, ` +
      "why and production's EXPLAIN ANALYZE evidence, each bound to the queryId of the statement it was measured on (accepted-scans.json).",
    $acceptedScans: { measured: a.measured, scans },
  };
}

/** Why an accepted scan's statement is no more, or null when it still is. */
function goneWhy(statement: string, listed: ReadonlySet<string>, prepared: ReadonlySet<string> | null, queryId: string | null): string | null {
  if (prepared !== null && !prepared.has(statement)) return `the API does not prepare ${statement}`;
  if (!listed.has(statement)) return `no endpoint lists ${statement}`;
  return queryId === null ? "the read reports no queryId" : null;
}

export const render = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;

const here = fileURLToPath(new URL(".", import.meta.url));
export const FIXTURES = join(here, "..", "test", "fixtures", "api-statements");
export const MAPPER_DIR = join(here, "api-statements-map");

/** What the generator touches outside itself, injectable for its test. */
export type GenIo = {
  readonly read: (path: string) => string;
  readonly write: (path: string, text: string) => void;
  /** Runs a program in a directory and returns its stdout. */
  readonly exec: (cmd: string, args: readonly string[], cwd: string) => string;
  readonly tempFile: (name: string) => string;
  readonly endpoints: () => string[];
  /** The environment PLAN_GATE_MIN_CALLS is read from (rulesOf, as the gate reads it); none: the defaults. */
  readonly env?: Readonly<Record<string, string | undefined>>;
};

/** The whole run: map the API at `apiDir` against the read in `readFile`, write the fixtures and the budgets file. */
export function generate(args: readonly string[], io: GenIo): { readonly code: number; readonly out: string } {
  const [apiDir, readFile] = args;
  if (apiDir === undefined || readFile === undefined) return { code: 64, out: "usage: api-statements-gen.ts <viafrei-api checkout> <read.json>" };
  const { minCalls } = rulesOf(io.env ?? {});
  const answer = JSON.parse(io.read(readFile)) as unknown;
  const fresh = trimRead(answer);
  const read = carryRead(priorRead(io), fresh, minCalls);
  const successors = optionalFixture<Successors>(io, "successors.json");
  const src = (p: string): string => io.read(join(apiDir, p));
  const serverGo = src("internal/adapters/httpapi/server.go");
  const namesFile = io.tempFile("names.json");
  const readNames = read.statements.map((s) => s.name);
  // a successor production has not measured is mapped by its name as well
  const unmeasured = Object.keys(successors?.statements ?? {}).filter((n) => !readNames.includes(n));
  io.write(namesFile, JSON.stringify([...readNames, ...unmeasured]));
  const roots = [...new Set([...routesOf(serverGo).values()].map((r) => r.register))];
  const mapped = JSON.parse(io.exec("go", ["run", ".", apiDir, namesFile, ...roots], MAPPER_DIR)) as Record<string, unknown>;
  const prepared = mapped["$prepared"];
  if (!Array.isArray(prepared) || !prepared.every((x) => typeof x === "string")) throw new Error("the mapper gave no $prepared (the statement names the API prepares)");
  const map = Object.fromEntries(Object.entries(mapped).filter(([k]) => k !== "$prepared")) as Record<string, string[]>;
  const api = io.exec("git", ["describe", "--tags"], apiDir).trim();
  const inputs = collectInputs({
    api,
    serverGo,
    cardsGo: src("internal/adapters/httpapi/cards.go"),
    warmGo: src("internal/adapters/store/warm_statements.go"),
    classesTsv: src("test/perf/classes.tsv"),
    operationsTsv: src("test/perf/operations.tsv"),
    map,
    readNames: new Set([...readNames, ...unmeasured]),
    endpoints: io.endpoints(),
    prepared: new Set(prepared),
  });
  io.write(join(FIXTURES, "inputs.json"), render(inputs));
  io.write(join(FIXTURES, "read.json"), render(read));
  const background = JSON.parse(io.read(join(FIXTURES, "background.json"))) as Background;
  const accepted = JSON.parse(io.read(join(FIXTURES, "accepted-scans.json"))) as AcceptedScansFixture;
  let resolved = NO_SUCCESSORS;
  if (successors !== null) {
    resolved = Object.keys(successors.statements).length === 0 ? successors : resolveSuccessors(successors, JSON.parse(io.read(BUDGETS_FILE)) as Budgets, inputs, read);
    io.write(join(FIXTURES, "successors.json"), render(resolved));
  }
  const notes: string[] = [];
  const seen = accepted.scans.length === 0 ? new Map<string, SeenStatement>() : seenOf(answer);
  io.write(BUDGETS_FILE, render(withAcceptedScans(withCaps(deriveBudgets(inputs, read, background, resolved, minCalls), optionalFixture<Caps>(io, "caps.json")), inputs, accepted, read, seen, notes)));
  const carried = read.statements.filter((s) => s.from !== undefined).length;
  return { code: 0, out: `api-statements.json: ${String(Object.keys(inputs.endpoints).length)} endpoint(s) from viafrei-api ${api}; ${String(carried)} statement(s) keep an earlier read's figures${notes.map((n) => `\n${n}`).join("")}` };
}

/** A fixture the run may go without: its parsed content, or null when it does not exist. */
function optionalFixture<T>(io: GenIo, name: string): T | null {
  try {
    return JSON.parse(io.read(join(FIXTURES, name))) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/** The committed read (test/fixtures/api-statements/read.json), or null when there is none yet. */
function priorRead(io: GenIo): Read | null {
  let text: string;
  try {
    text = io.read(join(FIXTURES, "read.json"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  const r = JSON.parse(text) as Read;
  return { ...r, statements: r.statements.map((s) => ({ ...s, queryId: typeof s.queryId === "string" ? s.queryId : null })) };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = generate(process.argv.slice(2), {
    read: (p) => readFileSync(p, "utf8"),
    write: (p, t) => writeFileSync(p, t),
    exec: (cmd, a, cwd) => execFileSync(cmd, a, { cwd, encoding: "utf8", maxBuffer: 64 << 20 }),
    tempFile: (n) => join(mkdtempSync(join(tmpdir(), "api-statements-")), n),
    endpoints: () => calledEndpoints(SRC_DIR),
    env: process.env,
  });
  (r.code === 0 ? console.log : console.error)(r.out);
  process.exit(r.code);
}
