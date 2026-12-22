/**
 * The recorder of `test/fixtures/api-snapshots/`: the answers of the production viafrei-api the site's tests and the
 * API mock (`test/api-mock.ts`) answer with. Never edit those files by hand: run this.
 *
 * Two steps, so the second can be run and tested without the network:
 *
 * 1. read (network, GET only): each request of `REQUESTS`, one at a time, at least `API_SNAPSHOTS_PACE_MS` apart, each
 *    with a deadline of `API_SNAPSHOTS_TIMEOUT_MS`, never more than `API_SNAPSHOTS_MAX_REQUESTS` in a run. A 429 or a
 *    503 stops the run at once (these reads are production traffic; nothing is asked again). The raw answers go to a
 *    directory OUTSIDE the repository (they hold rows the ruling keeps out of it) as `<operationId>.json`, with
 *    `READ.json` (the instant, each request and its status).
 * 2. write (pure): the data steward's ruling of 2026-12-02 on recorded fixtures in a public repository, applied as
 *    code (`api-snapshots-rules.ts`: every rule with its reason), then the corpus, `RECORDED.json` and `NOTICE`,
 *    with sorted keys on one line, so a second run over the same read writes the same bytes.
 *
 *   npx tsx packages/web/scripts/api-snapshots-record.ts read <raw dir>     # needs VIAFREI_API_KEY in the environment
 *   npx tsx packages/web/scripts/api-snapshots-record.ts write <raw dir>
 *   npx tsx packages/web/scripts/api-snapshots-record.ts write <raw dir> listSources,getMeta   # those answers only (`mergeOf`)
 *
 * The key is the client's own variable (`API_KEY_ENV`, src/api/client.ts), read from the environment only: never an
 * argument, never printed, never written to a file. The origin is the contract's own server (`servers[0].url` of
 * `test/fixtures/api-openapi.json`); `VIAFREI_API_URL` overrides it.
 * exit: 0 done · 1 the run stopped early (a 429 or 503, three failures in a row, not the API, or the cap) · 2 could not run · 64 usage
 */
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { API_KEY_ENV, apiHeaders } from "../src/api/client.js";
import { RULES, applyRules, breachesOf, byCodeUnit, noticeOf, privateFamilies, privateKeysLeft, type RuleNote } from "./api-snapshots-rules.js";

/** The recorder's own version: a change of the requests, the rules or the format raises it. */
export const RECORDER_VERSION = 1;
export const CORPUS_DIR = fileURLToPath(new URL("../test/fixtures/api-snapshots/", import.meta.url));
const CONTRACT = fileURLToPath(new URL("../test/fixtures/api-openapi.json", import.meta.url));

export const INPUTS = "Köln Dom (50.9413,6.9583), motorway A3, Land 05, EVA 8000207 (Köln Hbf), area 05315; the two operations taking a restricted id are asked with an id of the list answer read before them.";
const AT = "50.9413,6.9583";
const STATION = "1:de:05315:11211:1:11";

/** A request: fixed, or made from an answer read before it (undefined: that answer names no such row, nothing is asked). */
export type Request = string | { readonly from: string; readonly path: (body: unknown) => string | undefined };
type Row = Readonly<Record<string, unknown>>;
const rowsAt = (body: unknown, ...keys: string[]): Row[] => {
  let v: unknown = body;
  for (const k of ["data", ...keys]) v = typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Row)[k] : undefined;
  return Array.isArray(v) ? (v as Row[]) : [];
};
const idOf = (r: Row | undefined): string | undefined => (typeof r?.["id"] === "string" ? r["id"] : undefined);
const seg = (id: string | undefined, prefix: string): string | undefined => (id === undefined ? undefined : `${prefix}${encodeURIComponent(id).replaceAll("%3A", ":")}`);

/**
 * What is asked, by operationId, in this order (a request made from another answer comes after it). The inputs are the
 * recording's own since 2026-12-01, so a re-record answers the same questions.
 */
export const REQUESTS: Readonly<Record<string, Request>> = {
  getMeta: "/v1/meta",
  listSources: "/v1/sources",
  describeLocation: `/v1/location?at=${AT}`,
  getChargingSite: "/v1/charging-options/afir_chargecloud_stat:48341bee-b307-4f08-b1d8-2b60bfc83cca",
  listFuelOptions: `/v1/fuel-options?at=${AT}`,
  getFuelStation: { from: "listFuelOptions", path: (b) => seg(idOf(rowsAt(b)[0]), "/v1/fuel-options/") },
  getMotorwayConditions: "/v1/motorways/A3/conditions",
  getRoadSituation: { from: "getMotorwayConditions", path: (b) => seg(idOf(rowsAt(b, "situations").find((s) => s["sourceFamily"] === "autobahn")), "/v1/road-situations/") },
  getNationalSummary: "/v1/germany",
  getPlaceOverview: "/v1/places/41642/overview",
  getPlacesCoverage: "/v1/places/coverage",
  getPressure: "/v1/pressure",
  getStationPage: `/v1/stations/${STATION}/page`,
  getTrainBoard: "/v1/train-boards/8000207",
  getWatch: "/v1/watch?kind=road&target=A3",
  getWeatherRisk: `/v1/weather-risk?at=${AT}`,
  listAddresses: "/v1/addresses?q=Domkloster%204%2C%20K%C3%B6ln",
  listAffectedStations: "/v1/affected-stations",
  listChargingOptions: `/v1/charging-options?at=${AT}`,
  listHydrogenOptions: `/v1/hydrogen-options?at=${AT}`,
  listLorryRules: "/v1/lorry-rules?vehicle=long_lorry&road=A3",
  listMotorwayParking: "/v1/motorways/A3/parking-options",
  listMotorways: "/v1/motorways",
  listNearby: `/v1/nearby?at=${AT}`,
  listParkingBays: `/v1/parking-bays?at=${AT}`,
  listParkingOptions: `/v1/parking-options?at=${AT}`,
  listPlaces: "/v1/places?q=K%C3%B6ln",
  listPois: `/v1/pois?name=Apotheke&at=${AT}`,
  listRoadConditions: `/v1/road-conditions?at=${AT}`,
  listSharingOptions: `/v1/sharing-options?at=${AT}`,
  listSpeedCameras: `/v1/speed-cameras?at=${AT}`,
  listStateRoadConditions: "/v1/states/05/road-conditions",
  listStateServiceAlerts: "/v1/states/05/service-alerts",
  listStateWeatherWarnings: "/v1/states/05/weather",
  listStationDepartures: `/v1/stations/${STATION}/departures`,
  listStationFacilities: `/v1/stations/${STATION}/facilities`,
  listStations: `/v1/stations?at=${AT}`,
  listStopBoards: `/v1/stop-boards?at=${AT}`,
  listTransitDisruptions: "/v1/transit-disruptions?area=05315",
  resolvePlace: "/v1/places/resolve?q=K%C3%B6ln",
};

/** The operations the corpus leaves to their document example, and why. */
export const NOT_RECORDED: Readonly<Record<string, string>> = {
  getDrivingRules: "not asked: its document example stands",
  getKey: "not asked: the answer describes the asking key",
  getRefresh: "not asked: a refresh is made by a POST, and the recorder only reads",
};

export type RecorderOptions = { readonly maxRequests: number; readonly paceMs: number; readonly timeoutMs: number };
const SPECS = {
  maxRequests: { env: "API_SNAPSHOTS_MAX_REQUESTS", def: 60, min: 1, max: 200 },
  paceMs: { env: "API_SNAPSHOTS_PACE_MS", def: 1500, min: 1000, max: 60_000 },
  timeoutMs: { env: "API_SNAPSHOTS_TIMEOUT_MS", def: 10_000, min: 1000, max: 30_000 },
} as const;

/** The run's settings from the environment, each an integer in its range; anything else is refused with the variable named. */
export function optionsOf(env: Readonly<Record<string, string | undefined>>): RecorderOptions {
  const out: Record<string, number> = {};
  for (const [k, s] of Object.entries(SPECS)) {
    const raw = env[s.env];
    const n = raw === undefined || raw === "" ? s.def : Number(raw);
    if (!Number.isInteger(n) || n < s.min || n > s.max) throw new RangeError(`${s.env} must be an integer from ${s.min} to ${s.max}`);
    out[k] = n;
  }
  return out as unknown as RecorderOptions;
}

export type FetchLike = (url: string, init: { readonly method: "GET"; readonly headers: Readonly<Record<string, string>>; readonly signal: AbortSignal }) => Promise<{ readonly status: number; json(): Promise<unknown> }>;
export type ReadEntry = { readonly request: string; readonly status: number };
export type ReadResult = { readonly startedAt: string; readonly endedAt: string; readonly requests: Readonly<Record<string, ReadEntry>>; readonly skipped: Readonly<Record<string, string>>; readonly bodies: Readonly<Record<string, unknown>>; readonly stopped?: string };
export type ReadDeps = { readonly baseUrl: string; readonly env: Readonly<Record<string, string | undefined>>; readonly fetchImpl: FetchLike; readonly sleep: (ms: number) => Promise<void>; readonly now: () => Date; readonly requests?: Readonly<Record<string, Request>> };

/** The statuses that end a run at once: the API says it is busy, and a recorder never adds to that. */
const STOP = new Set([429, 503]);
/** This many requests in a row without a 200 end a run: something is wrong with the origin or the key, and asking on proves nothing. */
const MAX_FAILURES_IN_A_ROW = 3;

/** One request's outcome: its status (0: no answer in time), the body of a 200 in the API's envelope, or `notApi`. */
type Asked = { readonly status: number; readonly body?: unknown; readonly notApi: boolean };

/** One GET with its deadline. */
async function ask(path: string, o: RecorderOptions, d: ReadDeps): Promise<Asked> {
  const c = new AbortController();
  const t = setTimeout(() => { c.abort(); }, o.timeoutMs);
  try {
    const res = await d.fetchImpl(new URL(path, d.baseUrl).toString(), { method: "GET", headers: apiHeaders(d.env), signal: c.signal });
    if (res.status !== 200) return { status: res.status, notApi: false };
    const body = (await res.json().catch(() => undefined)) as unknown;
    const envelope = typeof body === "object" && body !== null && "data" in body;
    return envelope ? { status: 200, body, notApi: false } : { status: 200, notApi: true };
  } catch {
    return { status: 0, notApi: false };
  } finally {
    clearTimeout(t);
  }
}

/** Why the run ends after this answer, or undefined when it goes on. */
function stopAfter(id: string, a: Asked, failures: number): string | undefined {
  if (a.notApi) return `${id} answered 200 without the API's envelope: this origin is not the API, the run stops`;
  if (STOP.has(a.status)) return `${id} answered ${a.status}: the run stops, nothing is asked again`;
  if (failures >= MAX_FAILURES_IN_A_ROW) return `${failures} requests in a row were not answered 200 (the last: ${id}, ${a.status}): the run stops`;
  return undefined;
}

/** The path a request asks: its own, or the one made from the answer it names; undefined when that answer names no row. */
function pathOf(req: Request, bodies: Readonly<Record<string, unknown>>): string | undefined {
  if (typeof req === "string") return req;
  return req.from in bodies ? req.path(bodies[req.from]) : undefined;
}

/**
 * Step 1. Every request in turn, GET only, paced, each with its deadline; the run ends at the cap, at the first 429
 * or 503, after three requests in a row without a 200, or at an answer that is not the API's (`stopped` says which).
 * A request that fails otherwise is kept as its status (0: no answer in time) and the run goes on; nothing is asked twice.
 */
export async function readAll(o: RecorderOptions, d: ReadDeps): Promise<ReadResult> {
  if ((d.env[API_KEY_ENV] ?? "").trim() === "") throw new Error(`${API_KEY_ENV} is not set in the environment`);
  const requests: Record<string, ReadEntry> = {};
  const skipped: Record<string, string> = {};
  const bodies: Record<string, unknown> = {};
  const startedAt = d.now().toISOString();
  let sent = 0;
  let failures = 0;
  let stopped: string | undefined;
  for (const [id, req] of Object.entries(d.requests ?? REQUESTS)) {
    const path = pathOf(req, bodies);
    if (path === undefined) {
      skipped[id] = "the answer it is made from names no row to ask for";
      continue;
    }
    if (sent >= o.maxRequests) {
      stopped = `the cap of ${o.maxRequests} requests was reached before ${id}`;
      break;
    }
    if (sent > 0) await d.sleep(o.paceMs);
    sent += 1;
    const a = await ask(path, o, d);
    if (a.body !== undefined) bodies[id] = a.body;
    requests[id] = { request: path, status: a.status };
    failures = a.status === 200 ? 0 : failures + 1;
    stopped = stopAfter(id, a, failures);
    if (stopped !== undefined) break;
  }
  return { startedAt, endedAt: d.now().toISOString(), requests, skipped, bodies, ...(stopped === undefined ? {} : { stopped }) };
}

/** JSON with every object's keys sorted (by code unit, the same on every machine), on one line: the same value is always the same bytes. */
export function stable(v: unknown): string {
  const sort = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(sort);
    if (typeof x !== "object" || x === null) return x;
    const o = x as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort(byCodeUnit).map((k) => [k, sort(o[k])]));
  };
  return `${JSON.stringify(sort(v))}\n`;
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const sortedKeys = <T>(o: Readonly<Record<string, T>>): Record<string, T> => Object.fromEntries(Object.keys(o).sort(byCodeUnit).map((k) => [k, o[k] as T]));

/** `privateKeys`: the recorded keys of private persons' families in the read, kept in memory for the last check before a write, never written. */
export type Corpus = { readonly files: Readonly<Record<string, string>>; readonly recorded: Readonly<Record<string, unknown>>; readonly notes: readonly RuleNote[]; readonly privateKeys: readonly string[] };

/** The last check before a write: no file may hold a private person's recorded family key, in a row or anywhere else. */
function refusePrivateKeys(files: Readonly<Record<string, string>>, keys: readonly string[]): void {
  const left = privateKeysLeft(files, keys);
  if (left.length > 0) throw new Error(`a private person's recorded family key is left in ${left.join(", ")}: nothing is written`);
}

/**
 * Step 2. The corpus of a read: each 200 answer under the ruling's rules, `RECORDED.json` and `NOTICE`. It refuses to
 * write (throws) when a rule's own check still finds a breach, so a row the rules do not know is never committed.
 */
export function corpusOf(read: ReadResult): Corpus {
  const { bodies, requests, notes } = applyRules(read.bodies, Object.fromEntries(Object.entries(read.requests).map(([k, v]) => [k, v.request])));
  const breaches = breachesOf(bodies);
  if (breaches.length > 0) throw new Error(`the rules left ${breaches.length} breach(es): ${breaches.slice(0, 5).join("; ")}`);
  const meta = (bodies["getMeta"] as { data?: Record<string, unknown> } | undefined)?.data ?? {};
  const notRecorded: Record<string, string> = { ...NOT_RECORDED, ...read.skipped };
  for (const [id, e] of Object.entries(read.requests)) if (e.status !== 200) notRecorded[id] = `answered ${e.status === 0 ? "nothing in time" : e.status}: its document example stands`;
  const recorded = {
    comment: "Answers of the production viafrei-api, recorded read-only by packages/web/scripts/api-snapshots-record.ts, each body as it arrived except what the rules of packages/web/scripts/api-snapshots-rules.ts wrote over or cut (the data steward's ruling of 2026-12-02 on recorded fixtures in a public repository), keys sorted. test/api-mock.ts answers an operation with its recorded answer here before the document's example. Operations not here answer their document example. NOTICE (next to these files) carries the sources' attribution and licence terms. Never edit by hand: run the recorder.",
    recordedAt: read.startedAt.replace(/\.\d+Z$/u, "Z"),
    recorderVersion: RECORDER_VERSION,
    apiVersion: text(meta["apiVersion"]),
    contractVersion: text(meta["contractVersion"]),
    inputs: INPUTS,
    rules: Object.fromEntries(RULES.map((r) => [r.id, r.reason])),
    applied: Object.fromEntries(notes.map((n) => [`${n.rule} ${n.operationId}`, n.what])),
    notRecorded,
    requests: sortedKeys(Object.fromEntries(Object.keys(bodies).map((id) => [id, requests[id] ?? ""]))),
  };
  const files: Record<string, string> = {};
  for (const [id, body] of Object.entries(bodies)) files[`${id}.json`] = stable(body);
  files["RECORDED.json"] = `${JSON.stringify(recorded, null, 2)}\n`;
  files["NOTICE"] = noticeOf(bodies, recorded.recordedAt.slice(0, 10));
  const privateKeys = [...privateFamilies(read.bodies).keys()];
  refusePrivateKeys(files, privateKeys);
  return { files, recorded, notes, privateKeys };
}

/** The frame of one operation recorded later than the corpus around it (`RECORDED.json` `operations`). */
export type OperationFrame = { readonly recordedAt: string; readonly recorderVersion: number; readonly apiVersion: string; readonly contractVersion: string; readonly applied: readonly string[] };

/**
 * A write of only the named operations into a corpus that stays otherwise as it is: their answers replace the
 * committed ones, `RECORDED.json` keeps its frame and names each of them under `operations` (when, from which API
 * version, by which recorder, which rules changed it) with its request, and the NOTICE is made again from every
 * answer. The corpus as a whole is recorded again only by a write without names; a test whose expectations rest on
 * an answer decides when that answer may move.
 */
export function mergeOf(current: { readonly recorded: Readonly<Record<string, unknown>>; readonly bodies: Readonly<Record<string, unknown>> }, corpus: Corpus, only: readonly string[]): { files: Record<string, string>; recorded: Record<string, unknown> } {
  const files: Record<string, string> = {};
  const bodies: Record<string, unknown> = { ...current.bodies };
  const asRecord = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? { ...(v as Record<string, unknown>) } : {});
  const requests = asRecord(current.recorded["requests"]);
  const notRecorded = asRecord(current.recorded["notRecorded"]);
  const operations = asRecord(current.recorded["operations"]);
  for (const id of only) {
    const answer = corpus.files[`${id}.json`];
    if (answer === undefined) throw new Error(`${id} is no answer of this read`);
    files[`${id}.json`] = answer;
    bodies[id] = JSON.parse(answer) as unknown;
    requests[id] = (corpus.recorded["requests"] as Record<string, string>)[id];
    delete notRecorded[id];
    const frame: OperationFrame = { recordedAt: text(corpus.recorded["recordedAt"]), recorderVersion: RECORDER_VERSION, apiVersion: text(corpus.recorded["apiVersion"]), contractVersion: text(corpus.recorded["contractVersion"]), applied: corpus.notes.filter((n) => n.operationId === id).map((n) => `${n.rule}: ${n.what}`) };
    operations[id] = frame;
  }
  const recorded = { ...current.recorded, notRecorded, requests: sortedKeys(requests), operations: sortedKeys(operations), rules: corpus.recorded["rules"] };
  files["RECORDED.json"] = `${JSON.stringify(recorded, null, 2)}\n`;
  const later = Object.fromEntries(Object.entries(operations).map(([id, f]) => [id, text((f as { recordedAt?: unknown }).recordedAt).slice(0, 10)]));
  files["NOTICE"] = noticeOf(bodies, text(current.recorded["recordedAt"]).slice(0, 10), later);
  refusePrivateKeys(files, corpus.privateKeys);
  return { files, recorded };
}

const say = (line: string): void => void process.stdout.write(`${line}\n`);
const fail = (line: string): void => void process.stderr.write(`✗ api-snapshots: ${line}\n`);
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

/** `write`: the corpus of the raw read in `dir`, whole, or only the answers `names` lists. */
function writeCorpus(dir: string, names: string | undefined): number {
  const read = readJson(join(dir, "READ.json")) as ReadResult;
  const bodies: Record<string, unknown> = {};
  for (const [id, e] of Object.entries(read.requests)) if (e.status === 200) bodies[id] = readJson(join(dir, `${id}.json`));
  const corpus = corpusOf({ ...read, bodies });
  if (names === undefined) {
    for (const f of readdirSync(CORPUS_DIR)) if (!(f in corpus.files)) rmSync(join(CORPUS_DIR, f));
    for (const [f, content] of Object.entries(corpus.files)) writeFileSync(join(CORPUS_DIR, f), content);
    say(`✓ api-snapshots: ${Object.keys(corpus.files).length - 2} answers written, ${corpus.notes.length} rule applications`);
    return 0;
  }
  const current: Record<string, unknown> = {};
  for (const f of readdirSync(CORPUS_DIR)) if (f.endsWith(".json") && f !== "RECORDED.json") current[f.slice(0, -5)] = readJson(join(CORPUS_DIR, f));
  const merged = mergeOf({ recorded: readJson(join(CORPUS_DIR, "RECORDED.json")) as Record<string, unknown>, bodies: current }, corpus, names.split(","));
  for (const [f, content] of Object.entries(merged.files)) writeFileSync(join(CORPUS_DIR, f), content);
  say(`✓ api-snapshots: ${Object.keys(merged.files).length - 2} answer(s) written into the corpus: ${names}`);
  return 0;
}

const isMissing = (e: unknown): boolean => e instanceof Error && (e as NodeJS.ErrnoException).code === "ENOENT";

/**
 * Where `path` really lies: the real path of its nearest existing ancestor (every symbolic link followed, and on a
 * case-insensitive file system the stored spelling), with the part that does not exist yet appended. A link that
 * points nowhere is refused: nothing says where a write through it would land.
 */
function realOf(path: string): string {
  const rest: string[] = [];
  let at = path;
  for (;;) {
    try {
      return join(realpathSync.native(at), ...rest);
    } catch (e) {
      if (!isMissing(e)) throw e;
    }
    if (lstatSync(at, { throwIfNoEntry: false }) !== undefined) throw new Error("the raw directory goes through a link that points nowhere");
    const up = dirname(at);
    if (up === at) return join(at, ...rest);
    rest.unshift(basename(at));
    at = up;
  }
}

/** True when the way from `root` to `target` is empty or does not leave `root`. */
function within(root: string, target: string): boolean {
  const way = relative(root, target);
  return !isAbsolute(way) && way !== ".." && !way.startsWith(`..${sep}`);
}

/** True when `target` or a directory above it holds a `.git` entry: a checkout's directory or a worktree's file. */
function inCheckout(target: string): boolean {
  for (let at = target; ; at = dirname(at)) {
    if (lstatSync(join(at, ".git"), { throwIfNoEntry: false }) !== undefined) return true;
    if (dirname(at) === at) return false;
  }
}

/**
 * The raw directory to write into, resolved: the raw answers may hold what the rules exist to keep out of a public
 * repository, so a directory inside it is refused however it is spelled: relative to `cwd`, through `..`, through
 * a symbolic link, or in another letter case (the comparison is also made without case, which on a case-sensitive
 * file system can only refuse too much). Another clone or worktree of this repository is as public as this one, so
 * a directory inside any git checkout is refused as well. Every later write uses the path returned here, not the
 * one typed.
 */
export function rawDirOf(dir: string, root: string, cwd: string = process.cwd()): string {
  const target = realOf(resolve(cwd, dir));
  const home = realOf(resolve(root));
  if (within(home, target) || within(home.toLowerCase(), target.toLowerCase())) throw new Error("the raw directory must be outside the repository");
  if (inCheckout(target)) throw new Error("the raw directory must be outside every git checkout");
  return target;
}

/** `read`: the paced read into `typed`, which must lie outside the repository. */
async function readInto(typed: string): Promise<number> {
  let dir: string;
  try {
    dir = rawDirOf(typed, fileURLToPath(new URL("../../../", import.meta.url)));
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
    return 2;
  }
  const baseUrl = process.env["VIAFREI_API_URL"] ?? (readJson(CONTRACT) as { servers?: { url?: string }[] }).servers?.[0]?.url;
  if (baseUrl === undefined) {
    fail("no API origin (the contract names no server, VIAFREI_API_URL is unset)");
    return 2;
  }
  const read = await readAll(optionsOf(process.env), { baseUrl, env: process.env, fetchImpl: (url, init) => fetch(url, init), sleep: (ms) => new Promise((r) => setTimeout(r, ms)), now: () => new Date() });
  mkdirSync(dir, { recursive: true });
  for (const [id, body] of Object.entries(read.bodies)) writeFileSync(join(dir, `${id}.json`), JSON.stringify(body));
  const frame = { startedAt: read.startedAt, endedAt: read.endedAt, requests: read.requests, skipped: read.skipped, ...(read.stopped === undefined ? {} : { stopped: read.stopped }) };
  writeFileSync(join(dir, "READ.json"), `${JSON.stringify(frame, null, 2)}\n`);
  const by: Record<string, number> = {};
  for (const e of Object.values(read.requests)) by[e.status] = (by[e.status] ?? 0) + 1;
  say(`api-snapshots: ${Object.keys(read.requests).length} requests, ${read.startedAt} to ${read.endedAt}, by status ${JSON.stringify(by)}`);
  if (read.stopped === undefined) return 0;
  fail(read.stopped);
  return 1;
}

async function main(argv: readonly string[]): Promise<number> {
  const [cmd, dir, names] = argv;
  const most = cmd === "write" ? 3 : 2;
  if ((cmd !== "read" && cmd !== "write") || dir === undefined || argv.length > most) {
    process.stderr.write("usage: api-snapshots-record.ts read <raw dir> | write <raw dir> [<operationId>,<operationId>…]\n");
    return 64;
  }
  return cmd === "write" ? writeCorpus(dir, names) : readInto(dir);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
    process.exitCode = 2;
  }
}
