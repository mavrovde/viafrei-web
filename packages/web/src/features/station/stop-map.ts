/** The static map of the stops around a station. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import type { Lang } from "../../site/pages.js";

/** The nearby map's frame: a square of `MAP_SIZE` units, the walking radius drawn at `MAP_RING` units from its centre. */
const MAP_SIZE = 240;
const MAP_RING = 100;
type Point = { readonly lat: number; readonly lon: number };

/** A point on the map (today's `mapPoint`): metres east and north of the station scaled to the ring, held inside the frame. */
export function mapPoint(at: Point, p: Point, radiusM: number): { readonly x: number; readonly y: number } {
  const east = (p.lon - at.lon) * Math.cos((at.lat * Math.PI) / 180) * 111_320;
  const north = (p.lat - at.lat) * 110_540;
  const k = MAP_RING / radiusM;
  let x = east * k;
  let y = -north * k;
  const lim = MAP_SIZE / 2 - 12;
  const far = Math.max(Math.abs(x), Math.abs(y));
  if (far > lim) {
    x = (x * lim) / far;
    y = (y * lim) / far;
  }
  return { x: Math.round((MAP_SIZE / 2 + x) * 10) / 10, y: Math.round((MAP_SIZE / 2 + y) * 10) / 10 };
}

type MapStop = { readonly letter: string; readonly name: string; readonly href: string | null; readonly point: Point | null };
type PlacedStop = MapStop & { readonly href: string; readonly point: Point };
const placed = (s: MapStop): s is PlacedStop => s.point !== null && s.href !== null;

/** One stop's mark: a lettered circle linking its view. */
function mapMark(at: Point, s: PlacedStop, radiusM: number): string {
  const p = mapPoint(at, s.point, radiusM);
  const x = String(p.x);
  const y = String(p.y);
  return (
    `<a href="${esc(s.href)}" class="stmap__stop" data-letter="${esc(s.letter)}">` +
    `<title>${esc(s.letter)} · <tspan translate="no">${esc(s.name)}</tspan></title>` +
    `<circle cx="${x}" cy="${y}" r="10"/>` +
    `<text x="${x}" y="${y}" dy="0.35em" text-anchor="middle">${esc(s.letter)}</text></a>`
  );
}

/** The static map (today's `nearbyMapSvg`): the radius as a ring, the station at its centre, each stop a lettered circle linking its view. */
export function nearbyMapSvg(lang: Lang, at: Point, stops: readonly MapStop[], radiusM: number): string {
  const c = String(MAP_SIZE / 2);
  const size = String(MAP_SIZE);
  const marks = stops
    .filter(placed)
    .map((s) => mapMark(at, s, radiusM))
    .join("");
  const role = marks === "" ? "img" : "group";
  return (
    `<svg class="stmap" viewBox="0 0 ${size} ${size}" role="${role}" aria-label="${esc(BLOCKS_COPY[lang].station.nearby.map)}" width="${size}" height="${size}">` +
    `<circle class="stmap__ring" cx="${c}" cy="${c}" r="${String(MAP_RING)}"/>` +
    `<text class="stmap__scale" x="${c}" y="${String(MAP_SIZE / 2 - MAP_RING - 4)}" text-anchor="middle">${esc(distanceText(lang, radiusM))}</text>` +
    `<rect class="stmap__station" x="${String(MAP_SIZE / 2 - 7)}" y="${String(MAP_SIZE / 2 - 7)}" width="14" height="14" rx="3"/>` +
    marks +
    `</svg>`
  );
}
