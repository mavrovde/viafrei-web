/**
 * The API plan gate (viafrei-web#63). The owner, 2026-12-01: the site checks that the API runs optimised SQL
 * and never re-plans. The site never reads the database, so the gate reads the API's own per-statement
 * statistics: its ops endpoint (viafrei-api#340), with a key that has the ops scope. It judges every statement
 * behind every endpoint the site calls.
 *
 * Rules, each over one window of deltas (the API measures them; at most 300 s):
 *  1. re-planned 0 %: plans / calls;
 *  2. no sequential scan on a table over `SEQ_SCAN_MAX_ROWS` rows, and no temp blocks;
 *  3. exec ms per call at or below the statement's budget in `api-statements.json`;
 *  4. every endpoint the site calls is listed there with its statements. A contract path named in the site's
 *     code but missing from that file fails, and so does a listed statement the API does not report.
 *
 * The report lists each statement's calls, plans, re-planned %, plan ms/s and exec ms/s.
 * Exits: 0 green; 1 red (a release and a page group's cutover stop); 2 could not check (no URL or key, the
 * API did not answer, an answer of another shape, or a listed statement with no calls in the window, which
 * cannot be judged). A 2 blocks as a 1 does.
 *
 * The answer's shape is this repository's reading of viafrei-api#340, which describes the fields but publishes
 * no schema yet: `{ data: { window_s, statements: [{ name, calls, plans, plan_ms, exec_ms, rows,
 * shared_blks_read, temp_blks, seq_scans: [{ table, rows }] }] } }`. `parseStatements` is the one place to
 * change when the API publishes its own schema.
 *
 * The run: VIAFREI_API_URL, VIAFREI_OPS_KEY, optional PLAN_GATE_WINDOW_S (default 60). The caller warms the
 * API first; this gate only reads.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { API_GET_OPERATIONS } from "../src/generated/api-operations.js";

export const OPS_PATH = "/v1/ops/statements";
export const SEQ_SCAN_MAX_ROWS = 10_000;
export const WINDOW_MAX_S = 300;
export const DEFAULT_WINDOW_S = 60;

export type StatementStats = {
  readonly name: string;
  readonly calls: number;
  readonly plans: number;
  readonly planMs: number;
  readonly execMs: number;
  readonly rows: number;
  readonly sharedBlksRead: number;
  readonly tempBlks: number;
  readonly seqScans: readonly { readonly table: string; readonly rows: number }[];
};
export type OpsAnswer = { readonly windowS: number; readonly statements: ReadonlyMap<string, StatementStats> };
/** `api-statements.json`: per endpoint the site calls, its statements and each one's exec budget. */
export type StatementBudgets = Readonly<Record<string, { readonly statements: Readonly<Record<string, { readonly execMsPerCall: number }>> }>>;
export type Verdict = { readonly code: 0 | 1 | 2; readonly lines: readonly string[] };

export class Unjudgeable extends Error {}

const num = (o: Record<string, unknown>, k: string, where: string): number => {
  const v = o[k];
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Unjudgeable(`${where}: ${k} is not a non-negative number`);
  return v;
};

/** The ops answer, read strictly: any field missing or of another type is `Unjudgeable`, never a pass. */
export function parseStatements(body: unknown): OpsAnswer {
  const data = (body as { data?: unknown } | null)?.data;
  if (data === null || typeof data !== "object") throw new Unjudgeable("the ops answer has no data object");
  const d = data as Record<string, unknown>;
  const windowS = num(d, "window_s", "the ops answer");
  if (windowS === 0) throw new Unjudgeable("the ops answer's window is 0 s");
  if (!Array.isArray(d["statements"])) throw new Unjudgeable("the ops answer has no statements list");
  const statements = new Map<string, StatementStats>();
  for (const [i, raw] of (d["statements"] as unknown[]).entries()) {
    if (raw === null || typeof raw !== "object") throw new Unjudgeable(`statement ${String(i)} is not an object`);
    const s = raw as Record<string, unknown>;
    const name = s["name"];
    if (typeof name !== "string" || name === "") throw new Unjudgeable(`statement ${String(i)} has no name`);
    if (statements.has(name)) throw new Unjudgeable(`statement ${name} is reported twice`);
    if (!Array.isArray(s["seq_scans"])) throw new Unjudgeable(`${name}: seq_scans is not a list`);
    const seqScans = (s["seq_scans"] as unknown[]).map((x, j) => {
      const t = x as Record<string, unknown> | null;
      if (t === null || typeof t !== "object" || typeof t["table"] !== "string") throw new Unjudgeable(`${name}: seq_scans[${String(j)}] has no table`);
      return { table: t["table"], rows: num(t, "rows", `${name}: seq_scans[${String(j)}]`) };
    });
    statements.set(name, {
      name,
      calls: num(s, "calls", name),
      plans: num(s, "plans", name),
      planMs: num(s, "plan_ms", name),
      execMs: num(s, "exec_ms", name),
      rows: num(s, "rows", name),
      sharedBlksRead: num(s, "shared_blks_read", name),
      tempBlks: num(s, "temp_blks", name),
      seqScans,
    });
  }
  return { windowS, statements };
}

/** The budgets file, read strictly: every endpoint a contract path, every budget a positive number. */
export function parseBudgets(raw: unknown): StatementBudgets {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new Unjudgeable("api-statements.json is not an object");
  for (const [path, e] of Object.entries(raw as Record<string, unknown>)) {
    if (path.startsWith("$")) continue;
    if (!(path in API_GET_OPERATIONS)) throw new Unjudgeable(`api-statements.json: ${path} is not a GET operation of the contract`);
    const st = (e as { statements?: unknown } | null)?.statements;
    if (st === null || typeof st !== "object" || Array.isArray(st)) throw new Unjudgeable(`api-statements.json: ${path} has no statements object`);
    for (const [n, b] of Object.entries(st as Record<string, unknown>)) {
      const ms = (b as { execMsPerCall?: unknown } | null)?.execMsPerCall;
      if (typeof ms !== "number" || !(ms > 0)) throw new Unjudgeable(`api-statements.json: ${path} ${n} has no positive execMsPerCall`);
    }
  }
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([k]) => !k.startsWith("$"))) as StatementBudgets;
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
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) {
        if (n !== "generated") walk(p);
        continue;
      }
      if (!/\.(?:ts|astro|mjs|js)$/u.test(n) || /\.test\.ts$/u.test(n)) continue;
      for (const m of readFileSync(p, "utf8").matchAll(CONTRACT_PATH_RE)) if (m[1] !== undefined && m[1] in API_GET_OPERATIONS) out.add(m[1]);
    }
  };
  walk(srcDir);
  return [...out].sort();
}

const pct = (n: number): string => `${n.toFixed(1)} %`;
const f1 = (n: number): string => n.toFixed(1);

/** The verdict: rules 1-4 over one ops answer, the budgets and the endpoints the site calls. */
export function judge(ops: OpsAnswer, budgets: StatementBudgets, called: readonly string[]): Verdict {
  const red: string[] = [];
  const unjudged: string[] = [];
  const lines: string[] = [`  window ${String(ops.windowS)} s`, "  statement                                  calls    plans  re-planned  plan ms/s  exec ms/s  exec ms/call"];
  for (const path of called) if (budgets[path] === undefined) red.push(`✗ ${path}: the site calls it, and api-statements.json lists no statements for it`);
  for (const [path, entry] of Object.entries(budgets)) {
    if (!called.includes(path)) red.push(`✗ ${path}: listed in api-statements.json, and the site does not call it (stale)`);
    const names = Object.keys(entry.statements);
    if (names.length === 0) red.push(`✗ ${path}: no statements listed`);
    for (const name of names) {
      const s = ops.statements.get(name);
      if (s === undefined) {
        red.push(`✗ ${path} ${name}: the API reports no such statement`);
        continue;
      }
      if (s.calls === 0) {
        unjudged.push(`? ${path} ${name}: no calls in the window, not judged`);
        lines.push(`  ${name.padEnd(40)} ${"0".padStart(7)}`);
        continue;
      }
      const replanned = (s.plans / s.calls) * 100;
      const perCall = s.execMs / s.calls;
      const budget = entry.statements[name]!.execMsPerCall;
      lines.push(`  ${name.padEnd(40)} ${String(s.calls).padStart(7)} ${String(s.plans).padStart(8)} ${pct(replanned).padStart(11)} ${f1(s.planMs / ops.windowS).padStart(10)} ${f1(s.execMs / ops.windowS).padStart(10)} ${f1(perCall).padStart(13)}`);
      if (s.plans > 0) red.push(`✗ ${path} ${name}: re-planned ${pct(replanned)} (${String(s.plans)} plans in ${String(s.calls)} calls)`);
      for (const t of s.seqScans) if (t.rows > SEQ_SCAN_MAX_ROWS) red.push(`✗ ${path} ${name}: sequential scan on ${t.table} (${String(t.rows)} rows)`);
      if (s.tempBlks > 0) red.push(`✗ ${path} ${name}: ${String(s.tempBlks)} temp blocks`);
      if (perCall > budget) red.push(`✗ ${path} ${name}: exec ${f1(perCall)} ms per call, over its budget of ${String(budget)} ms`);
    }
  }
  if (red.length > 0) return { code: 1, lines: [...lines, ...red, ...unjudged, `✗ api plan gate: ${String(red.length)} problem(s)`] };
  if (unjudged.length > 0) return { code: 2, lines: [...lines, ...unjudged, `✗ api plan gate: could not check — ${String(unjudged.length)} statement(s) without calls`] };
  return { code: 0, lines: [...lines, `✓ api plan gate: ${String(called.length)} endpoint(s), every statement planned once, no large scan, no temp blocks, inside its budget`] };
}

export type OpsFetch = (url: string, init: { readonly headers: Record<string, string>; readonly signal: AbortSignal }) => Promise<{ readonly status: number; json(): Promise<unknown> }>;

/** One read of the ops endpoint over `windowS` seconds; the API holds the request open for the window. */
export async function readOps(baseUrl: string, key: string, windowS: number, fetchImpl: OpsFetch): Promise<OpsAnswer> {
  if (!(windowS > 0 && windowS <= WINDOW_MAX_S)) throw new Unjudgeable(`the window must be 1-${String(WINDOW_MAX_S)} s, got ${String(windowS)}`);
  const u = new URL(OPS_PATH, baseUrl);
  u.searchParams.set("window_s", String(windowS));
  let res: Awaited<ReturnType<OpsFetch>>;
  try {
    res = await fetchImpl(u.toString(), { headers: { accept: "application/json", authorization: `Bearer ${key}` }, signal: AbortSignal.timeout((windowS + 30) * 1000) });
  } catch (e) {
    throw new Unjudgeable(`the ops endpoint did not answer: ${(e as Error).message}`);
  }
  if (res.status === 401 || res.status === 403) throw new Unjudgeable(`the ops endpoint refused the key (${String(res.status)}): it needs the ops scope`);
  if (res.status !== 200) throw new Unjudgeable(`the ops endpoint answered ${String(res.status)}`);
  return parseStatements(await res.json());
}

const here = fileURLToPath(new URL(".", import.meta.url));
export const BUDGETS_FILE = join(here, "api-statements.json");
export const SRC_DIR = join(here, "..", "src");

/** The whole gate, every input injectable: what the CLI runs. */
export async function runGate(o: { readonly env: Readonly<Record<string, string | undefined>>; readonly fetchImpl: OpsFetch; readonly budgetsJson: string; readonly called: readonly string[] }): Promise<Verdict> {
  try {
    const url = (o.env["VIAFREI_API_URL"] ?? "").trim();
    const key = (o.env["VIAFREI_OPS_KEY"] ?? "").trim();
    if (url === "") throw new Unjudgeable("VIAFREI_API_URL is not set");
    if (key === "") throw new Unjudgeable("VIAFREI_OPS_KEY is not set");
    const windowS = Number(o.env["PLAN_GATE_WINDOW_S"] ?? DEFAULT_WINDOW_S);
    const budgets = parseBudgets(JSON.parse(o.budgetsJson) as unknown);
    return judge(await readOps(url, key, windowS, o.fetchImpl), budgets, o.called);
  } catch (e) {
    if (e instanceof Unjudgeable || e instanceof SyntaxError) return { code: 2, lines: [`✗ api plan gate: could not check — ${e.message}`] };
    throw e;
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const v = await runGate({ env: process.env, fetchImpl: (u, i) => fetch(u, i), budgetsJson: readFileSync(BUDGETS_FILE, "utf8"), called: calledEndpoints(SRC_DIR) });
  for (const l of v.lines) console.log(l);
  process.exit(v.code);
}
