/**
 * The Land page's map from the API (viafrei-web#93): the main app's base map (`stateMapHtml` without its live data) —
 * the BKG's VG2500 outline and Länder borders framed to the Land, one dot per motorway item of the Land that has a
 * position. The frame is the Land's extent the facts answer carries (`StateFactsData.extent`, the box of its BKG
 * Gemeinde centres); without it there is no map card, said by no claim. Pure: every value is escaped here.
 */
import { esc, PAGE_HEAD_COPY } from "@viafrei/design";
import { VG2500, VG2500_CREDIT_DE } from "../generated/vg2500.js";
import type { Lang } from "../site/pages.js";
import { withEntryLink } from "../site/source-entry.js";
import { BLOCKS_COPY, fill } from "./copy.js";

/** The most dots one Land's map draws (the main app's bound: it keeps the page's bytes). */
export const STATE_MAP_DOTS_MAX = 300;
/** The margin around a Land's frame, as a share of its larger side. */
const PAD = 0.08;
/** A city-state's box is a few kilometres: never frame less than this, or the borders are all the map shows. */
const MIN_SIDE_KM = 30;

const r1 = (n: number): string => (Math.round(n * 10) / 10).toString();

const A = 6_378_137;
const F = 1 / 298.257222101;
const K0 = 0.9996;
const LON0 = (9 * Math.PI) / 180;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);

/** WGS84/ETRS89 degrees → UTM 32N metres (Snyder's series; sub-metre over Germany, far below the asset's 1.2 km). */
export function utm32(lat: number, lon: number): { readonly e: number; readonly n: number } {
  const phi = (lat * Math.PI) / 180;
  const lam = (lon * Math.PI) / 180;
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const tan = Math.tan(phi);
  const N = A / Math.sqrt(1 - E2 * sin * sin);
  const T = tan * tan;
  const C = EP2 * cos * cos;
  const Aa = (lam - LON0) * cos;
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  const M =
    A *
    ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi));
  const e = K0 * N * (Aa + ((1 - T + C) * Aa ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5) / 120) + 500_000;
  const n = K0 * (M + N * tan * ((Aa * Aa) / 2 + ((5 - T + 9 * C + 4 * C * C) * Aa ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6) / 720));
  return { e, n };
}

/** A point in the asset's frame: 1 unit = 1 km, origin `VG2500.originEKm`/`originNKm`, y pointing south. */
export function frameOf(lat: number, lon: number): { readonly x: number; readonly y: number } {
  const p = utm32(lat, lon);
  return { x: p.e / 1000 - VG2500.originEKm, y: VG2500.originNKm - p.n / 1000 };
}

/** The Land's box in degrees, as the facts answer's `extent` carries it. */
export type LandExtent = { readonly lat0: number; readonly lon0: number; readonly lat1: number; readonly lon1: number };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The facts answer's extent, or null when it holds none (a Land with no keyed town, an older API). */
export function extentOf(data: unknown): LandExtent | null {
  const e = isObj(data) ? data["extent"] : null;
  if (!isObj(e)) return null;
  const { lat0, lon0, lat1, lon1 } = e;
  return fin(lat0) && fin(lon0) && fin(lat1) && fin(lon1) ? { lat0, lon0, lat1, lon1 } : null;
}

/** The Land's frame in the asset's units: its box, at least 30 km a side, with the margin. */
export function stateFrame(e: LandExtent): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  const corners = [frameOf(e.lat0, e.lon0), frameOf(e.lat0, e.lon1), frameOf(e.lat1, e.lon0), frameOf(e.lat1, e.lon1)];
  const x0 = Math.min(...corners.map((c) => c.x));
  const x1 = Math.max(...corners.map((c) => c.x));
  const y0 = Math.min(...corners.map((c) => c.y));
  const y1 = Math.max(...corners.map((c) => c.y));
  const pad = Math.max(x1 - x0, y1 - y0, MIN_SIDE_KM) * PAD;
  const w = Math.max(x1 - x0, MIN_SIDE_KM) + 2 * pad;
  const h = Math.max(y1 - y0, MIN_SIDE_KM) + 2 * pad;
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
}

/** One motorway item the map draws: its kind and its position. */
export type MapPoint = { readonly kind: string; readonly lat: number; readonly lon: number };

/** A dot's class: closures, roadworks and jams their own, anything else a warning (the main app's `dotKind`). */
const dotKind = (kind: string): string => (kind === "closure" || kind === "roadworks" || kind === "jam" ? kind : "warning");

/**
 * The Land's map card: "" without an extent; `credits` (the dots' sources) printed under it when a dot is drawn;
 * `roads` (viafrei-web#100: the Land's motorways as links, the main app's map carries them as its lines) after the figure.
 */
export function mapCard(lang: Lang, land: string, extent: LandExtent | null, points: readonly MapPoint[], credits: string, roads = ""): string {
  if (extent === null) return "";
  const t = BLOCKS_COPY[lang].state;
  const vb = stateFrame(extent);
  const u = Math.max(vb.w, vb.h) / 120;
  const dots = points
    .slice(0, STATE_MAP_DOTS_MAX)
    .map((p) => {
      const at = frameOf(p.lat, p.lon);
      return `<circle class="stmap-dot stmap-dot--${dotKind(p.kind)}" cx="${r1(at.x)}" cy="${r1(at.y)}" r="${r1(u * 1.2)}"/>`;
    })
    .join("");
  const svg =
    `<svg class="stmap__svg" viewBox="${r1(vb.x)} ${r1(vb.y)} ${r1(vb.w)} ${r1(vb.h)}" role="img" aria-labelledby="stmap-t" preserveAspectRatio="xMidYMid meet">` +
    `<title id="stmap-t">${esc(fill(t.mapDesc, { land, n: points.length }))}</title>` +
    `<path class="mw-land" d="${VG2500.outline}"/><path class="mw-borders" d="${VG2500.borders}" stroke-width="${r1(u * 0.4)}"/>` +
    dots +
    `</svg>`;
  return (
    `<section class="statepage__card" id="state-map"><h2>${esc(PAGE_HEAD_COPY[lang].map)}</h2>` +
    `<figure class="stmap">${svg}<figcaption><p class="statepage__method">${esc(t.mapNote)}</p><div class="statepage__src">${withEntryLink(lang, VG2500_CREDIT_DE)}</div></figcaption></figure>${roads}${points.length === 0 ? "" : credits}</section>`
  );
}

/** One Land on the index's map: its page, its name in the page's language, its name in the asset (German), its lamp. */
export type IndexLand = { readonly href: string; readonly name: string; readonly assetName: string; readonly lamp: "green" | "amber" | "red" | "unknown" };

/**
 * #1182 AC 5 (prod 0.11.7's `stateIndexMapHtml`): the index's map: one link at each Land's label point, its lamp's colour
 * on the dot AND its lamp's word in the link's name, so the map is usable by keyboard (each link is a tab stop) and
 * readable without colour; the list under it says the same in text.
 */
export function stateIndexMapHtml(lang: Lang, lands: readonly IndexLand[]): string {
  const words = PAGE_HEAD_COPY[lang].lamp;
  const links = lands
    .map((l) => {
      const at = VG2500.lands.find((x) => x.name === l.assetName);
      if (at === undefined) return "";
      return (
        `<a href="${esc(l.href)}" aria-label="${esc(`${l.name}: ${words[l.lamp]}`)}">` +
        `<circle class="stmap-lamp stmap-lamp--${l.lamp}" cx="${r1(at.x)}" cy="${r1(at.y)}" r="9"/>` +
        `<text class="stmap-label" x="${r1(at.x)}" y="${r1(at.y + 22)}" text-anchor="middle" translate="no">${esc(l.name)}</text></a>`
      );
    })
    .join("");
  return (
    `<figure class="stmap stmap--index">` +
    `<svg class="stmap__svg" viewBox="0 0 ${String(VG2500.width)} ${String(VG2500.height)}" role="group" aria-label="${esc(BLOCKS_COPY[lang].state.indexMap)}" preserveAspectRatio="xMidYMid meet">` +
    `<path class="mw-land" d="${VG2500.outline}"/><path class="mw-borders" d="${VG2500.borders}"/>${links}</svg>` +
    `<figcaption><div class="statepage__src">${withEntryLink(lang, VG2500_CREDIT_DE)}</div></figcaption></figure>`
  );
}
