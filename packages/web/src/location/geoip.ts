/**
 * The IP rung of the location ladder (#564 § 1, § 8): a LOCAL file, read by
 * binary search on disk — no third party, no request, no copy of the address.
 *
 * The file is the VFGEO1 extract `scripts/geoip-build.mjs` makes from DB-IP
 * "IP to City Lite" (CC BY 4.0; the footer carries "IP Geolocation by DB-IP").
 * It is never in git and never in the image: the host refreshes it monthly
 * (`the GeoIP refresh job`, `the deploy --install-geoip`) into a read-only
 * mount, and `GEOIP_FILE` names it. No file, an unreadable file or a file of
 * the wrong shape: the rung is SKIPPED and the ladder falls through to
 * Germany — the page is never broken by it.
 *
 * The address a lookup is given lives in this call's stack and nowhere else:
 * nothing here logs, stores, caches or forwards it (`test/location.test.ts`
 * scans this directory for exactly that).
 *
 * Why on disk: the web container runs in 128 MB. A lookup is ~22 reads of
 * 12 or 36 bytes from the page cache — microseconds.
 */
import { closeSync, fstatSync, openSync, readSync, statSync } from "node:fs";
import { isIPv4, isIPv6 } from "node:net";
import { SETTINGS } from "../lib/settings.js";

const MAGIC = "VFGEO1\n\0";
const HEADER = 32;
const V4 = 12;
const V6 = 36;
const PT = 6;
const NONE = -32768;

/** What the file says about one address. */
export type GeoHit = {
  /** ISO 3166-1 alpha-2, e.g. "DE". */
  readonly country: string;
  /** A coarse point (DE 0.01°, neighbours 0.05°), or null for every other country. */
  readonly lat: number | null;
  readonly lon: number | null;
};

export type GeoIp = {
  readonly release: string;
  lookup(ip: string): GeoHit | null;
  close(): void;
};

/** An IPv4 dotted quad → its number. */
function v4num(ip: string): number {
  return ip.split(".").reduce((a, o) => a * 256 + Number(o), 0);
}

/** The first twelve bytes of an IPv6 address that stands for an IPv4 one (`::ffff:a.b.c.d`), in hex. */
const MAPPED = `${"0".repeat(20)}ffff`;

/** An IPv6 address → 16 bytes; one that stands for an IPv4 address is returned as `{ v4 }` instead. */
export function parseIp(raw: string): { readonly v4: number } | { readonly v6: Buffer } | null {
  const ip = raw.replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (isIPv4(ip)) return { v4: v4num(ip) };
  if (!isIPv6(ip)) return null;
  // the URL reader writes every spelling in one: groups of hex alone, and at most one "::" for the groups left out (beside it, nothing is one of them)
  const [left = [], right = []] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::").map((half) => half.split(":"));
  const none = Array<string>(8 - left.length - right.length).fill("0");
  const v6 = Buffer.from([...left, ...none, ...right].map((g) => g.padStart(4, "0")).join(""), "hex");
  return v6.toString("hex", 0, 12) === MAPPED ? { v4: v6.readUInt32BE(12) } : { v6 };
}

/**
 * Open the file, or null when there is none ("" names none) or it is not a VFGEO1 file. Never
 * throws: the IP rung is an improvement, not a dependency.
 */
export function openGeoIp(path: string): GeoIp | null {
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch {
    return null;
  }
  try {
    const head = Buffer.alloc(HEADER);
    if (readSync(fd, head, 0, HEADER, 0) !== HEADER || head.toString("latin1", 0, 8) !== MAGIC) throw new Error("not VFGEO1");
    const n4 = head.readUInt32BE(8);
    const n6 = head.readUInt32BE(12);
    const np = head.readUInt32BE(16);
    const release = head.toString("latin1", 20, 28).replace(/\0+$/, "");
    const v4At = HEADER;
    const v6At = v4At + n4 * V4;
    const ptAt = v6At + n6 * V6;
    if (fstatSync(fd).size !== ptAt + np * PT) throw new Error("size does not match the header");
    const buf = Buffer.alloc(V6);
    const read = (at: number, len: number): Buffer => {
      if (readSync(fd, buf, 0, len, at) !== len) throw new Error("short read");
      return buf;
    };
    /** A point past the file's end is a short read, which the lookup answers with nothing. */
    const point = (i: number): GeoHit => {
      const b = read(ptAt + i * PT, PT);
      const country = b.toString("latin1", 0, 2);
      const lat = b.readInt16BE(2);
      const lon = b.readInt16BE(4);
      return { country, lat: lat === NONE ? null : lat / 100, lon: lon === NONE ? null : lon / 100 };
    };
    return {
      release,
      lookup(raw: string): GeoHit | null {
        const ip = parseIp(raw);
        if (ip === null) return null;
        try {
          if ("v4" in ip) {
            let lo = 0;
            let hi = n4 - 1;
            while (lo <= hi) {
              const mid = (lo + hi) >>> 1;
              const b = read(v4At + mid * V4, V4);
              const s = b.readUInt32BE(0);
              const e = b.readUInt32BE(4);
              if (ip.v4 < s) hi = mid - 1;
              else if (ip.v4 > e) lo = mid + 1;
              else return point(b.readUInt32BE(8));
            }
            return null;
          }
          let lo = 0;
          let hi = n6 - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >>> 1;
            const b = read(v6At + mid * V6, V6);
            if (Buffer.compare(ip.v6, b.subarray(0, 16)) < 0) hi = mid - 1;
            else if (Buffer.compare(ip.v6, b.subarray(16, 32)) > 0) lo = mid + 1;
            else return point(b.readUInt32BE(32));
          }
          return null;
        } catch {
          return null;
        }
      },
      close(): void {
        closeSync(fd);
      },
    };
  } catch {
    closeSync(fd);
    return null;
  }
}

/** How often the shared reader looks whether the monthly refresh replaced the file (a rename keeps the old inode open). */
export const GEOIP_RECHECK_MS = SETTINGS.geoipRecheckMs;

let shared: { readonly path: string; readonly geo: GeoIp | null; readonly ino: number; readonly at: number } | undefined;

const inodeOf = (p: string): number => {
  try {
    return statSync(p).ino;
  } catch {
    return -1;
  }
};

/** The process's one reader for `GEOIP_FILE`, opened on first use and re-opened when the file was replaced. */
export function sharedGeoIp(path = "", now: () => number = Date.now): GeoIp | null {
  const t = now();
  if (shared?.path === path && t - shared.at < GEOIP_RECHECK_MS) return shared.geo;
  const ino = inodeOf(path);
  if (shared?.ino === ino) shared = { ...shared, path, at: t };
  else {
    shared?.geo?.close();
    shared = { path, geo: openGeoIp(path), ino, at: t };
  }
  return shared.geo;
}
