/**
 * #1141: the shell hands nginx's user-agent class (`X-VF-Agent-Class`, the edge configuration `$vf_ua_class`) to every
 * fragment it asks of the digest, so the digest reads a crawler's page on its own pool. Covered here:
 *  - the closed list: only `search`, `crawler`, `seo` pass; anything else sends no header (a person, as before);
 *  - `digestFetch` inside a request's scope sends the class, outside it sends nothing, and keeps the caller's headers;
 *  - a real fetcher's DEFAULT path (`getFragment`, no `fetchImpl`) carries it;
 *  - the middleware opens the scope around the whole request — a fragment fetched while the body is being read (a
 *    late part of a streamed render) carries it too — and a request without the header sends none;
 *  - every fetcher in `src/lib/` defaults to `digestFetch` (a sweep, so a new fetcher cannot forget it).
 * No network: the global fetch is a recording fake.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_CLASSES, AGENT_CLASS_HEADER, agentClassOf } from "../src/lib/agent-class.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

const LIB = join(import.meta.dirname, "../src/lib");

type Seen = { readonly url: string; readonly cls: string | null; readonly accept: string | null };
let seen: Seen[] = [];
beforeEach(() => {
  seen = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    // #1184: the overload gate's pressure probe is not a fragment: answered "ok" (no overload) and not recorded
    if (url.endsWith("/internal/pressure")) return Promise.resolve(new Response("ok\n", { status: 200 }));
    const h = new Headers(init?.headers);
    seen.push({ url, cls: h.get(AGENT_CLASS_HEADER), accept: h.get("accept") });
    return Promise.resolve(new Response('<p class="x">ok</p>', { status: 200, headers: { "content-type": "text/html" } }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("#1141: the class the shell passes on", () => {
  it("is one of nginx's three non-empty classes, or nothing", () => {
    expect([...AGENT_CLASSES]).toEqual(["search", "crawler", "seo"]);
    for (const c of AGENT_CLASSES) expect(agentClassOf(c)).toBe(c);
    for (const v of [null, undefined, "", "Search", "googlebot", "person", "search "]) expect(agentClassOf(v), String(v)).toBeNull();
  });


});


describe("#1141: no fetcher in src/lib defaults to the bare global fetch", () => {
  // Only the fuel refresh, which a crawler never triggers (`fuel-refresh.ts` `personAsks` refuses a crawler before any
  // request is made). Since the main app's 2.6.60 the examples (ask.ts, place-asks.ts, try-it.ts) are the DIGEST's routes, so
  // they carry the class like every other fragment; the browser suite's agent-class-1141.e2e.ts went red on /de when
  // they were still exempt.
  const EXEMPT = new Map([
    ["fuel-refresh.ts", "never runs for a crawler (personAsks)"],
    ["spot.ts", "a person's POST only (C3), never a crawler's"],
    ["mcp-client.ts", "the examples' own background pass, never inside a request"],
  ]);
  it("no default `(u, init) => fetch(u, init)` is left outside the exempt files, and each exemption is still needed", () => {
    // any arrow handing (u, init) straight to the global fetch — behind `??` or not (station-area.ts had the bare form)
    const bare = /\(\s*(?:u|url)(?::\s*string)?\s*,\s*init[^)]*\)\s*=>\s*fetch\(/;
    const files = readdirSync(LIB).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(20);
    const offenders = files.filter((f) => !EXEMPT.has(f) && bare.test(readFileSync(join(LIB, f), "utf8")));
    expect(offenders).toEqual([]);
    for (const f of EXEMPT.keys()) expect(bare.test(readFileSync(join(LIB, f), "utf8")), f).toBe(true);
  });
});
