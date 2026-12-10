/**
 * #992: the developers and business pages as rendered — Astro's container over loopback stand-ins only (no database,
 * no public server, no provider): viafrei-api is the API mock (`api-mock-server.ts`, the site's one data source since
 * owner 2026-12-10), and the live examples are what the site's own example store holds after one pass over the MCP
 * stub (`mcp-stub.ts`: viafrei-mcp's Streamable HTTP, answering `fixtures/site-examples-mcp.json`). Each render fills
 * the store of the pages' own module instance afresh, so one harness renders the held, the dead and the stale states;
 * `VIAFREI_API_URL` (and the old `DIGEST_URL`, which no page reads any more) are read at render time (`readEnv()`), so
 * a render may point the API elsewhere. Not a test file: the helper the `*-992.test.ts` files share.
 */
import { createServer as createHttp } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { all, text, type El } from "@viafrei/design/testing";
import { ATTRIBUTION } from "@viafrei/ingest";
import { startRealDigest } from "../e2e/real-digest.js";
import type { Lang } from "../src/site/pages.js";
import { RELEASE_A, exampleOf, snapshotOf, withAddedFields, type MockReply } from "./api-mock.js";
import { startApiMockServer } from "./api-mock-server.js";
import { startMcpStub, stubDeps } from "./mcp-stub.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const DEVELOPERS = "/src/pages/[lang]/developers.astro";
export const BUSINESS = "/src/pages/[lang]/business.astro";
export const HOME = "/src/pages/[lang]/index.astro";

type Attr = Record<string, unknown> & { family: string; text: string };
type Freshness = Record<string, unknown> & { family: string; dataAsOf: string; ageS: number; stale: boolean; lastCheckedAt?: string };
type Envelope = { data: Record<string, unknown>; meta: Record<string, unknown> & { attribution: Attr[]; freshness?: Freshness[] } };

/** How old every recorded source reads in the harness's answers: the 24 h rule judges a fresh page, as the digest fixture's did. */
const FRESH_AGE_S = 120;

/** An answer's freshness reset to `FRESH_AGE_S`, as the old asks stub reset its answers' ages; the recorded rows are unchanged. */
function freshened(env: Envelope): Envelope {
  const at = new Date(Date.now() - FRESH_AGE_S * 1000).toISOString();
  for (const f of env.meta.freshness ?? []) Object.assign(f, { dataAsOf: at, lastCheckedAt: at, ageS: FRESH_AGE_S, stale: false });
  return env;
}

/** GET /v1/germany as recorded, with the contract's later fields (`api-unrecorded.json`) and its ages reset. */
export function nationalAnswer(): Envelope {
  const s = snapshotOf<Envelope>("getNationalSummary");
  if (s === undefined) throw new Error("no recorded getNationalSummary");
  return freshened(withAddedFields("getNationalSummary", s));
}

/** GET /v1/motorways as recorded, with the contract's later fields and its ages reset. */
function motorwaysAnswer(): Envelope {
  const s = snapshotOf<Envelope>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  return freshened(withAddedFields("listMotorways", s));
}

/**
 * The answer's credit lines for `families`: each one it lacks added, SYNTHETIC (the shape of its first line, the
 * family's id as its text, the register's page for that id as its `sourceUrl`), each one fresh; `null` removes the lines of `drop` instead (an answer that names a source
 * it carries no credit line for).
 */
function credited(env: Envelope, families: readonly string[] | null, drop: readonly string[]): Envelope {
  if (families === null) {
    env.meta.attribution = env.meta.attribution.filter((a) => !drop.includes(a.family));
    return env;
  }
  const at = new Date(Date.now() - FRESH_AGE_S * 1000).toISOString();
  for (const f of families) {
    // the page the register names for it, as the API states it for a family it credits (none for an id it does not hold)
    const sourceUrl = Object.hasOwn(ATTRIBUTION, f) ? (ATTRIBUTION[f as keyof typeof ATTRIBUTION] as { url?: string }).url ?? null : null;
    if (!env.meta.attribution.some((a) => a.family === f)) env.meta.attribution.push({ ...structuredClone(env.meta.attribution[0]!), family: f, text: `SYNTHETIC credit line of ${f}`, sourceUrl });
    if (env.meta.freshness !== undefined && !env.meta.freshness.some((x) => x.family === f)) env.meta.freshness.push({ family: f, dataAsOf: at, lastCheckedAt: at, ageS: FRESH_AGE_S, staleAfterS: 259_200, stale: false });
  }
  return env;
}

/** Rows whose `sourceFamily` is replaced, in turn, by `families` (kept when `families` is null). */
const refamily = (rows: unknown, families: readonly string[] | null): readonly string[] => {
  const list = Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  const was = [...new Set(list.map((r) => String(r["sourceFamily"])))];
  if (families !== null && families.length > 0) list.forEach((r, i) => (r["sourceFamily"] = families[i % families.length]));
  return was;
};

/** What a test may make a tile or a fact credit through the API (#1190): the charging tile and fact, the station tile, the roads fact. */
export type ApiCredits = { readonly charging?: readonly string[] | null; readonly station?: readonly string[] | null; readonly roads?: readonly string[] | null };

/**
 * The API's answers with the named parts crediting `families` instead (null: crediting a source the answer carries no
 * line for); `emptyRoads`: every motorway counts no situation, so the roads fact has no figure (an empty fact).
 */
export function creditingAnswers(credits: ApiCredits, emptyRoads = false): Readonly<Record<string, (url: URL) => MockReply>> {
  const ok = (body: unknown): MockReply => ({ status: 200, body });
  return {
    getNationalSummary: () => {
      const env = nationalAnswer();
      if (credits.charging === undefined) return ok(env);
      const was = refamily(env.data["charging"], credits.charging);
      return ok(credited(env, credits.charging, was));
    },
    getGermanyNow: () => {
      const env = exampleOf<Envelope>("getGermanyNow");
      if (credits.station === undefined) return ok(env);
      const station = (env.data["topics"] as Record<string, { sources: string[] }>)["station"]!;
      const was = [...station.sources];
      if (credits.station !== null) station.sources = [...credits.station];
      return ok(credited(env, credits.station, was));
    },
    listMotorways: () => {
      const env = motorwaysAnswer();
      if (emptyRoads) for (const r of env.data as unknown as Record<string, unknown>[]) r["situations"] = 0;
      if (credits.roads === undefined) return ok(env);
      const was = refamily(env.data, credits.roads);
      return ok(credited(env, credits.roads, was));
    },
  };
}

export type Pages = {
  /**
   * The page in `lang`. `env.mcp`: the MCP origin the example store's pass asks before this render (default: the
   * fixture stub, four minutes old; null: no pass, nothing held). `env.api`: the API origin this render reads
   * (default: the API mock of the run). `env.digest`: the old digest origin, which no page reads any more.
   */
  render(file: string, lang: Lang, env?: { readonly mcp?: string | null; readonly api?: string; readonly digest?: string }): Promise<string>;
  /** The default MCP stub's endpoint. */
  readonly asksUrl: string;
  /** An MCP stub whose answers (and so the held call and answers) are `minutes` old. */
  staleAsks(minutes: number): Promise<string>;
  /** An MCP stub whose answers for these keys credit these sources instead (#1190). */
  crediting(sources: Readonly<Record<string, readonly string[]>>): Promise<string>;
  /** An API mock (Release A, every field) with these operations answered by the test, on loopback. */
  apiWith(respond: Readonly<Record<string, (url: URL) => MockReply>>): Promise<string>;
  /** An origin that answers nothing: it holds its port for the run and resets every connection, so every read fails at once. */
  readonly deadUrl: string;
  /** The fixture digest's own origin (the pinned digest's renderer). */
  readonly digestUrl: string;
  /** The API mock's origin every render reads unless it names another. */
  readonly apiUrl: string;
  /** A module as the rendered pages hold it (their own instance, e.g. to clear a process store between renders). */
  load(file: string): Promise<Record<string, unknown>>;
  close(): Promise<void>;
};

type Store = { askAll(deps: ReturnType<typeof stubDeps>): Promise<void>; ensureStarted(deps: () => ReturnType<typeof stubDeps>): void; resetSiteExamples(): void };

export async function startPages(): Promise<Pages> {
  const digest = await startRealDigest();
  const mcp = await startMcpStub();
  // the API mock, its national and motorway answers fresh (`nationalAnswer`); every other operation as `api-mock.ts` answers it
  const api = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: creditingAnswers({}) });
  const ages = new Map<string, number>([[mcp.url, mcp.ageMinutes]]);
  const extra: { close(): Promise<void> }[] = [];
  // The dead origin keeps its port for the whole run and resets every connection: a port closed at once could be taken
  // by another listener of the parallel run (main CI 2026-12-09: the "dead" digest answered, two tests red).
  const probe = createHttp();
  probe.on("connection", (socket) => socket.destroy());
  await new Promise<void>((r) => probe.listen(0, "127.0.0.1", () => r()));
  const deadUrl = `http://127.0.0.1:${String((probe.address() as AddressInfo).port)}`;
  extra.push({ close: () => new Promise<void>((r) => probe.close(() => r())) });
  const saved = { DIGEST_URL: process.env["DIGEST_URL"], VIAFREI_API_URL: process.env["VIAFREI_API_URL"] };
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  const vite: ViteDevServer = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  const container = await AstroContainer.create();
  for (const f of [DEVELOPERS, BUSINESS, HOME]) await vite.ssrLoadModule(f);
  const set = (k: "DIGEST_URL" | "VIAFREI_API_URL", v: string | undefined): void => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  };
  const store = async (): Promise<Store> => (await vite.ssrLoadModule("/src/lib/site-examples.ts")) as unknown as Store;
  return {
    asksUrl: mcp.url,
    deadUrl,
    digestUrl: digest.url,
    apiUrl: api.url,
    load: (file) => vite.ssrLoadModule(file),
    async render(file, lang, env = {}) {
      // the example store the pages hold: emptied, then one pass over `env.mcp` (none for null), its clock set back by
      // the stub's age; the store's own timer is started on the same origin, so it never asks the public server
      const s = await store();
      s.resetSiteExamples();
      const origin = env.mcp === null ? deadUrl : (env.mcp ?? mcp.url);
      const deps = stubDeps(origin, ages.get(origin) ?? 0);
      if (env.mcp !== null) await s.askAll(deps);
      s.ensureStarted(() => deps);
      set("DIGEST_URL", env.digest ?? digest.url);
      // the API this render reads: `env.api`, else the harness's own, unless the caller set its own (home-parity.test.ts)
      const before = process.env["VIAFREI_API_URL"];
      const chosen = env.api ?? (before === saved.VIAFREI_API_URL ? api.url : before);
      set("VIAFREI_API_URL", chosen);
      try {
        const mod = (await vite.ssrLoadModule(file)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
        const page = file === DEVELOPERS ? "developers" : file === HOME ? "" : "business";
        return await container.renderToString(mod.default, {
          params: { lang },
          request: new Request(`https://viafrei.de/${lang}/${page}`, { headers: { "accept-language": lang, "user-agent": "Mozilla/5.0" } }),
          locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
        });
      } finally {
        set("VIAFREI_API_URL", before);
      }
    },
    async staleAsks(minutes) {
      const s = await startMcpStub(minutes);
      extra.push(s);
      ages.set(s.url, minutes);
      return s.url;
    },
    async crediting(sources) {
      const s = await startMcpStub(4, sources);
      extra.push(s);
      ages.set(s.url, s.ageMinutes);
      return s.url;
    },
    async apiWith(respond) {
      const s = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond });
      extra.push(s);
      return s.url;
    },
    async close() {
      (await store()).resetSiteExamples();
      await vite.close();
      await digest.close();
      await mcp.close();
      await api.close();
      for (const s of extra) await s.close();
      set("DIGEST_URL", saved.DIGEST_URL);
      set("VIAFREI_API_URL", saved.VIAFREI_API_URL);
    },
  };
}

const DAY_MS = 24 * 3_600_000;
/** The digest's own age line (`· vor 13,7 h`, `· 3 min ago`): minutes or hours, the only units a live figure carries. */
const AGE = /(\d+(?:[.,]\d+)?)\s*(min|h)\b/u;

/**
 * Every example on a page — an `[data-example]` region, the try-it's response, a live answer — with the age it
 * states: a `time[datetime]` against `now`, or the digest's age line. An example that states no age, or one the
 * reader cannot read, is reported with `ms: null`; the 24 h rule is judged on the list.
 */
export function exampleAges(html: string, now: Date): readonly { readonly where: string; readonly ms: number | null }[] {
  const out: { where: string; ms: number | null }[] = [];
  const regions: readonly (readonly [string, readonly El[]])[] = [
    ["[data-example]", all(html, "[data-example]")],
    [".try__response", all(html, ".try__response[data-try]")],
    [".qa-answer", all(html, ".qa-answer")],
  ];
  for (const [where, els] of regions) {
    for (const el of els) {
      const times = all(el, "time[datetime]").map((t) => now.getTime() - Date.parse(t.attrs.datetime ?? ""));
      const lines = all(el, ".age__time").map((a) => {
        const m = AGE.exec(text(a));
        return m === null ? Number.NaN : Number(m[1]!.replace(",", ".")) * (m[2] === "h" ? 3_600_000 : 60_000);
      });
      const ages = [...times, ...lines];
      // the try-it's error state is no example: it says that none is held
      if (el.attrs["data-try"] === "error") continue;
      if (ages.length === 0) out.push({ where, ms: null });
      for (const ms of ages) out.push({ where, ms: Number.isNaN(ms) ? null : ms });
    }
  }
  return out;
}

/** The examples older than a day, or whose age cannot be read. */
export const tooOld = (ages: readonly { readonly where: string; readonly ms: number | null }[]): readonly string[] =>
  ages.filter((a) => a.ms === null || a.ms > DAY_MS || a.ms < -5 * 60_000).map((a) => `${a.where}: ${a.ms === null ? "no age" : `${String(Math.round(a.ms / 60_000))} min`}`);
