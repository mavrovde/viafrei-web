/**
 * The server's rung of the location at its edges: how an address is read, which copy of the GeoIP file answers and that
 * none is left open, and what the home shows when the address's own choice or the guessed place's cards do not come.
 */
import { closeSync, mkdtempSync, openSync, renameSync, rmSync, writeFileSync } from "node:fs";
import type * as nodeFs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiCache, type ApiCache } from "../src/api/cache.js";
import { GEOIP_RECHECK_MS, openGeoIp, parseIp, type GeoIp } from "../src/location/geoip.js";
import { isAddressableKey, isPickKey, serverRung } from "../src/location/ladder.js";
import { homePlace } from "../src/location/server.js";
import { API_BASE, snapshotOf } from "./api-mock.js";
import { placeApi } from "./place-api-fake.js";

vi.mock("node:fs", async (original) => {
  const fs = await original<typeof nodeFs>();
  return { ...fs, openSync: vi.fn(fs.openSync), closeSync: vi.fn(fs.closeSync) };
});

const dir = mkdtempSync(join(tmpdir(), "vf-rung-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let files = 0;

/** A GeoIP file in which each given IPv6 address alone is a German one, at latitude 1, 2, …. */
function geoFile(addresses: readonly string[], path = join(dir, `${String(++files)}.vfgeo`)): string {
  const head = Buffer.alloc(32);
  head.write("VFGEO1\n\0", 0, "latin1");
  head.writeUInt32BE(addresses.length, 12);
  head.writeUInt32BE(addresses.length, 16);
  const ranges = addresses.map((ip, i) => {
    const { v6 } = parseIp(ip) as { v6: Buffer };
    const point = Buffer.alloc(4);
    point.writeUInt32BE(i);
    return Buffer.concat([v6, v6, point]);
  });
  const points = addresses.map((_, i) => {
    const b = Buffer.alloc(6);
    b.write("DE", 0, "latin1");
    b.writeInt16BE((i + 1) * 100, 2);
    return b;
  });
  writeFileSync(path, Buffer.concat([head, ...ranges, ...points]));
  return path;
}

describe("how an address is read", () => {
  const hex = (ip: string): string | null => {
    const read = parseIp(ip);
    return read !== null && "v6" in read ? read.v6.toString("hex") : null;
  };

  it("every spelling of an IPv6 address is its sixteen bytes", () => {
    const whole = "20010db8000000000000000000000001";
    for (const ip of ["2001:db8::1", "2001:DB8:0:0:0:0:0:1", "2001:0db8:0000::0001", "2001:db8::0.0.0.1", "[2001:db8::1]", "2001:db8::1%eth0"]) expect(hex(ip), ip).toBe(whole);
    expect([hex("::"), hex("::1"), hex("2001:db8::"), hex("1:2:3:4:5:6:7:8")]).toEqual(["0".repeat(32), `${"0".repeat(31)}1`, `20010db8${"0".repeat(24)}`, "00010002000300040005000600070008"]);
    expect(hex("64:ff9b::192.0.2.33")).toBe(`0064ff9b${"0".repeat(16)}c0000221`);
  });

  it("an IPv4 address written as an IPv6 one is the IPv4 address, in either spelling", () => {
    const plain = parseIp("192.0.2.1");
    expect(plain).toEqual({ v4: 0xc0_00_02_01 });
    for (const ip of ["::ffff:192.0.2.1", "::FFFF:c000:201", "0:0:0:0:0:ffff:c000:0201"]) expect(parseIp(ip), ip).toEqual(plain);
    // the same four bytes behind another prefix are no IPv4 address
    expect(hex("::fffe:c000:201")).not.toBeNull();
  });
});

describe("the GeoIP file's handle", () => {
  /** How many of the handles opened since `beforeEach` were given back. */
  const handles = (): readonly [opened: number, closed: number] => [vi.mocked(openSync).mock.results.filter((r) => r.type === "return").length, vi.mocked(closeSync).mock.calls.length];
  beforeEach(() => {
    vi.mocked(openSync).mockClear();
    vi.mocked(closeSync).mockClear();
  });

  it("a file with one range answers its address and no other", () => {
    const geo = openGeoIp(geoFile(["2001:db8::1"])) as GeoIp;
    expect([geo.lookup("2001:db8::1")?.lat, geo.lookup("2001:db8::"), geo.lookup("2001:db8::2")]).toEqual([1, null, null]);
    geo.close();
  });

  it("is given back when the reader is closed, and at once when the file is no GeoIP file", () => {
    const bad = join(dir, "bad.vfgeo");
    writeFileSync(bad, "no such file");
    vi.mocked(closeSync).mockClear();
    vi.mocked(openSync).mockClear();
    expect(openGeoIp(bad)).toBeNull();
    expect(handles()).toEqual([1, 1]);
    const good = openGeoIp(geoFile(["2001:db8::1"])) as GeoIp;
    vi.mocked(closeSync).mockClear();
    good.close();
    expect(handles()[1]).toBe(1);
  });

  it("the shared reader keeps one handle while the file is the same, and gives it back when the file was replaced", async () => {
    vi.resetModules();
    const { sharedGeoIp } = await import("../src/location/geoip.js");
    let now = 0;
    const path = geoFile(["2001:db8::1"]);
    const next = geoFile(["2001:db8::", "2001:db8::1"]);
    vi.mocked(openSync).mockClear();
    vi.mocked(closeSync).mockClear();
    const first = sharedGeoIp(path, () => now);
    now = GEOIP_RECHECK_MS;
    expect(sharedGeoIp(path, () => now)).toBe(first);
    expect(handles()).toEqual([1, 0]);
    renameSync(next, path);
    now = 2 * GEOIP_RECHECK_MS;
    expect(sharedGeoIp(path, () => now)?.lookup("2001:db8::1")?.lat).toBe(2);
    expect(handles()).toEqual([2, 1]);
    // nowhere to look: no reader, and nothing is left open
    expect(sharedGeoIp(undefined, () => now)).toBeNull();
    expect(handles()).toEqual([2, 2]);
  });
});

describe("which key is one", () => {
  it("only a text is, not a list that reads like one", () => {
    for (const key of ["dst:2891122", "plz:34121", "poi:7"]) expect([isPickKey(key), isPickKey([key]), isAddressableKey([key])], key).toEqual([true, false, false]);
    expect([isAddressableKey("ags:05315000"), isAddressableKey(["ags:05315000"])]).toEqual([true, false]);
  });

  it("an address in a country with no border to Germany is offered no town, wherever the file puts it", () => {
    expect(serverRung({ country: "US", lat: 40.7, lon: -74 })).toEqual({ kind: "outside", border: null });
  });
});

describe("the home when its place does not come", () => {
  const PERSON: Readonly<Record<string, string>> = { "x-forwarded-for": "192.0.2.77", "user-agent": "Mozilla/5.0", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "sec-fetch-user": "?1", "sec-fetch-site": "none" };
  const headers = { get: (n: string): string | null => PERSON[n] ?? null };
  const lookup = vi.fn(() => ({ country: "DE", lat: 50.94, lon: 6.96 }));
  const geo: GeoIp = { release: "", lookup, close: () => undefined };
  const silent = (): ApiCache => createApiCache({ baseUrl: API_BASE, fetchImpl: () => new Promise(() => undefined), env: {} });
  const home = (api: ApiCache, more: { readonly url?: string } = {}) => homePlace(headers, "de", { api, timeoutMs: 300, deadlineMs: 1, geoipFile: undefined, geo, ...more });
  beforeEach(() => void lookup.mockClear());

  it("the address's own choice, late: its placeholder, and the visitor's address is not looked up", async () => {
    const r = await home(silent(), { url: "https://viafrei.de/de?at=dst%3A2891122" });
    expect(r).toMatchObject({ source: "chosen", place: null, usedGeoIp: false, deferred: { at: "dst:2891122" } });
    expect(r.deferred?.html).toContain("dst:2891122");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("a choice that is no place: the guess, as without one", async () => {
    const nothing = { status: 200, body: { data: [], meta: snapshotOf<{ meta: unknown }>("listPlaces")?.meta } };
    const { cache } = placeApi({ respond: { listPlaces: () => nothing } });
    const r = await home(cache, { url: "https://viafrei.de/de?at=dst%3A2891122" });
    expect(r).toMatchObject({ source: "ip", usedGeoIp: true, place: { label: "Köln" } });
  });

  it("the guessed place, late: its placeholder asks as a person's page does, and says that the file was read", async () => {
    const r = await home(silent());
    expect(r).toMatchObject({ source: "ip", place: null, usedGeoIp: true, deferred: { at: "pt:50.94,6.96" } });
    expect(r.deferred?.html).toContain("&quot;how&quot;:&quot;ip&quot;");
  });

  it("a server without a GeoIP file guesses no place, and the home stands", async () => {
    expect(await homePlace(headers, "de", { api: silent(), timeoutMs: 300, deadlineMs: 1, geoipFile: undefined })).toEqual({ source: "none", place: null, usedGeoIp: false });
  });
});
