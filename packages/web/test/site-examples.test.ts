/**
 * The site's own example store (`lib/site-examples.ts`) and its MCP client (`lib/mcp-client.ts`): a pass over a fake
 * session, what is held and for how long, what keeps the previous answer, what is refused; the client's handshake,
 * its JSON and event-stream answers, its session header and its DELETE, all against a fake fetch. Nothing leaves the
 * process.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fetchAsks } from "../src/lib/ask.js";
import { setLogSink } from "../src/lib/log.js";
import { connectMcp, MCP_PROTOCOL_VERSION, sseMessages, type McpCallResult, type McpClient, type McpFetch } from "../src/lib/mcp-client.js";
import { DEFAULT_MCP_URL, readMcpUrl } from "../src/lib/settings.js";
import { askAll, EXAMPLES_MAX_AGE_MS, heldAsks, heldCall, resetSiteExamples, SITE_EXAMPLES, type ExamplesDeps } from "../src/lib/site-examples.js";
import { projectSiteExample } from "../src/lib/site-examples-project.js";
import { fetchTryIt } from "../src/lib/try-it.js";

const T0 = Date.parse("2026-12-10T08:00:00Z");
const AS_OF = "2026-12-10T07:58:00Z";

const ROADS: McpCallResult = {
  content: [{ type: "text", text: "A8: kein Stau." }],
  structuredContent: { asOf: AS_OF, byRoad: [{ road: "A8", counts: { jams: 0, closures: 5, roadworks: 74 } }], events: [] },
  _meta: { attribution: "Verkehrsdaten: Autobahn GmbH des Bundes (https://verkehr.autobahn.de)", sources: ["autobahn"] },
};
const CHARGING: McpCallResult = {
  content: [{ type: "text", text: "Leipzig: 2 von 3 Ladepunkten frei." }],
  structuredContent: {
    asOf: AS_OF,
    place: "Leipzig",
    sites: [{ address: { street: "Hauptstraße", houseNumber: "1", city: "Leipzig" }, maxPowerKw: 150, distanceM: 1240, operator: "Beispiel", status: { free: 2, occupied: 1, total: 3, observedAt: AS_OF, stale: false } }],
  },
  _meta: { attribution: "Ladepunkte: Eco-Movement via Mobilithek, CC BY 4.0, bearbeitet", sources: ["eco_movement"] },
};
const WEATHER: McpCallResult = {
  content: [{ type: "text", text: "Bayern: keine Warnung." }],
  structuredContent: { asOf: AS_OF, place: "Bayern", available: true, lookaheadHours: 24, warnings: [] },
  _meta: { attribution: "Quelle: Deutscher Wetterdienst", sources: ["dwd", "dwd_road", "bkg_gvisys"] },
};

type Answer = McpCallResult | Error;
/** A fake session: each tool name answers as given (an Error is a failed call); records the calls and the close. */
function fakeDeps(answers: Readonly<Record<string, Answer>>, now = (): number => T0): ExamplesDeps & { readonly asked: string[]; closed: number } {
  const asked: string[] = [];
  const state = { asked, closed: 0 };
  const client: McpClient = {
    callTool: (name) => {
      asked.push(name);
      const a = answers[name];
      if (a === undefined) return Promise.reject(new Error(`no answer for ${name}`));
      return a instanceof Error ? Promise.reject(a) : Promise.resolve(a);
    },
    close: () => {
      state.closed += 1;
      return Promise.resolve();
    },
  };
  return Object.assign(state, { connect: () => Promise.resolve(client), now });
}

let lines: string[] = [];
let restoreSink: () => void = () => undefined;
beforeEach(() => {
  lines = [];
  restoreSink = setLogSink((l) => lines.push(l));
});
afterEach(() => {
  restoreSink();
  resetSiteExamples();
});

describe("askAll — one session, every question in turn", () => {
  it("asks the seven questions in order, ends the session, and holds what projects", async () => {
    const deps = fakeDeps({ check_autobahn_traffic: ROADS, find_charging_station: CHARGING, check_weather_warnings: WEATHER });
    await askAll(deps);
    expect(deps.asked).toEqual(SITE_EXAMPLES.map((q) => q.tool));
    expect(deps.closed).toBe(1);
    const held = new Map(heldAsks(T0).map((e) => [e.key, e]));
    expect([...held.keys()].sort()).toEqual(["charging", "roads", "weatherLand"]);
    expect(held.get("roads")?.projection).toMatchObject({ variant: "clear", values: { jams: 0, closures: 5, works: 74 }, names: { road: "A8" }, sources: ["autobahn"] });
    expect(held.get("charging")?.projection).toMatchObject({ variant: "live", values: { kw: 150, km: 1.2, free: 2, total: 3 }, names: { place: "Leipzig", address: "Hauptstraße 1, Leipzig", operator: "Beispiel" } });
    // the unanswered questions are each a warning line, never silence
    expect(lines.filter((l) => l.includes('"kind":"examples"')).length).toBe(4);
  });

  it("credits a weather summary by the register's summary lines and drops the road-weather source", async () => {
    await askAll(fakeDeps({ check_weather_warnings: WEATHER }));
    const p = heldAsks(T0).find((e) => e.key === "weatherLand")?.projection;
    expect(p?.summarised).toBe(true);
    expect(p?.sources).toEqual(["dwd", "bkg_gvisys"]);
    expect(p?.attribution).toContain("Datenbasis: Deutscher Wetterdienst, zusammengefasst");
  });

  it("a failed call, an error result and a refused answer each keep the previous answer, and are logged", async () => {
    await askAll(fakeDeps({ check_autobahn_traffic: ROADS }));
    const first = heldAsks(T0).find((e) => e.key === "roads");
    expect(first).toBeDefined();
    for (const bad of [
      new Error("socket hang up"),
      { isError: true, content: [{ type: "text", text: "Fehler" }] },
      { ...ROADS, _meta: { ...(ROADS._meta as object), purposeNote: "Nur für die eigene Anfrage." } },
      { ...ROADS, _meta: { attribution: "x", sources: ["tankerkoenig"] } },
      { ...ROADS, structuredContent: { asOf: AS_OF } },
    ] as Answer[]) {
      lines = [];
      await askAll(fakeDeps({ check_autobahn_traffic: bad }, () => T0 + 60_000));
      expect(heldAsks(T0 + 60_000).find((e) => e.key === "roads")).toEqual(first);
      expect(lines.some((l) => l.includes('"key":"roads"') && l.includes("previous answer is kept"))).toBe(true);
    }
  });

  it("a session that cannot be opened keeps every answer and says so", async () => {
    await askAll(fakeDeps({ check_autobahn_traffic: ROADS }));
    lines = [];
    await askAll({ connect: () => Promise.reject(new Error("ECONNREFUSED")), now: () => T0 });
    expect(heldAsks(T0)).toHaveLength(1);
    expect(lines.some((l) => l.includes("could not be opened"))).toBe(true);
  });

  it("serves an answer only while it is younger than the max age", async () => {
    await askAll(fakeDeps({ check_autobahn_traffic: ROADS }));
    expect(heldAsks(T0 + EXAMPLES_MAX_AGE_MS)).toHaveLength(1);
    expect(heldAsks(T0 + EXAMPLES_MAX_AGE_MS + 1)).toHaveLength(0);
  });
});

describe("the pages' reads", () => {
  it("fetchAsks reads the held answers through parseAsk; none held is the empty set", async () => {
    expect((await fetchAsks({ now: new Date(T0) })).size).toBe(0);
    await askAll(fakeDeps({ check_autobahn_traffic: ROADS, find_charging_station: CHARGING }));
    const set = await fetchAsks({ now: new Date(T0) });
    expect([...set.keys()].sort()).toEqual(["charging", "roads"]);
    expect(set.get("roads")?.askedAt).toBe(new Date(T0).toISOString());
  });

  it("fetchTryIt prints the charging call as the server answered it, and nothing once it is too old", async () => {
    expect(await fetchTryIt({ now: new Date(T0) })).toBeNull();
    await askAll(fakeDeps({ find_charging_station: CHARGING }));
    const call = await fetchTryIt({ now: new Date(T0) });
    expect(call).toEqual({ tool: "find_charging_station", args: SITE_EXAMPLES.find((q) => q.key === "charging")!.args, askedAt: new Date(T0).toISOString(), result: { content: CHARGING.content, structuredContent: CHARGING.structuredContent, _meta: CHARGING._meta } });
    expect(heldCall("charging", T0 + EXAMPLES_MAX_AGE_MS + 1)).toBeNull();
    expect(await fetchTryIt({ now: new Date(T0 + EXAMPLES_MAX_AGE_MS + 1) })).toBeNull();
  });
});

describe("projectSiteExample — refusals fail closed", () => {
  it("a lorry park answer without the register's ids, or behind terms, is no answer", () => {
    const s = { asOf: AS_OF, road: "A3", facilitiesInScope: 10, withoutOccupancy: 9 };
    expect(projectSiteExample("lorryPark", s, { attribution: "x", sources: ["lkw_parken"] })).toBeNull();
    expect(projectSiteExample("lorryPark", s, { attribution: "x", registerSources: ["lkw_parken"] })).toMatchObject({ variant: "listed", values: { total: 10, live: 1 } });
    expect(projectSiteExample("lorryPark", { ...s, facilities: [{ termsRequired: true }] }, { attribution: "x", registerSources: ["lkw_parken"] })).toBeNull();
    expect(projectSiteExample("parking", { asOf: AS_OF, place: "Münster", conditionNote: "SID" }, { attribution: "x", sources: ["park_city"] })).toBeNull();
  });
});

describe("mcp-client — Streamable HTTP over a fake fetch", () => {
  type Seen = { method: string; headers: Headers; body: unknown };
  function server(answer: (body: Record<string, unknown>) => Response): { f: McpFetch; seen: Seen[] } {
    const seen: Seen[] = [];
    const f: McpFetch = (_url, init) => {
      const body = typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      seen.push({ method: init.method ?? "GET", headers: new Headers(init.headers), body });
      if (init.method === "DELETE") return Promise.resolve(new Response(null, { status: 200 }));
      if (body?.["method"] === "notifications/initialized") return Promise.resolve(new Response(null, { status: 202 }));
      return Promise.resolve(answer(body ?? {}));
    };
    return { f, seen };
  }
  const json = (v: unknown, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json", ...headers } });
  const sse = (v: unknown): Response => new Response(`event: message\ndata: ${JSON.stringify(v)}\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } });

  it("initializes, sends the notice, calls with the session id, and DELETEs the session on close", async () => {
    const { f, seen } = server((b) =>
      b["method"] === "initialize"
        ? json({ jsonrpc: "2.0", id: b["id"], result: { protocolVersion: "2025-03-26", capabilities: {}, serverInfo: { name: "s", version: "1" } } }, { "mcp-session-id": "abc123" })
        : sse({ jsonrpc: "2.0", id: b["id"], result: { content: [{ type: "text", text: "ok" }], structuredContent: { n: 1 } } }),
    );
    const c = await connectMcp({ url: "https://mcp.example/mcp", clientName: "t", clientVersion: "1", timeoutMs: 1000, fetchImpl: f });
    const r = await c.callTool("find_parking", { place: "X" }, 1000);
    expect(r.structuredContent).toEqual({ n: 1 });
    await c.close();
    expect(seen.map((s) => s.method)).toEqual(["POST", "POST", "POST", "DELETE"]);
    expect(seen[0]!.body).toMatchObject({ method: "initialize", params: { protocolVersion: MCP_PROTOCOL_VERSION, clientInfo: { name: "t", version: "1" } } });
    expect(seen[0]!.headers.get("mcp-session-id")).toBeNull();
    expect(seen[0]!.headers.get("accept")).toBe("application/json, text/event-stream");
    expect(seen[1]!.body).toEqual({ jsonrpc: "2.0", method: "notifications/initialized" });
    for (const s of seen.slice(1)) {
      expect(s.headers.get("mcp-session-id")).toBe("abc123");
      expect(s.headers.get("mcp-protocol-version")).toBe("2025-03-26");
    }
    expect(seen[2]!.body).toMatchObject({ method: "tools/call", params: { name: "find_parking", arguments: { place: "X" } } });
  });

  it("a JSON-RPC error, a non-200 and a missing answer are each a throw", async () => {
    const init = (b: Record<string, unknown>): Response => json({ jsonrpc: "2.0", id: b["id"], result: { protocolVersion: MCP_PROTOCOL_VERSION } });
    for (const call of [
      (b: Record<string, unknown>) => json({ jsonrpc: "2.0", id: b["id"], error: { code: -32602, message: "bad" } }),
      () => new Response("nope", { status: 503 }),
      () => sse({ jsonrpc: "2.0", method: "notifications/progress", params: {} }),
    ]) {
      const { f } = server((b) => (b["method"] === "initialize" ? init(b) : call(b)));
      const c = await connectMcp({ url: "https://mcp.example/mcp", clientName: "t", clientVersion: "1", timeoutMs: 1000, fetchImpl: f });
      await expect(c.callTool("x_y", {}, 1000)).rejects.toThrow(/MCP request 2/u);
      // no session id was given, so closing sends nothing
      await c.close();
    }
  });

  it("a server that does not answer within the deadline is a throw", async () => {
    const f: McpFetch = (_u, init) => new Promise((_r, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    await expect(connectMcp({ url: "https://mcp.example/mcp", clientName: "t", clientVersion: "1", timeoutMs: 20, fetchImpl: f })).rejects.toThrow("aborted");
  });

  it("reads several events, multi-line data and skips what is not JSON", () => {
    expect(sseMessages("data: {\"a\":1}\r\n\r\n: comment\n\ndata: not json\n\ndata: {\"b\":\ndata: 2}\n\n")).toEqual([{ a: 1 }, { b: 2 }]);
  });
});

describe("WEB_MCP_URL", () => {
  it("defaults to the public endpoint and refuses what is no plain http(s) URL", () => {
    expect(readMcpUrl({})).toBe(DEFAULT_MCP_URL);
    expect(readMcpUrl({ WEB_MCP_URL: "http://mcp:8788/mcp" })).toBe("http://mcp:8788/mcp");
    for (const bad of ["ftp://x/mcp", "not a url", "https://u:p@x/mcp", "https://x/mcp?k=1"]) expect(() => readMcpUrl({ WEB_MCP_URL: bad })).toThrow(/WEB_MCP_URL/u);
  });
});
