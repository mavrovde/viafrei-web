import { describe, expect, it } from "vitest";
import { all, classesIn } from "@viafrei/design/testing";
import { EMBEDDED_TILES, errorTile } from "../src/lib/tiles.js";
import { LIMITER_MIN_START_MS } from "../src/api/cache.js";
import { LOCAL_API_URL, MIN_READ_TIMEOUT_MS, readEnv } from "../src/lib/env.js";
import { refreshTarget } from "../src/api/client.js";



describe("fetchTile — one GET, a deadline, and an error tile for everything else", () => {





  it("renders an error tile with no figure and no credit line", () => {
    const html = errorTile("charging", "en");
    expect(all(html, ".tile.is-error").length).toBeGreaterThan(0);
    expect(html).toContain("not readable right now");
    expect([...classesIn(html)].filter((c) => c.startsWith("credit"))).toEqual([]);
    expect(html).not.toMatch(/tile__num num">[0-9]/);
  });

  it("embeds the six moment tiles in page order (the city jams since #520), then the main stations as the station moment's second tile (#519) and fuel as the driving moment's (#423), and the city car parks as the parking moment's (#799) — never transit as a tile", () => {
    expect([...EMBEDDED_TILES]).toEqual(["punctuality", "lifts", "reports", "jams", "lorry", "charging", "station", "fuel", "carparks"]);
  });




});

describe("readEnv — the shell's whole configuration", () => {
  it("defaults to loopback, 2 s and no tag; refuses a bad origin or deadline; knows no database variable", () => {
    expect(readEnv({})).toEqual({ tileTimeoutMs: 2000, placeTimeoutMs: 2000, apiUrl: LOCAL_API_URL, googleTag: undefined, geoipFile: undefined });
    expect(readEnv({ WEB_TILE_TIMEOUT_MS: "500", GOOGLE_TAG: "G-0" })).toEqual({ tileTimeoutMs: 500, placeTimeoutMs: 2000, apiUrl: LOCAL_API_URL, googleTag: "G-0", geoipFile: undefined });
    // the digest's address is no setting any more: a DIGEST_URL left in an environment is not read
    expect(readEnv({ DIGEST_URL: "digest:8791" })).toEqual(readEnv({}));
    expect(() => readEnv({ WEB_TILE_TIMEOUT_MS: "50" })).toThrow(/WEB_TILE_TIMEOUT_MS/);
    // #709: a page's deadline is its own and moves alone; #1166: never above the two-second ceiling.
    expect(readEnv({ WEB_PLACE_TIMEOUT_MS: "2000" })).toMatchObject({ tileTimeoutMs: 2000, placeTimeoutMs: 2000 });
    expect(readEnv({ WEB_PLACE_TIMEOUT_MS: "1500" })).toMatchObject({ tileTimeoutMs: 2000, placeTimeoutMs: 1500 });
    expect(readEnv({ WEB_TILE_TIMEOUT_MS: "900" })).toMatchObject({ tileTimeoutMs: 900, placeTimeoutMs: 2000 });
    for (const bad of ["50", "2001", "8000", "9000", "12000", "2.5", "soon"]) expect(() => readEnv({ WEB_PLACE_TIMEOUT_MS: bad }), bad).toThrow(new RegExp(`^WEB_PLACE_TIMEOUT_MS (must be an integer between \\d+ and \\d+|\\(\\d+\\) must be (above WEB_LIMITER_MIN_START_MS|at most WEB_READ_TIMEOUT_CEILING_MS))`, "u"));
    // a per-read deadline at or below LIMITER_MIN_START_MS would fail every API read the limiter is asked to start: refused at boot
    expect(MIN_READ_TIMEOUT_MS).toBe(LIMITER_MIN_START_MS + 1);
    for (const name of ["WEB_PLACE_TIMEOUT_MS", "WEB_TILE_TIMEOUT_MS"]) {
      for (const bad of ["100", "199", String(LIMITER_MIN_START_MS)]) expect(() => readEnv({ [name]: bad }), `${name}=${bad}`).toThrow(new RegExp(`^${name} (must be an integer between \\d+ and \\d+|\\(\\d+\\) must be (above WEB_LIMITER_MIN_START_MS|at most WEB_READ_TIMEOUT_CEILING_MS))`, "u"));
      expect(readEnv({ [name]: String(LIMITER_MIN_START_MS + 1) })).toMatchObject(name === "WEB_PLACE_TIMEOUT_MS" ? { placeTimeoutMs: LIMITER_MIN_START_MS + 1 } : { tileTimeoutMs: LIMITER_MIN_START_MS + 1 });
    }
    // #1166: a tile's deadline under the same ceiling, refused at startup above it (it was 10 000)
    expect(readEnv({ WEB_TILE_TIMEOUT_MS: "2000" })).toMatchObject({ tileTimeoutMs: 2000 });
    for (const bad of ["2001", "4000", "10000"]) expect(() => readEnv({ WEB_TILE_TIMEOUT_MS: bad }), bad).toThrow(/^WEB_TILE_TIMEOUT_MS \(\d+\) must be at most WEB_READ_TIMEOUT_CEILING_MS \(2000\)/u);
    // the main app's 2.6.60: the fuel refresh is viafrei-api's, with the site's key; the key is checked, never a WebEnv field and never
    // echoed, and the refresh is asked only when both are set (viafrei-web reads the API keyless without one)
    const KEY = "site-key-0123456789abcdef";
    const both = readEnv({ VIAFREI_API_URL: "http://api:8080", VIAFREI_API_KEY: KEY });
    expect(JSON.stringify(both)).not.toContain(KEY);
    expect(refreshTarget(both.apiUrl, { VIAFREI_API_KEY: KEY })).toEqual({ url: "http://api:8080", key: KEY });
    expect(refreshTarget(readEnv({ VIAFREI_API_URL: "http://api:8080" }).apiUrl, {})).toBeUndefined();
    // unset, the site reads the local API origin, and a key goes with it
    expect(refreshTarget(readEnv({}).apiUrl, { VIAFREI_API_KEY: KEY })).toEqual({ url: LOCAL_API_URL, key: KEY });
    for (const bad of ["api:8080", "http://api:8080/v1", "ftp://api"]) expect(() => readEnv({ VIAFREI_API_URL: bad, VIAFREI_API_KEY: KEY })).toThrow(/VIAFREI_API_URL/);
    expect(readEnv({ VIAFREI_API_KEY: KEY }).apiUrl).toBe(LOCAL_API_URL);
    let message = "";
    try {
      readEnv({ VIAFREI_API_URL: "http://api:8080", VIAFREI_API_KEY: "short-key" });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/VIAFREI_API_KEY must be/);
    expect(message).not.toContain("short-key");
    // the main app's 2.6.60: the old MCP process's two origins are read no more
    expect(readEnv({ MCP_INTERNAL_URL: "http://mcp:8788", FUEL_REFRESH_URL: "http://mcp:8788" })).toEqual(readEnv({}));
    const env = readEnv({ DATABASE_URL: "postgresql://x", DIGEST_DATABASE_URL: "postgresql://y" });
    expect(JSON.stringify(env)).not.toContain("postgres");
  });
});

