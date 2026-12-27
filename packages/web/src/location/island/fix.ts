/**
 * What a position read from the browser is worth, decided from numbers alone (owner 2026-10-13: "if I refresh the page
 * it loses my position": a fix from Wi-Fi or the IP lands elsewhere in town). A silent read replaces nothing it is not
 * sure of; a click's fix is always taken, and only said to be approximate when it is.
 */
import { cellKey } from "../ladder.js";

/** Same place: a fix within this many metres of an area key's point (a drift across a cell edge is not a move). */
const KEEP_M = 400;
/** A fix at most this coarse may replace a kept area. */
const TRUST_M = 250;
/** With nothing kept, a fix coarser than this is no fix. */
const COARSE_M = 2_000;
/** Beyond this a fix is said to be approximate. */
const APPROX_M = 1_000;
/** #1171: the vaguest fix the object lookup is asked for (the digest's `SPOT_MAX_ACC`). */
const SPOT_ACC = 150;

export type Fix = { readonly lat: number; readonly lon: number; readonly acc: number };
/** The browser's coordinates as a fix; an accuracy it does not report is not trusted. */
export const fixOf = (c: { readonly latitude: number; readonly longitude: number; readonly accuracy: number }): Fix => {
  const acc = Number(c.accuracy);
  return { lat: c.latitude, lon: c.longitude, acc: acc >= 0 ? acc : Infinity };
};

/** Metres from an area key's point to a fix; Infinity for a key that is no point. */
const metres = (at: string | null, f: Fix): number => {
  const m = /^pt:(-?[\d.]+),(-?[\d.]+)$/.exec(at ?? "");
  if (m === null) return Infinity;
  const dy = (Number(m[1]) - f.lat) * 111_320;
  const dx = (Number(m[2]) - f.lon) * 111_320 * Math.cos((f.lat * Math.PI) / 180);
  return Math.sqrt(dx * dx + dy * dy);
};

export const isRough = (f: Fix): boolean => f.acc > APPROX_M;
/** #1171: whether a click's fix is precise enough to ask at which of our objects the visitor stands. */
export const isExact = (f: Fix): boolean => f.acc <= SPOT_ACC;

/** What a fix leads to: `at` to load, null for no fix (the kept area, else the server's cards), "same" for the cards shown. */
type Verdict = { readonly at_: string | null; readonly rough_: boolean; readonly same_?: boolean };
/** A fix read without a click on a standing permission, against the cards shown and the kept area (null: none). */
export const judge = (f: Fix, shown: string | null, kept: string | null): Verdict => {
  const rough_ = isRough(f);
  if (kept === null && f.acc > COARSE_M) return { at_: null, rough_ };
  const onKept = kept === shown;
  // the cards shown: no reload; but a coarse fix may not claim cards that are not the kept area
  if (metres(shown, f) <= KEEP_M && (kept === null || onKept || f.acc <= TRUST_M)) return { at_: shown, rough_: rough_ && !onKept, same_: true };
  if (kept === null) return { at_: cellKey(f.lat, f.lon), rough_ };
  const away = metres(kept, f);
  if (away <= KEEP_M) return { at_: kept, rough_: false };
  // a kept area wins unless the fix is precise AND really elsewhere
  return { at_: f.acc <= TRUST_M && away > Math.max(KEEP_M, 2 * f.acc) ? cellKey(f.lat, f.lon) : null, rough_ };
};
