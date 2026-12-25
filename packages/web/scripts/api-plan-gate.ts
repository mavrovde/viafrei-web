/**
 * The API plan gate (viafrei-web#63). The owner, 2026-12-01: the site checks that the API runs optimised SQL
 * and never re-plans. The site never reads the database, so the gate reads the API's own per-statement
 * statistics: its ops endpoint `GET /v1/ops/statements` (viafrei-api#340, operation `listStatementStats`), with
 * a key of its own that has the ops scope (`VIAFREI_OPS_KEY`, not the site's key). It judges every statement
 * behind every endpoint the site calls.
 *
 * Rules, each over one window of deltas (the API measures them; at most 300 s):
 *  1. no statement re-planned on most of its calls: red when one with at least PLAN_GATE_REPLAN_MIN_CALLS calls
 *     in the window (default `DEFAULT_REPLAN_MIN_CALLS`) re-planned on more than PLAN_GATE_REPLAN_MAX_SHARE of
 *     them (default `DEFAULT_REPLAN_MAX_SHARE`). A plan on every call is the defect (a generic plan never kept);
 *     a live database also re-plans, rightly, in groups: one per pool connection after each autovacuum ANALYZE,
 *     and each connection's first five runs of a prepared statement (PostgreSQL's custom-plan phase). The report
 *     shows every statement's re-planned share; under the minimum calls it is not judged;
 *  2. no sequential scan on a relation over `SEQ_SCAN_MAX_ROWS` rows (the planner's estimate the API reports
 *     as `seqScans[].rows`), and no temp blocks (`tempBlocksRead + tempBlocksWritten`). The planner's plan lists
 *     every scan node, a branch that never runs included. A scan is accepted by name in the budgets file's
 *     `$acceptedScans` (statement, relation, kind, why and production's EXPLAIN (ANALYZE, BUFFERS) evidence) when
 *     it is one of `ACCEPTED_KINDS`: `never-executed` (a branch that does not run in steady state), `one-row` (an
 *     existence probe), `whole-table` (the filter removes little: the answer needs every row), or `rare` (a real
 *     full scan an index could avoid, accepted for its counted rarity: the entry carries `basis`, the calls counted,
 *     and `removedBy`, the change that ends it). Each entry is bound to the statement's `queryId` it was measured
 *     on (PostgreSQL's fingerprint of the statement's parsed text, which the ops endpoint reports): an API release
 *     that leaves the statement's text alone keeps the acceptance. One that changes it changes the queryId: the
 *     generator binds the scan to the new one when production's plan is still the plan measured and its cost in the
 *     window is within what was measured (`measuredOn` names the queryId it was measured on, and the report says so); otherwise the scan is red until it is measured again;
 *  3. exec ms per call at or below the statement's budget in `api-statements.json`, judged only on a statement with
 *     at least PLAN_GATE_MIN_CALLS calls in the window (default `DEFAULT_MIN_CALLS`, the same floor the generator
 *     budgets from: a mean of fewer calls is noise, not a measure; owner 2026-12-21). A statement under it is
 *     reported as "not judged (n calls)" in its line and counted in the verdict, never passed silently; and it is
 *     red when its exec total alone is over budget x PLAN_GATE_MIN_CALLS (over budget at the floor even if every
 *     missing call cost nothing);
 *  4. every endpoint the site calls is listed there with its statements. A contract path named in the site's
 *     code but missing from that file fails, and so does a listed statement the API does not report. An endpoint
 *     that reaches no statement (an answer from the API's memory) says so with a reason, `noStatements`.
 *
 * The map is of one API version, the file's `$api`: when the API runs another (`/v1/meta`'s apiVersion, or
 * PLAN_GATE_API_VERSION with a read), the gate cannot check (exit 2) until the file is regenerated for it
 * (`api-statements-gen.ts`; viafrei-infra's plan-gate step regenerates it for the version it deploys, so a bump
 * never meets a stale map).
 *
 * A statement with no calls in the window was not exercised: the report names it, and rules 1 and 3 have nothing
 * to judge; its plan is still judged (rule 2). A window holds the statements its traffic ran, so a site endpoint
 * whose branch nobody asked for in the window is normal, not a failure to check.
 *
 * The report lists each statement's calls, plans, re-planned %, plan ms/s and exec ms/s, the rates over the
 * statement's own span (from its `since` to the window's end).
 *
 * Exits: 0 green; 1 red (a release and a page group's cutover stop); 2 could not check. A 2 blocks as a 1
 * does. Could not check: no URL or key; the API did not answer, refused the key or answered another shape; the
 * window it holds is shorter than the one asked; or a listed statement cannot be judged: calls in the window
 * with `held: false` (the database holds no statistics for it) or `since: null` (only the newest sample asked
 * for it), `explainError` set, an empty plan, or a sequential scan whose size is unknown (`bytes` null, or
 * `rows` null on a relation of `bytes` large enough to hold over `SEQ_SCAN_MAX_ROWS` rows); or fewer than
 * PLAN_GATE_MIN_EXERCISED (a share of the distinct listed statements, default `DEFAULT_MIN_EXERCISED`) had calls
 * in the window: an idle instance, or the wrong one, judges nothing (a statement with no calls has its plan judged,
 * not its figures).
 *
 * The answer is read as the API's published schema (`StatementStatsEnvelope` in its OpenAPI document);
 * `test/fixtures/api-ops/listStatementStats.json` is a byte copy of the API's own example of it, and the tests
 * are built from that copy. `parseStatements` is the one place to change when the schema moves.
 *
 * The run: VIAFREI_API_URL, VIAFREI_OPS_KEY, optional PLAN_GATE_WINDOW_S (default 300, the window the map is made
 * from), PLAN_GATE_MIN_EXERCISED (default 0.25), PLAN_GATE_MIN_CALLS (default 30), PLAN_GATE_REPLAN_MIN_CALLS
 * (default 200) and PLAN_GATE_REPLAN_MAX_SHARE (default 0.5); or PLAN_GATE_READ (with
 * PLAN_GATE_API_VERSION, the version of the API it was read from, when the file names its `$api`), a file
 * holding a read taken on production by the operators (viafrei-infra's `scripts/api-ops-probe.sh run [windowS]`,
 * which prints the same answer: the ops key never leaves the cluster), judged under the same rules. The API answers from
 * the samples it keeps in memory and holds no request open, so the read is one quick call. The caller warms
 * the API for at least the window first (a prepared statement's first runs on a connection are planned with
 * their values); this gate only reads.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { API_GET_OPERATIONS } from "../src/generated/api-operations.js";

export const OPS_PATH = "/v1/ops/statements";
export const META_PATH = "/v1/meta";
export const SEQ_SCAN_MAX_ROWS = 10_000;
export const WINDOW_MAX_S = 300;
/** The window asked for by default: the API's longest, the window the map's budgets are made from (owner 2026-12-21). */
export const DEFAULT_WINDOW_S = WINDOW_MAX_S;
export const READ_TIMEOUT_MS = 30_000;
/**
 * The least share of the distinct listed statements that must have calls in the window (PLAN_GATE_MIN_EXERCISED).
 * The 300 s production read of 2026-12-17 exercised 201 of 309 (65 %); a quarter leaves room for a shorter window
 * and a quiet hour, and an idle read (0) never passes.
 */
export const DEFAULT_MIN_EXERCISED = 0.25;
/**
 * The re-plan rule's floor and share (rule 1). The legitimate plans in one window are at most one group after an
 * ANALYZE plus the custom-plan phase of every pool connection: 16 + 16 x 5 = 96 for the API's 16 connections
 * (the API lane's production measure, 2026-12-17). At 200 calls that is 48 %, under the half; a statement
 * re-planned on every call is at 100 %.
 */
export const DEFAULT_REPLAN_MIN_CALLS = 200;
/**
 * The fewest calls in the window for a statement's exec ms per call to be judged against its budget (rule 3,
 * PLAN_GATE_MIN_CALLS), and the fewest the generator budgets a statement from (`api-statements-gen.ts`'s
 * MIN_CALLS is this value): one floor for both sides, so a budget and its judgement rest on the same evidence.
 */
export const DEFAULT_MIN_CALLS = 30;
export const DEFAULT_REPLAN_MAX_SHARE = 0.5;

/** The gate's validated settings. */
export type GateRules = { readonly minExercised: number; readonly minCalls: number; readonly replanMinCalls: number; readonly replanMaxShare: number };
export const DEFAULT_RULES: GateRules = {
  minExercised: DEFAULT_MIN_EXERCISED,
  minCalls: DEFAULT_MIN_CALLS,
  replanMinCalls: DEFAULT_REPLAN_MIN_CALLS,
  replanMaxShare: DEFAULT_REPLAN_MAX_SHARE,
};

/** The settings from the environment, each checked: a share in (0, 1] or [0, 1), a whole number of calls >= 1. */
export function rulesOf(env: Readonly<Record<string, string | undefined>>): GateRules {
  const num = (k: string, d: number): number => {
    const v = env[k];
    if (v === undefined) return d;
    return v.trim() === "" ? Number.NaN : Number(v);
  };
  const minExercised = num("PLAN_GATE_MIN_EXERCISED", DEFAULT_MIN_EXERCISED);
  if (!(Number.isFinite(minExercised) && minExercised > 0 && minExercised <= 1)) {
    throw new Unjudgeable(`PLAN_GATE_MIN_EXERCISED must be a share above 0 and at most 1, got ${String(env["PLAN_GATE_MIN_EXERCISED"])}`);
  }
  const minCalls = num("PLAN_GATE_MIN_CALLS", DEFAULT_MIN_CALLS);
  if (!(Number.isInteger(minCalls) && minCalls >= 1)) {
    throw new Unjudgeable(`PLAN_GATE_MIN_CALLS must be a whole number of calls, at least 1, got ${String(env["PLAN_GATE_MIN_CALLS"])}`);
  }
  const replanMinCalls = num("PLAN_GATE_REPLAN_MIN_CALLS", DEFAULT_REPLAN_MIN_CALLS);
  if (!(Number.isInteger(replanMinCalls) && replanMinCalls >= 1)) {
    throw new Unjudgeable(`PLAN_GATE_REPLAN_MIN_CALLS must be a whole number of calls, at least 1, got ${String(env["PLAN_GATE_REPLAN_MIN_CALLS"])}`);
  }
  const replanMaxShare = num("PLAN_GATE_REPLAN_MAX_SHARE", DEFAULT_REPLAN_MAX_SHARE);
  if (!(Number.isFinite(replanMaxShare) && replanMaxShare >= 0 && replanMaxShare < 1)) {
    throw new Unjudgeable(`PLAN_GATE_REPLAN_MAX_SHARE must be a share of at least 0 and under 1, got ${String(env["PLAN_GATE_REPLAN_MAX_SHARE"])}`);
  }
  return { minExercised, minCalls, replanMinCalls, replanMaxShare };
}
/**
 * The fewest bytes a heap row takes in PostgreSQL: its 23-byte header aligned to 24, and its 4-byte line pointer.
 * A relation of `bytes` under `SEQ_SCAN_MAX_ROWS` times this cannot hold more rows than the limit, whatever the
 * planner's estimate (`rows: null` when the planner has none, e.g. a table never analysed).
 */
export const MIN_ROW_BYTES = 28;

export type PlanNode = { readonly type: string; readonly relation: string | null };
export type SeqScan = { readonly relation: string; readonly bytes: number | null; readonly rows: number | null };
export type StatementStats = {
  readonly name: string;
  readonly queryId: string | null;
  readonly since: string | null;
  readonly held: boolean;
  readonly calls: number;
  readonly plans: number;
  readonly planMs: number;
  readonly execMs: number;
  readonly rows: number;
  readonly sharedBlocksRead: number;
  readonly tempBlocksRead: number;
  readonly tempBlocksWritten: number;
  readonly plan: readonly PlanNode[];
  readonly seqScans: readonly SeqScan[];
  readonly explainError: string | null;
};
export type OpsWindow = { readonly seconds: number; readonly from: string; readonly to: string };
export type OpsAnswer = { readonly window: OpsWindow; readonly statements: ReadonlyMap<string, StatementStats> };
/**
 * `api-statements.json`: per endpoint the site calls, its statements and each one's exec budget. A budget of `null`
 * is a statement named and not yet measured: rules 1, 2 and 4 judge it, rule 3 cannot (the gate could not check).
 */
export type StatementBudgets = Readonly<Record<string, { readonly statements: Readonly<Record<string, { readonly execMsPerCall: number | null }>>; readonly noStatements?: string }>>;
export type Verdict = { readonly code: 0 | 1 | 2; readonly lines: readonly string[] };
/** One accepted scan: why (its kind and reason) and the statement's queryId it was measured on. */
export type AcceptedScan = { readonly why: string; readonly queryId: string };
/** The budgets file's `$acceptedScans`: when they were measured and each (statement relation) accepted, by queryId. */
export type AcceptedScans = { readonly measured: string; readonly scans: ReadonlyMap<string, AcceptedScan> };
/** The kinds of scan the gate accepts (rule 2). */
export const ACCEPTED_KINDS = ["never-executed", "one-row", "whole-table", "rare"] as const;
export const NO_ACCEPTED_SCANS: AcceptedScans = { measured: "", scans: new Map() };
const scanKey = (statement: string, relation: string): string => `${statement} ${relation}`;
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : Number(a > b));

export class Unjudgeable extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

const num = (o: Obj, k: string, where: string): number => {
  const v = o[k];
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Unjudgeable(`${where}: ${k} is not a non-negative number`);
  return v;
};
const numOrNull = (o: Obj, k: string, where: string): number | null => (o[k] === null ? null : num(o, k, where));
const str = (o: Obj, k: string, where: string): string => {
  const v = o[k];
  if (typeof v !== "string" || v === "") throw new Unjudgeable(`${where}: ${k} is not a non-empty string`);
  return v;
};
const strOrNull = (o: Obj, k: string, where: string): string | null => (o[k] === null ? null : str(o, k, where));
const instant = (o: Obj, k: string, where: string): string => {
  const v = str(o, k, where);
  if (!Number.isFinite(Date.parse(v))) throw new Unjudgeable(`${where}: ${k} is not a time`);
  return v;
};
const instantOrNull = (o: Obj, k: string, where: string): string | null => (o[k] === null ? null : instant(o, k, where));
const list = (o: Obj, k: string, where: string): unknown[] => {
  const v = o[k];
  if (!Array.isArray(v)) throw new Unjudgeable(`${where}: ${k} is not a list`);
  return v as unknown[];
};

/** The ops answer, read strictly as `StatementStatsEnvelope`: any field missing or of another type is `Unjudgeable`, never a pass. */
export function parseStatements(body: unknown): OpsAnswer {
  const data = isObj(body) ? body["data"] : undefined;
  if (!isObj(data)) throw new Unjudgeable("the ops answer has no data object");
  const w = data["window"];
  if (!isObj(w)) throw new Unjudgeable("the ops answer has no window object");
  const window: OpsWindow = { seconds: num(w, "seconds", "the window"), from: instant(w, "from", "the window"), to: instant(w, "to", "the window") };
  if (window.seconds === 0) throw new Unjudgeable("the ops answer's window is 0 s");
  const statements = new Map<string, StatementStats>();
  for (const [i, raw] of list(data, "statements", "the ops answer").entries()) {
    if (!isObj(raw)) throw new Unjudgeable(`statement ${String(i)} is not an object`);
    const name = str(raw, "name", `statement ${String(i)}`);
    if (statements.has(name)) throw new Unjudgeable(`statement ${name} is reported twice`);
    const held = raw["held"];
    if (typeof held !== "boolean") throw new Unjudgeable(`${name}: held is not a boolean`);
    const plan = list(raw, "plan", name).map((x, j): PlanNode => {
      const where = `${name}: plan[${String(j)}]`;
      if (!isObj(x)) throw new Unjudgeable(`${where} is not an object`);
      return { type: str(x, "type", where), relation: strOrNull(x, "relation", where) };
    });
    const seqScans = list(raw, "seqScans", name).map((x, j): SeqScan => {
      const where = `${name}: seqScans[${String(j)}]`;
      if (!isObj(x)) throw new Unjudgeable(`${where} is not an object`);
      return { relation: str(x, "relation", where), bytes: numOrNull(x, "bytes", where), rows: numOrNull(x, "rows", where) };
    });
    statements.set(name, {
      name,
      queryId: strOrNull(raw, "queryId", name),
      since: instantOrNull(raw, "since", name),
      held,
      calls: num(raw, "calls", name),
      plans: num(raw, "plans", name),
      planMs: num(raw, "planMs", name),
      execMs: num(raw, "execMs", name),
      rows: num(raw, "rows", name),
      sharedBlocksRead: num(raw, "sharedBlocksRead", name),
      tempBlocksRead: num(raw, "tempBlocksRead", name),
      tempBlocksWritten: num(raw, "tempBlocksWritten", name),
      plan,
      seqScans,
      explainError: strOrNull(raw, "explainError", name),
    });
  }
  return { window, statements };
}

/** The budgets file, read strictly: every endpoint a contract path, every budget a positive number or `null` (not set yet). */
export function parseBudgets(raw: unknown): StatementBudgets {
  if (!isObj(raw)) throw new Unjudgeable("api-statements.json is not an object");
  for (const [path, e] of Object.entries(raw)) if (!path.startsWith("$")) checkBudgetEntry(path, e);
  return Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith("$"))) as StatementBudgets;
}

/** The budgets file's `$acceptedScans`, read strictly; absent is none. */
export function parseAcceptedScans(raw: unknown): AcceptedScans {
  const a = isObj(raw) ? raw["$acceptedScans"] : undefined;
  if (a === undefined) return NO_ACCEPTED_SCANS;
  const where = "api-statements.json: $acceptedScans";
  if (!isObj(a)) throw new Unjudgeable(`${where} is not an object`);
  const measured = a["measured"];
  if (typeof measured !== "string" || measured.trim() === "") throw new Unjudgeable(`${where} does not say when it was measured`);
  const scans = new Map<string, AcceptedScan>();
  for (const [i, e] of list(a, "scans", where).entries()) {
    const at = `${where}.scans[${String(i)}]`;
    if (!isObj(e)) throw new Unjudgeable(`${at} is not an object`);
    const [statement, relation, queryId, kind, why, evidence] = (["statement", "relation", "queryId", "kind", "why", "evidence"] as const).map((k) => e[k]);
    for (const [k, v] of [["statement", statement], ["relation", relation], ["queryId", queryId], ["kind", kind], ["why", why], ["evidence", evidence]] as const) {
      if (typeof v !== "string" || v.trim() === "") throw new Unjudgeable(`${at} has no ${k}`);
    }
    if (!QUERY_ID_RE.test(queryId as string)) throw new Unjudgeable(`${at}: queryId ${String(queryId)} is not a queryId (a signed 64-bit integer)`);
    if (!(ACCEPTED_KINDS as readonly unknown[]).includes(kind)) throw new Unjudgeable(`${at}: kind ${String(kind)} is not one of ${ACCEPTED_KINDS.join(", ")}`);
    if (kind === "rare") {
      for (const k of ["basis", "removedBy"] as const) {
        const v = e[k];
        if (typeof v !== "string" || v.trim() === "") throw new Unjudgeable(`${at}: a rare scan has no ${k}`);
      }
    }
    const key = scanKey(statement as string, relation as string);
    if (scans.has(key)) throw new Unjudgeable(`${at}: ${key} is accepted twice`);
    const on = e["measuredOn"];
    if (on !== undefined && (typeof on !== "string" || !QUERY_ID_RE.test(on))) throw new Unjudgeable(`${at}: measuredOn is not a queryId (a signed 64-bit integer)`);
    const carried = on === undefined ? "" : `, measured on queryId ${on}, the text changed and the plan did not`;
    scans.set(key, { why: `${kind as string}: ${why as string}${carried}`, queryId: queryId as string });
  }
  return { measured, scans };
}

/** The API version the file maps (`$api`), or null for a file that names none (no version to check). */
export function parseMapVersion(raw: unknown): string | null {
  const v = isObj(raw) ? raw["$api"] : undefined;
  if (v === undefined) return null;
  if (typeof v !== "string" || !VERSION_RE.test(v)) throw new Unjudgeable("api-statements.json: $api is not the API version it maps");
  return bare(v);
}

const VERSION_RE = /^v?\d+\.\d+\.\d+$/u;
const QUERY_ID_RE = /^-?\d{1,20}$/u;
const bare = (v: string): string => v.replace(/^v/u, "");

/**
 * The map holds only for the API version it was made from (`$api`): a file naming none needs no version; a
 * version unknown or another one cannot be judged.
 */
export function checkMapVersion(mapApi: string | null, apiVersion: string | undefined): void {
  if (mapApi === null) return;
  const v = (apiVersion ?? "").trim();
  if (v === "") throw new Unjudgeable(`the API's version is unknown, and api-statements.json maps viafrei-api ${mapApi} (with PLAN_GATE_READ, set PLAN_GATE_API_VERSION to the version the read came from)`);
  if (!VERSION_RE.test(v)) throw new Unjudgeable(`the API's version is not a version: ${v}`);
  if (bare(v) !== mapApi) throw new Unjudgeable(`api-statements.json maps viafrei-api ${mapApi}, the API runs ${bare(v)}: regenerate it for ${bare(v)} (scripts/api-statements-gen.ts)`);
}

/** One endpoint of the budgets file: a GET operation of the contract with a positive budget per statement. */
function checkBudgetEntry(path: string, e: unknown): void {
  if (!(path in API_GET_OPERATIONS)) throw new Unjudgeable(`api-statements.json: ${path} is not a GET operation of the contract`);
  const st = isObj(e) ? e["statements"] : undefined;
  if (!isObj(st)) throw new Unjudgeable(`api-statements.json: ${path} has no statements object`);
  const why = isObj(e) ? e["noStatements"] : undefined;
  if (why !== undefined && (typeof why !== "string" || why.trim() === "")) throw new Unjudgeable(`api-statements.json: ${path} has a noStatements that is not a reason`);
  if (why !== undefined && Object.keys(st).length > 0) throw new Unjudgeable(`api-statements.json: ${path} lists statements and says it has none`);
  for (const [n, b] of Object.entries(st)) {
    const ms = isObj(b) ? b["execMsPerCall"] : undefined;
    // NaN is refused too, as the old `!(ms > 0)` did; `null` is a budget not set yet, a missing key is refused
    if (ms === null) continue;
    if (typeof ms !== "number" || Number.isNaN(ms) || ms <= 0) throw new Unjudgeable(`api-statements.json: ${path} ${n} has no positive execMsPerCall`);
  }
}

const CONTRACT_PATH_RE = /["'`](\/v1\/[A-Za-z0-9_{}/-]+)["'`]/gu;

/**
 * The endpoints the site calls: every contract path named in the site's runtime code (`packages/web/src`,
 * not its generated contract and not its tests). A path named only to be refused is still named, and so it
 * is listed: the gate errs towards judging more.
 */
export function calledEndpoints(srcDir: string): string[] {
  const out = new Set<string>();
  const walk = (dir: string): void => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const n = d.name;
      const p = join(dir, n);
      if (d.isDirectory()) {
        if (n !== "generated") walk(p);
        continue;
      }
      if (!/\.(?:ts|astro|mjs|js)$/u.test(n) || n.endsWith(".test.ts")) continue;
      for (const m of readFileSync(p, "utf8").matchAll(CONTRACT_PATH_RE)) if (m[1] !== undefined && m[1] in API_GET_OPERATIONS) out.add(m[1]);
    }
  };
  walk(srcDir);
  return [...out].sort((a, b) => a.localeCompare(b, "en"));
}

/** Why a called statement's figures cannot be judged, or null when they can. */
function unjudgedFigures(s: StatementStats): string | null {
  if (!s.held) return "the database holds no statistics for it at the window's end (held: false)";
  if (s.since === null) return "only the newest sample asked for it, so its figures are zero (since: null)";
  return null;
}

/** Why a statement's plan cannot be judged; empty when it can. */
function unjudgedPlan(s: StatementStats): string[] {
  if (s.explainError !== null) return [`its last explain failed (${s.explainError})`];
  if (s.plan.length === 0) return ["no plan explained yet (an empty plan)"];
  return s.seqScans.filter((t) => scanRows(t) === null).map((t) => `sequential scan on ${t.relation} of unknown size (${t.bytes === null ? "bytes" : "rows"}: null)`);
}

/**
 * The rows a sequential scan reads, as far as the gate can tell: the planner's estimate; else, on a relation too
 * small to hold over `SEQ_SCAN_MAX_ROWS` rows (`MIN_ROW_BYTES`), the most it can hold; else null (unknown).
 */
function scanRows(t: SeqScan): number | null {
  if (t.bytes === null) return null;
  if (t.rows !== null) return t.rows;
  return t.bytes < SEQ_SCAN_MAX_ROWS * MIN_ROW_BYTES ? Math.floor(t.bytes / MIN_ROW_BYTES) : null;
}

const pct = (n: number): string => `${n.toFixed(1)} %`;
const f1 = (n: number): string => n.toFixed(1);

/** Rule 4 for one listed endpoint: the site calls it, and it lists statements, or says why it has none. */
function judgeListed(path: string, names: readonly string[], none: string | undefined, called: readonly string[], red: string[]): void {
  if (!called.includes(path)) red.push(`✗ ${path}: listed in api-statements.json, and the site does not call it (stale)`);
  if (names.length === 0 && none === undefined) red.push(`✗ ${path}: no statements listed`);
}

interface Findings {
  readonly red: string[];
  readonly unjudged: string[];
  readonly lines: string[];
  readonly idle: Set<string>;
  readonly exercised: Set<string>;
  readonly few: Set<string>;
  readonly accepted: Set<string>;
}

/** Rules 1-3 for one listed statement of one endpoint. */
function judgeStatement(path: string, name: string, budget: number | null, s: StatementStats | undefined, to: number, f: Findings, rules: GateRules, accepted: AcceptedScans): void {
  if (s === undefined) {
    f.red.push(`✗ ${path} ${name}: the API reports no such statement`);
    return;
  }
  const planWhy = unjudgedPlan(s);
  for (const why of planWhy) f.unjudged.push(`? ${path} ${name}: ${why}, not judged`);
  if (planWhy.length === 0) {
    for (const t of s.seqScans) {
      const n = scanRows(t)!;
      if (n <= SEQ_SCAN_MAX_ROWS) continue;
      const a = accepted.scans.get(scanKey(name, t.relation));
      if (a !== undefined && a.queryId === s.queryId) f.accepted.add(scanKey(name, t.relation));
      else if (a !== undefined) {
        f.red.push(`✗ ${path} ${name}: sequential scan on ${t.relation} (${String(n)} rows), accepted for queryId ${a.queryId} and the API runs ${s.queryId ?? "no queryId"}: the statement changed, measure the scan again`);
      } else f.red.push(`✗ ${path} ${name}: sequential scan on ${t.relation} (${String(n)} rows)`);
    }
  }
  if (s.calls === 0) {
    f.idle.add(name);
    f.lines.push(`  ${name.padEnd(40)} ${String(s.calls).padStart(7)}  not exercised in the window`);
    return;
  }
  f.exercised.add(name);
  const figuresWhy = unjudgedFigures(s);
  if (figuresWhy !== null) {
    f.unjudged.push(`? ${path} ${name}: ${figuresWhy}, not judged`);
    f.lines.push(`  ${name.padEnd(40)} ${String(s.calls).padStart(7)}`);
    return;
  }
  // `since` is window.from, or later when the statement was explained anew inside the window: its own span.
  const spanS = Math.max(1, Math.round((to - Date.parse(s.since!)) / 1000));
  const replanned = (s.plans / s.calls) * 100;
  const perCall = s.execMs / s.calls;
  const temp = s.tempBlocksRead + s.tempBlocksWritten;
  const few = s.calls < rules.minCalls;
  f.lines.push(
    `  ${name.padEnd(40)} ${String(s.calls).padStart(7)} ${String(s.plans).padStart(8)} ${pct(replanned).padStart(11)} ${f1(s.planMs / spanS).padStart(10)} ${f1(s.execMs / spanS).padStart(10)} ${f1(perCall).padStart(13)}` +
      (few ? `  not judged (${String(s.calls)} calls)` : ""),
  );
  if (s.calls >= rules.replanMinCalls && s.plans / s.calls > rules.replanMaxShare) {
    f.red.push(`✗ ${path} ${name}: re-planned ${pct(replanned)} (${String(s.plans)} plans in ${String(s.calls)} calls), over the ${pct(rules.replanMaxShare * 100)} allowed`);
  }
  if (temp > 0) f.red.push(`✗ ${path} ${name}: ${String(temp)} temp blocks (${String(s.tempBlocksRead)} read, ${String(s.tempBlocksWritten)} written)`);
  if (few) {
    // Under the floor the mean is not judged, but a total over budget x floor is over budget whatever the
    // missing calls cost (even 0 ms each): that is a proven red, never hidden as "not judged".
    if (budget !== null && s.execMs > budget * rules.minCalls) {
      f.red.push(`✗ ${path} ${name}: exec ${f1(s.execMs)} ms in ${String(s.calls)} calls, over its budget ${String(budget)} ms × ${String(rules.minCalls)} calls`);
    } else f.few.add(name);
    return;
  }
  if (budget === null) f.unjudged.push(`? ${path} ${name}: no exec budget set in api-statements.json yet, exec ms per call not judged`);
  else if (perCall > budget) f.red.push(`✗ ${path} ${name}: exec ${f1(perCall)} ms per call, over its budget of ${String(budget)} ms`);
}

/** The verdict: rules 1-4 over one ops answer, the budgets and the endpoints the site calls. */
export function judge(ops: OpsAnswer, budgets: StatementBudgets, called: readonly string[], rules: GateRules = DEFAULT_RULES, accepted: AcceptedScans = NO_ACCEPTED_SCANS): Verdict {
  const { minExercised } = rules;
  const to = Date.parse(ops.window.to);
  const f: Findings = {
    red: [],
    unjudged: [],
    lines: [
      `  window ${String(ops.window.seconds)} s, ${ops.window.from} to ${ops.window.to}`,
      "  statement                                  calls    plans  re-planned  plan ms/s  exec ms/s  exec ms/call",
    ],
    idle: new Set(),
    exercised: new Set(),
    few: new Set(),
    accepted: new Set(),
  };
  for (const path of called) if (budgets[path] === undefined) f.red.push(`✗ ${path}: the site calls it, and api-statements.json lists no statements for it`);
  for (const [path, entry] of Object.entries(budgets)) {
    judgeListed(path, Object.keys(entry.statements), entry.noStatements, called, f.red);
    for (const [name, b] of Object.entries(entry.statements)) judgeStatement(path, name, b.execMsPerCall, ops.statements.get(name), to, f, rules, accepted);
  }
  const { red, unjudged, idle, exercised } = f;
  const listed = new Set(Object.values(budgets).flatMap((e) => Object.keys(e.statements)));
  const notExercised = idle.size;
  const share = listed.size === 0 ? 1 : exercised.size / listed.size;
  if (share < minExercised) {
    unjudged.push(`? ${String(exercised.size)} of ${String(listed.size)} listed statement(s) had calls in the window (${pct(share * 100)}), under the ${pct(minExercised * 100)} PLAN_GATE_MIN_EXERCISED asks: an idle or wrong instance, not judged`);
  }
  const quiet = notExercised === 0 ? f.lines : [...f.lines, `  ${String(notExercised)} statement(s) not exercised in the window: plans judged, figures not`];
  const idleLines =
    f.few.size === 0
      ? quiet
      : [...quiet, `  ${String(f.few.size)} statement(s) not judged on their exec ms per call, under the ${String(rules.minCalls)} calls PLAN_GATE_MIN_CALLS asks: ${[...f.few].sort(byCodePoint).join(", ")}`];
  const lines =
    f.accepted.size === 0
      ? idleLines
      : [...idleLines, `  ${String(f.accepted.size)} large scan(s) accepted (measured ${accepted.measured}, each on its queryId): ${[...f.accepted].sort(byCodePoint).map((k) => `${k} (${accepted.scans.get(k)!.why})`).join("; ")}`];
  if (red.length > 0) return { code: 1, lines: [...lines, ...red, ...unjudged, `✗ api plan gate: ${String(red.length)} problem(s)`] };
  if (unjudged.length > 0) return { code: 2, lines: [...lines, ...unjudged, `✗ api plan gate: could not check — ${String(unjudged.length)} finding(s) not judged`] };
  const judged = exercised.size - f.few.size;
  const fewText = f.few.size === 0 ? "" : `, ${String(f.few.size)} under ${String(rules.minCalls)} calls (exec not judged)`;
  const figures =
    notExercised === 0 && f.few.size === 0
      ? "each inside its budget"
      : `the ${String(judged)} ${f.few.size === 0 ? "exercised" : "judged"} inside their budgets${fewText}${notExercised === 0 ? "" : `, ${String(notExercised)} not exercised (figures not judged)`}`;
  return { code: 0, lines: [...lines, `✓ api plan gate: ${String(called.length)} endpoint(s), no statement re-planned on most of its calls, no large scan, no temp blocks; ${figures}`] };
}

export type OpsFetch = (url: string, init: { readonly headers: Record<string, string>; readonly signal: AbortSignal }) => Promise<{ readonly status: number; json(): Promise<unknown> }>;

/**
 * One read of the ops endpoint over `windowS` seconds. The API answers at once from its samples, with the
 * newest sampled window of at least that length, or the longest one it holds; a shorter one cannot be judged.
 */
export async function readOps(baseUrl: string, key: string, windowS: number, fetchImpl: OpsFetch): Promise<OpsAnswer> {
  if (!(Number.isInteger(windowS) && windowS > 0 && windowS <= WINDOW_MAX_S)) throw new Unjudgeable(`the window must be a whole 1-${String(WINDOW_MAX_S)} s, got ${String(windowS)}`);
  const u = new URL(OPS_PATH, baseUrl);
  u.searchParams.set("windowS", String(windowS));
  let res: Awaited<ReturnType<OpsFetch>>;
  try {
    res = await fetchImpl(u.toString(), { headers: { accept: "application/json", authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
  } catch (e) {
    throw new Unjudgeable(`the ops endpoint did not answer: ${(e as Error).message}`);
  }
  if (res.status === 401 || res.status === 403) throw new Unjudgeable(`the ops endpoint refused the key (${String(res.status)}): it needs the ops scope`);
  if (res.status !== 200) throw new Unjudgeable(`the ops endpoint answered ${String(res.status)}`);
  const ops = parseStatements(await res.json());
  if (ops.window.seconds < windowS) throw new Unjudgeable(`the API holds a window of ${String(ops.window.seconds)} s, shorter than the ${String(windowS)} s asked`);
  return ops;
}

/** The running API's version: `/v1/meta`'s apiVersion (a public read). */
export async function readApiVersion(baseUrl: string, fetchImpl: OpsFetch): Promise<string> {
  let res: Awaited<ReturnType<OpsFetch>>;
  try {
    res = await fetchImpl(new URL(META_PATH, baseUrl).toString(), { headers: { accept: "application/json" }, signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
  } catch (e) {
    throw new Unjudgeable(`the meta endpoint did not answer: ${(e as Error).message}`);
  }
  if (res.status !== 200) throw new Unjudgeable(`the meta endpoint answered ${String(res.status)}`);
  const body = await res.json();
  const data = isObj(body) ? body["data"] : undefined;
  const v = isObj(data) ? data["apiVersion"] : undefined;
  if (typeof v !== "string") throw new Unjudgeable("the meta answer has no apiVersion");
  return v;
}

const here = fileURLToPath(new URL(".", import.meta.url));
export const BUDGETS_FILE = join(here, "api-statements.json");
export const SRC_DIR = join(here, "..", "src");

/**
 * A read the operators took on production (`scripts/api-ops-probe.sh run [windowS] > read.json` in viafrei-infra:
 * the same answer, read in the cluster with the ops key, which never leaves it). Read as strictly as a live answer,
 * and with the same window rule.
 */
export function readOpsFile(text: string, windowS: number): OpsAnswer {
  if (!(Number.isInteger(windowS) && windowS > 0 && windowS <= WINDOW_MAX_S)) throw new Unjudgeable(`the window must be a whole 1-${String(WINDOW_MAX_S)} s, got ${String(windowS)}`);
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch (e) {
    throw new Unjudgeable(`the read is not JSON: ${(e as Error).message}`);
  }
  const ops = parseStatements(body);
  if (ops.window.seconds < windowS) throw new Unjudgeable(`the read holds a window of ${String(ops.window.seconds)} s, shorter than the ${String(windowS)} s asked`);
  return ops;
}

/**
 * The whole gate, every input injectable: what the CLI runs. With `readJson` (PLAN_GATE_READ, a probe's read) it
 * judges that read; else it reads the ops endpoint at VIAFREI_API_URL with VIAFREI_OPS_KEY.
 */
export async function runGate(o: { readonly env: Readonly<Record<string, string | undefined>>; readonly fetchImpl: OpsFetch; readonly budgetsJson: string; readonly called: readonly string[]; readonly readJson?: string }): Promise<Verdict> {
  try {
    const windowS = Number(o.env["PLAN_GATE_WINDOW_S"] ?? DEFAULT_WINDOW_S);
    const rules = rulesOf(o.env);
    const raw = JSON.parse(o.budgetsJson) as unknown;
    const budgets = parseBudgets(raw);
    const accepted = parseAcceptedScans(raw);
    const mapApi = parseMapVersion(raw);
    if (o.readJson !== undefined) {
      const ops = readOpsFile(o.readJson, windowS);
      checkMapVersion(mapApi, o.env["PLAN_GATE_API_VERSION"]);
      return judge(ops, budgets, o.called, rules, accepted);
    }
    const url = (o.env["VIAFREI_API_URL"] ?? "").trim();
    const key = (o.env["VIAFREI_OPS_KEY"] ?? "").trim();
    if (url === "") throw new Unjudgeable("VIAFREI_API_URL is not set (or PLAN_GATE_READ, a probe's read)");
    if (key === "") throw new Unjudgeable("VIAFREI_OPS_KEY is not set");
    const ops = await readOps(url, key, windowS, o.fetchImpl);
    if (mapApi !== null) checkMapVersion(mapApi, await readApiVersion(url, o.fetchImpl));
    return judge(ops, budgets, o.called, rules, accepted);
  } catch (e) {
    if (e instanceof Unjudgeable || e instanceof SyntaxError) return { code: 2, lines: [`✗ api plan gate: could not check — ${e.message}`] };
    throw e;
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const readFile = (process.env["PLAN_GATE_READ"] ?? "").trim();
  const v = await runGate({
    env: process.env,
    fetchImpl: (u, i) => fetch(u, i),
    budgetsJson: readFileSync(BUDGETS_FILE, "utf8"),
    called: calledEndpoints(SRC_DIR),
    ...(readFile === "" ? {} : { readJson: readFileSync(readFile, "utf8") }),
  });
  for (const l of v.lines) console.log(l);
  process.exit(v.code);
}
