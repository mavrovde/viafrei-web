/**
 * The site's live example answers (#742, #1190) and the developers page's "try it" call (#992), asked of viafrei-mcp
 * itself: every `EXAMPLES_INTERVAL_MS` one session over the public Streamable HTTP endpoint (`lib/mcp-client.ts`), the
 * questions one after another, each answer projected to the few values its sentence needs
 * (`lib/site-examples-project.ts`) and held in this process. The pages read what is held (`fetchAsks`, `fetchTryIt`);
 * no page request ever waits for the server.
 *
 * The store is a fixed set of keys, one answer each: a new answer replaces the key's previous one, a failed or refused
 * question keeps it (and is logged), and an answer older than `EXAMPLES_MAX_AGE_MS` is not served — the card then
 * shows its error state, never an old answer as live. It starts on the first read (`ensureStarted`), once per process,
 * its timer unref'd, so a process that never shows an example never asks, and a test never asks unless it says so.
 */
import { connectMcp, type McpCallResult, type McpClient } from "./mcp-client.js";
import { logLine } from "./log.js";
import { outsideRequests } from "./outside-requests.js";
import { readMcpUrl, SETTINGS } from "./settings.js";
import { projectSiteExample, siteExampleRefusal, type SiteExampleKey } from "./site-examples-project.js";
import type { AskEntry } from "./ask.js";

export const EXAMPLES_INTERVAL_MS = SETTINGS.examplesIntervalMs;
export const EXAMPLES_FIRST_DELAY_MS = SETTINGS.examplesFirstDelayMs;
export const EXAMPLES_CALL_TIMEOUT_MS = SETTINGS.examplesCallTimeoutMs;
export const EXAMPLES_MAX_AGE_MS = SETTINGS.examplesMaxAgeMs;

/** How the site names itself in the handshake (the server's logs count its sessions by it). */
export const EXAMPLES_CLIENT_NAME = "viafrei-site-examples";
const EXAMPLES_CLIENT_VERSION = "1.0.0";

export type SiteExample = { readonly key: SiteExampleKey; readonly tool: string; readonly args: Readonly<Record<string, unknown>> };

/** The questions, in the order they are asked; the tool names are the public catalogue's. */
export const SITE_EXAMPLES: readonly SiteExample[] = [
  { key: "roads", tool: "check_autobahn_traffic", args: { roads: ["A8"], language: "de" } },
  { key: "lorryPark", tool: "find_parking", args: { road: "A3", kind: "truck", limit: 1, language: "de" } },
  { key: "hydrogen", tool: "find_hydrogen_station", args: { place: "Frankfurt am Main", vehicle: "truck", language: "de" } },
  { key: "weatherLand", tool: "check_weather_warnings", args: { place: "Bayern", language: "de" } },
  { key: "transit", tool: "check_transit_disruption", args: { region: "Nordrhein-Westfalen", language: "de" } },
  { key: "charging", tool: "find_charging_station", args: { place: "Leipzig", min_power_kw: 150, language: "de" } },
  { key: "parking", tool: "find_parking", args: { place: "Münster Hbf", kind: "car_park", only_with_free_spaces: true, language: "de" } },
];

/** The keys whose whole result is kept as the developers page's "try it" call. */
export const TRY_IT_KEYS: ReadonlySet<SiteExampleKey> = new Set<SiteExampleKey>(["charging"]);

/** A whole call as the server answered it: what the "try it" prints. */
export type HeldCall = {
  readonly tool: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly askedAt: string;
  readonly ms: number;
  readonly result: { readonly content: unknown; readonly structuredContent?: unknown; readonly _meta?: unknown };
};

/** What a pass needs from outside: the session's opening and the clock (tests replace both). */
export type ExamplesDeps = { readonly connect: () => Promise<McpClient>; readonly now: () => number };

const asks = new Map<SiteExampleKey, AskEntry>();
const calls = new Map<SiteExampleKey, HeldCall>();
let started = false;
let timer: ReturnType<typeof setTimeout> | null = null;

const defaultDeps = (): ExamplesDeps => {
  const url = readMcpUrl((globalThis as { process?: { env?: Readonly<Record<string, string | undefined>> } }).process?.env ?? {});
  return { connect: () => connectMcp({ url, clientName: EXAMPLES_CLIENT_NAME, clientVersion: EXAMPLES_CLIENT_VERSION, timeoutMs: EXAMPLES_CALL_TIMEOUT_MS }), now: Date.now };
};

const warn = (key: string | null, message: string, extra: { readonly ms?: number; readonly err?: unknown } = {}): void => {
  logLine(40, { kind: "examples", key, ...extra }, message);
};

/** One answer into the store: refused, failed or unreadable keeps the previous answer, and says why. */
function hold(q: SiteExample, r: McpCallResult, askedAt: number, ms: number): void {
  if (r.isError === true) {
    warn(q.key, `example ${q.key}: ${q.tool} answered with an error; the previous answer is kept`, { ms });
    return;
  }
  const why = siteExampleRefusal(q.key, r.structuredContent, r._meta);
  if (why !== null) {
    warn(q.key, `example ${q.key}: ${q.tool} answer refused (${why}); the previous answer is kept`, { ms });
    return;
  }
  const projection = projectSiteExample(q.key, r.structuredContent, r._meta);
  if (projection === null) {
    warn(q.key, `example ${q.key}: ${q.tool} answer unreadable (no sentence in its structured content); the previous answer is kept`, { ms });
  } else {
    asks.set(q.key, { key: q.key, tool: q.tool, askedAt: new Date(askedAt).toISOString(), projection });
  }
  if (TRY_IT_KEYS.has(q.key)) {
    const result = { content: r.content, ...(r.structuredContent === undefined ? {} : { structuredContent: r.structuredContent }), ...(r._meta === undefined ? {} : { _meta: r._meta }) };
    calls.set(q.key, { tool: q.tool, args: q.args, askedAt: new Date(askedAt).toISOString(), ms, result });
  }
}

/** One pass: one session, every question in turn, the session ended. Never throws; every failure is a log line. */
export async function askAll(deps: ExamplesDeps = defaultDeps()): Promise<void> {
  let client: McpClient;
  const opened = deps.now();
  try {
    client = await deps.connect();
  } catch (err) {
    warn(null, "examples: the MCP session could not be opened; every previous answer is kept", { ms: deps.now() - opened, err });
    return;
  }
  try {
    for (const q of SITE_EXAMPLES) {
      const at = deps.now();
      try {
        const r = await client.callTool(q.tool, q.args, EXAMPLES_CALL_TIMEOUT_MS);
        hold(q, r, at, deps.now() - at);
      } catch (err) {
        warn(q.key, `example ${q.key}: ${q.tool} failed; the previous answer is kept`, { ms: deps.now() - at, err });
      }
    }
  } finally {
    try {
      await client.close();
    } catch (err) {
      warn(null, "examples: the MCP session could not be ended; the server ends it at its own time", { err });
    }
  }
}

function schedule(delayMs: number, deps: () => ExamplesDeps): void {
  // started by the first page that shows an example, but the passes are no request's (`outsideRequests`)
  timer = outsideRequests(() => setTimeout(() => {
    void askAll(deps()).finally(() => {
      if (started) schedule(EXAMPLES_INTERVAL_MS, deps);
    });
  }, delayMs));
  timer.unref();
}

/** Starts the passes once per process: the first after `EXAMPLES_FIRST_DELAY_MS`, then every `EXAMPLES_INTERVAL_MS`. */
export function ensureStarted(deps: () => ExamplesDeps = defaultDeps): void {
  if (started) return;
  started = true;
  schedule(EXAMPLES_FIRST_DELAY_MS, deps);
}

const young = (askedAt: string, now: number): boolean => now - Date.parse(askedAt) <= EXAMPLES_MAX_AGE_MS;

/** The answers held and young enough at `now`. */
export function heldAsks(now: number): readonly AskEntry[] {
  return [...asks.values()].filter((e) => young(e.askedAt, now));
}

/** The "try it" call of `key`, if held and young enough at `now`. */
export function heldCall(key: SiteExampleKey, now: number): HeldCall | null {
  const c = calls.get(key);
  return c !== undefined && young(c.askedAt, now) ? c : null;
}

/** Tests only: the store empty and stopped. */
export function resetSiteExamples(): void {
  asks.clear();
  calls.clear();
  started = false;
  if (timer !== null) clearTimeout(timer);
  timer = null;
}
