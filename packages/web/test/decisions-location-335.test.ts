/**
 * The edges of the location's decisions: which file, which address and which key count, and which just miss. The ways
 * through them are `location.test.ts`'s; here stand the cases on either side of each boundary.
 */
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { clientIp } from "../src/location/client-ip.js";
import { GEOIP_RECHECK_MS, openGeoIp, parseIp, sharedGeoIp, type GeoIp } from "../src/location/geoip.js";
import { cellKey, isPlaceKey, serverRung } from "../src/location/ladder.js";
import { motorwayIpCell } from "../src/location/server.js";

const dir = mkdtempSync(join(tmpdir(), "vf-geo-edges-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Range = { readonly from: string; readonly to: string; readonly point: number };
type Point = { readonly country: string; readonly lat: number | null; readonly lon: number | null };
const NONE = -32768;
const v4 = (ip: string): number => (parseIp(ip) as { v4: number }).v4;
const v6 = (ip: string): Buffer => (parseIp(ip) as { v6: Buffer }).v6;

/** A VFGEO1 file, written by its description (`geoip.ts`), so that each number of its header can be a wrong one. */
function geoFile(o: { readonly v4?: readonly Range[]; readonly v6?: readonly Range[]; readonly points: readonly Point[]; readonly magic?: string; readonly extra?: number }): string {
  const head = Buffer.alloc(32);
  head.write(o.magic ?? "VFGEO1\n\0", 0, "latin1");
  head.writeUInt32BE(o.v4?.length ?? 0, 8);
  head.writeUInt32BE(o.v6?.length ?? 0, 12);
  head.writeUInt32BE(o.points.length, 16);
  head.write("2026-12", 20, "latin1");
  const four = (o.v4 ?? []).map((r) => {
    const b = Buffer.alloc(12);
    b.writeUInt32BE(v4(r.from), 0);
    b.writeUInt32BE(v4(r.to), 4);
    b.writeUInt32BE(r.point, 8);
    return b;
  });
  const six = (o.v6 ?? []).map((r) => {
    const b = Buffer.alloc(36);
    v6(r.from).copy(b, 0);
    v6(r.to).copy(b, 16);
    b.writeUInt32BE(r.point, 32);
    return b;
  });
  const points = o.points.map((p) => {
    const b = Buffer.alloc(6);
    b.write(p.country, 0, "latin1");
    b.writeInt16BE(p.lat === null ? NONE : Math.round(p.lat * 100), 2);
    b.writeInt16BE(p.lon === null ? NONE : Math.round(p.lon * 100), 4);
    return b;
  });
  const path = join(dir, `${String(Math.random()).slice(2)}.vfgeo`);
  writeFileSync(path, Buffer.concat([head, ...four, ...six, ...points, Buffer.alloc(o.extra ?? 0)]));
  return path;
}

const KOELN: Point = { country: "DE", lat: 50.94, lon: 6.96 };
const BERLIN: Point = { country: "DE", lat: 52.52, lon: 13.41 };
const US: Point = { country: "US", lat: null, lon: null };

describe("the GeoIP file", () => {
  const RANGES = {
    v4: [{ from: "10.0.0.0", to: "10.0.0.9", point: 0 }, { from: "10.0.0.20", to: "10.0.0.20", point: 1 }, { from: "10.0.1.0", to: "10.0.1.255", point: 2 }],
    v6: [{ from: "2001:db8::", to: "2001:db8::f", point: 1 }, { from: "2001:db8:1::", to: "2001:db8:1::", point: 0 }],
    points: [KOELN, BERLIN, US],
  };
  const open = (path: string): GeoIp => openGeoIp(path) as GeoIp;

  it("holds the first and the last address of each range, and neither neighbour", () => {
    const geo = open(geoFile(RANGES));
    const at = (ip: string): number | null | undefined => geo.lookup(ip)?.lat;
    expect(["10.0.0.0", "10.0.0.9", "10.0.0.20", "10.0.1.0", "10.0.1.255"].map((ip) => geo.lookup(ip)?.country)).toEqual(["DE", "DE", "DE", "US", "US"]);
    expect([at("10.0.0.0"), at("10.0.0.20")]).toEqual([50.94, 52.52]);
    expect(["9.255.255.255", "10.0.0.10", "10.0.0.19", "10.0.0.21", "10.0.2.0"].map((ip) => geo.lookup(ip))).toEqual([null, null, null, null, null]);
    expect([at("2001:db8::"), at("2001:db8::f"), at("2001:db8:1::")]).toEqual([52.52, 52.52, 50.94]);
    expect(["2001:db7:ffff::", "2001:db8::10", "2001:db8:1::1"].map((ip) => geo.lookup(ip))).toEqual([null, null, null]);
    geo.close();
  });

  it("answers nothing, and does not throw, for a range that names a point the file does not have", () => {
    const geo = open(geoFile({ v4: [{ from: "10.0.0.0", to: "10.0.0.9", point: 1 }], points: [KOELN] }));
    expect(geo.lookup("10.0.0.1")).toBeNull();
    geo.close();
  });

  it("one range or none is a file too", () => {
    const one = open(geoFile({ v4: [{ from: "10.0.0.5", to: "10.0.0.5", point: 0 }], points: [KOELN] }));
    expect([one.lookup("10.0.0.5"), one.lookup("10.0.0.4"), one.lookup("2001:db8::1")]).toEqual([KOELN, null, null]);
    one.close();
  });

  it("is refused by its name, its length and its size, and left alone for a blank path", () => {
    expect(openGeoIp(geoFile({ ...RANGES, magic: "VFGEO2\n\0" }))).toBeNull();
    for (const extra of [1, 6]) expect(openGeoIp(geoFile({ ...RANGES, extra })), String(extra)).toBeNull();
    const short = join(dir, "short.vfgeo");
    writeFileSync(short, "VFGEO1\n\0");
    expect(openGeoIp(short)).toBeNull();
    expect(openGeoIp("  ")).toBeNull();
  });

  it("a coordinate the file does not know is none, whichever of the two it is", () => {
    const geo = open(geoFile({ v4: [{ from: "10.0.0.0", to: "10.0.0.0", point: 0 }, { from: "10.0.0.1", to: "10.0.0.1", point: 1 }], points: [{ ...KOELN, lat: null }, { ...KOELN, lon: null }] }));
    expect(["10.0.0.0", "10.0.0.1"].map((ip) => serverRung(geo.lookup(ip)))).toEqual([{ kind: "none" }, { kind: "none" }]);
    geo.close();
  });
});

describe("the shared reader of the file", () => {
  it("looks for a new file only when its time is up, and then answers from it", () => {
    let now = 0;
    const path = geoFile({ v4: [{ from: "10.0.0.0", to: "10.0.0.9", point: 0 }], points: [KOELN] });
    const lat = (): number | null | undefined => sharedGeoIp(path, () => now)?.lookup("10.0.0.1")?.lat;
    expect(lat()).toBe(50.94);
    renameSync(geoFile({ v4: [{ from: "10.0.0.0", to: "10.0.0.9", point: 0 }], points: [BERLIN] }), path);
    now = GEOIP_RECHECK_MS - 1;
    expect(lat()).toBe(50.94);
    now = GEOIP_RECHECK_MS;
    expect(lat()).toBe(52.52);
    // the same file at the next look is kept open, and looked at again only a whole time later
    now = 2 * GEOIP_RECHECK_MS;
    expect(lat()).toBe(52.52);
    renameSync(geoFile({ v4: [{ from: "10.0.0.0", to: "10.0.0.9", point: 0 }], points: [KOELN] }), path);
    now = 3 * GEOIP_RECHECK_MS - 1;
    expect(lat()).toBe(52.52);
    // another path is another file at once
    expect(sharedGeoIp(join(dir, "gone.vfgeo"), () => now)).toBeNull();
    expect(sharedGeoIp(undefined, () => now)).toBeNull();
  });
});

describe("the client address", () => {
  const h = (v: string): { get(n: string): string } => ({ get: () => v });
  it("a list of up to five addresses is read, a longer one or one with a hole is not", () => {
    const list = (n: number): string => Array.from({ length: n }, (_, i) => `192.0.2.${String(i + 1)}`).join(", ");
    expect([clientIp(h(list(5))), clientIp(h(list(6)))]).toEqual(["192.0.2.1", null]);
    for (const bad of ["", "192.0.2.1,", "192.0.2.1, , 192.0.2.2"]) expect(clientIp(h(bad)), bad).toBeNull();
  });
});

describe("the key of a place", () => {
  it("is at most ninety letters long, whatever its kind", () => {
    const slug = (n: number): string => `slug:${"a".repeat(n - 5)}`;
    expect([isPlaceKey(slug(90)), isPlaceKey(slug(91))]).toEqual([true, false]);
    for (const no of [null, 5, ["ags:05315000"], { length: 5 }]) expect(isPlaceKey(no), typeof no).toBe(false);
  });

  it("a German address with half a position is no place", () => {
    expect(serverRung({ country: "DE", lat: 50.94, lon: null })).toEqual({ kind: "none" });
    expect(serverRung({ country: "DE", lat: null, lon: 6.96 })).toEqual({ kind: "none" });
    expect(serverRung({ country: "CH", lat: 47.55, lon: null })).toEqual({ kind: "outside", border: null });
    expect(serverRung({ country: "CH", lat: null, lon: 7.6 })).toEqual({ kind: "outside", border: null });
  });
});

describe("a motorway page's own guess", () => {
  const visitor = (more: Readonly<Record<string, string>> = {}) => ({ get: (n: string): string | null => ({ "x-forwarded-for": "10.0.0.1", "user-agent": "Mozilla/5.0", ...more })[n] ?? null });
  const says = (hit: Point | null): GeoIp => ({ release: "", lookup: () => hit, close: () => undefined });
  const cell = (hit: Point | null, headers = visitor()) => motorwayIpCell(headers, { geoipFile: undefined, geo: says(hit) });

  it("is the cell of a German address or of a neighbour's near the border, and says that the file was asked", () => {
    expect(cell(KOELN)).toEqual({ source: "ip", at: cellKey(50.94, 6.96), usedGeoIp: true });
    expect(cell({ country: "CH", lat: 47.55, lon: 7.6 })).toEqual({ source: "ip", at: cellKey(47.55, 7.6), usedGeoIp: true });
    expect(cell(US)).toEqual({ source: "outside", at: null, usedGeoIp: true });
    expect(cell(null)).toEqual({ source: "none", at: null, usedGeoIp: true });
  });

  it("is not made for a crawler, for a visitor who objects, or without an address", () => {
    const nobody = { source: "none", at: null, usedGeoIp: false };
    for (const no of [{ "user-agent": "Googlebot/2.1" }, { "sec-gpc": "1" }, { dnt: "1" }]) expect(cell(KOELN, visitor(no)), JSON.stringify(no)).toEqual(nobody);
    expect(cell(KOELN, visitor({ "sec-gpc": "0", dnt: "0" })).source).toBe("ip");
    expect(motorwayIpCell(visitor(), { geoipFile: undefined, geo: null })).toEqual(nobody);
    expect(cell(KOELN, visitor({ "x-forwarded-for": "unknown" }))).toEqual({ source: "none", at: null, usedGeoIp: true });
  });
});
