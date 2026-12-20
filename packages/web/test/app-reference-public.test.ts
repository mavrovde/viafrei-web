/**
 * #53: the recorded answers of the retired app are committed to this public repository, so they may carry
 * nothing the app kept to itself. Its SQL is the one such thing a test read (by identity, never by text): the
 * recorder keeps a statement's hash, and this file fails on any recording that still holds a statement. The same
 * holds for its internal notes: links into the private repository, "prod host" readings, pending rulings.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PRIVATE_FIELDS, PRIVATE_KEY, PRIVATE_REPO_LINK, PRIVATE_TEXT, decode, encode, isSql } from "./app-reference.js";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "app-reference");
/** Every string of a recording: its values, and (with `keys`) its object keys too. */
const strings = (v: unknown, keys: boolean, out: string[] = []): string[] => {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, keys, out);
  else if (v !== null && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (keys) out.push(k); strings(x, keys, out); }
  return out;
};

/** Every key of a recording with its value. */
const fields = (v: unknown, out: [string, unknown][] = []): [string, unknown][] => {
  if (Array.isArray(v)) for (const x of v) fields(x, out);
  else if (v !== null && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.push([k, x]); fields(x, out); }
  return out;
};

describe("the recordings of the retired app hold no SQL (#53)", () => {
  it("the detector knows a statement from page copy", () => {
    for (const s of [
      "select f.feed_key from feeds f where f.kind = $1",
      "\n  with extent as materialized (\n    select x from charging_feed_runs_live x\n   where x.started_at > $3::timestamptz)",
      "PREPARE corridor (int) AS select 1",
      "insert into ops_audit values (1)",
      "update feeds set kind = 'x'",
      "delete from ticks",
      "select set_config('statement_timeout', $1, true)",
    ]) expect(isSql(s), s).toBe(true);
    for (const s of [
      '<select class="mws__kinds" name="show"><option>from the A7</option></select><p>where to charge</p>',
      "Select a station from the list, where you are",
      "Prepare your trip: roadworks planned from Monday",
      "Daten von Autobahn GmbH, update every 5 minutes",
    ]) expect(isSql(s), s).toBe(false);
  });

  it("a statement is recorded as its hash and replays as the same opaque token, equal only to itself", () => {
    const a = "select f.feed_key from feeds f where f.kind = $1";
    const e = encode({ text: a, other: "select g from h where i = $2" }) as Record<string, unknown>;
    expect(JSON.stringify(e)).not.toMatch(/select|feeds/u);
    const d = decode(e) as { text: string; other: string };
    expect(d.text).toMatch(/^sql:[0-9a-f]{16}$/u);
    expect(d.text).not.toBe(d.other);
    expect(encode(d.text)).toEqual(encode(a));
  });

  it("a register's note, evidence and reason are their hash, and so is a private note anywhere else", () => {
    const row = { label: "CC BY 4.0", attribution: "x", url: null, note: "RULED 2026-10-13", held: { reason: "r", evidence: "e" } };
    const e = encode(row) as { note: unknown; held: { reason: unknown; evidence: unknown } };
    expect(JSON.stringify(e)).not.toMatch(/RULED/u);
    for (const x of [e.note, e.held.reason, e.held.evidence]) expect(x).toEqual({ $private: expect.stringMatching(/^[0-9a-f]{16}$/u) as unknown });
    const d = decode(e) as typeof row;
    expect(d.note).toMatch(/^private:[0-9a-f]{16}$/u);
    expect(encode(d)).toEqual(e);
    for (const s of [`see https://${PRIVATE_REPO_LINK}issues/1`, "READ 2026-10-12 from the prod host (#619)", "pending: licence never read"]) {
      const d = decode(encode(s)) as string;
      expect(d, s).toMatch(/^private:[0-9a-f]{16}$/u);
      expect(encode(d), s).toEqual(encode(s));
    }
    // a register key of a pending ruling is its hash, and replays as one, re-encoded alike
    const cat = { mobilithek_x_pending: { label: "l" }, mobilithek_y: { label: "m" }, $odd: 1 };
    const ec = encode(cat) as Record<string, unknown>;
    expect(Object.keys(ec).filter((k) => k.includes("pending"))).toEqual([]);
    expect(Object.keys(ec)).toContain("mobilithek_y");
    const dc = decode(ec) as Record<string, unknown>;
    const keys = Object.keys(dc);
    expect(keys).toHaveLength(3);
    expect(keys).toEqual(expect.arrayContaining(["$odd", "mobilithek_y"]));
    expect(keys.filter((k) => k !== "$odd" && k !== "mobilithek_y")[0]).toMatch(/^private:[0-9a-f]{16}$/u);
    expect(encode(dc)).toEqual(ec);
    // a value naming that key replays as the same token, so a lookup by it still finds the row
    const ref = decode(encode({ licence: "mobilithek_x_pending" })) as { licence: string };
    expect(dc[ref.licence]).toEqual({ label: "l" });
    // the public projects stay readable
    expect(PRIVATE_TEXT.test("https://github.com/mavrovde/viafrei-web/issues/53")).toBe(false);
  });

  it("no recording under test/fixtures/app-reference holds a statement or a private note", () => {
    const files = readdirSync(DIR);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((f) => !f.endsWith(".json.gz")), "a recording is gzipped JSON").toEqual([]);
    const found: string[] = [];
    for (const f of files) {
      const text = gunzipSync(readFileSync(join(DIR, f))).toString("utf8");
      const r: unknown = JSON.parse(text);
      for (const s of strings(r, true)) if (isSql(s)) found.push(`${f}: a statement`);
      // values only: a register row's `pending` flag is a key, its ruling text would be a value
      for (const s of strings(r, false)) if (PRIVATE_TEXT.test(s)) found.push(`${f}: a private note`);
      for (const [k, x] of fields(r)) {
        if (PRIVATE_FIELDS.has(k) && typeof x === "string") found.push(`${f}: a ${k} kept as text`);
        if (PRIVATE_KEY.test(k)) found.push(`${f}: a pending register key kept as text`);
        if (typeof x === "string" && PRIVATE_KEY.test(x)) found.push(`${f}: a pending register key kept as a value`);
      }
    }
    expect(found).toEqual([]);
  });
});
