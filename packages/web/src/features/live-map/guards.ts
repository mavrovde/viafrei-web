/** What the live map's routes check before they send: the script writes these answers into the page. */
import { isObj } from "../../shared/json.js";
import { SA_LICENCE } from "./delays.js";
import { LAYER_KEYS, MAP_STATES } from "./layers.js";

/** Markup that may never ride in a credit block, a geometry layer or a label. */
const UNSAFE = /<script|<style|<foreignObject|<iframe|javascript:|\son[a-z]+=|xlink:href|href="(?!\/|#|https:\/\/)/i;

function objectOf(body: string): Readonly<Record<string, unknown>> | null {
  try {
    const p: unknown = JSON.parse(body);
    return isObj(p) ? p : null;
  } catch {
    return null;
  }
}

const isText = (v: unknown): v is string => typeof v === "string";
const isOneOf = (all: readonly unknown[], v: unknown): boolean => all.includes(v);
const isRow = (v: unknown, length: number): v is readonly unknown[] => Array.isArray(v) && v.length === length;
const isRoadRow = (v: unknown): boolean => isRow(v, 4) && isText(v[0]) && isOneOf(["", ...MAP_STATES], v[1]) && isOneOf([0, 1], v[2]) && isText(v[3]);
const isKreisRow = (v: unknown): boolean => isRow(v, 3) && isText(v[0]) && /^\d{5}$/.test(v[0]) && isOneOf([1, 2, 3, 4], v[1]) && isText(v[2]);
const isDelayRow = (v: unknown): boolean => isRow(v, 3) && isText(v[0]) && /^[a-z0-9-]+$/.test(v[0]) && isOneOf(["late", "bad"], v[1]) && isText(v[2]);

/** An overlay the script may apply: every combination's credits, the rows in their shape, nothing carrying markup that runs. */
export function isOverlay(body: string): boolean {
  const o = objectOf(body);
  if (o === null) return false;
  const { roads, hours, at, credits, kreise, warnAt } = o;
  if (!Array.isArray(roads) || !roads.every(isRoadRow) || !Array.isArray(hours) || (at !== null && !isText(at))) return false;
  if (!isObj(credits) || !LAYER_KEYS.every((k) => isText(credits[k]) && !UNSAFE.test(credits[k]))) return false;
  if (warnAt !== undefined && warnAt !== null && !(isText(warnAt) && /^\d{2}:\d{2}$/.test(warnAt))) return false;
  return kreise === null || (Array.isArray(kreise) && kreise.every(isKreisRow));
}

/** A geometry layer the script may put into the map: one `<g>` of the layer's class, paths, circles and same-site links only. */
export function isGeoLayer(kind: "rail" | "kreise", body: string): boolean {
  if (!body.startsWith(`<g class="lmap__${kind}"`) || !body.endsWith("</g>") || UNSAFE.test(body)) return false;
  if ([...body.matchAll(/\shref="([^"]*)"/g)].some((m) => !/^\/[a-z]/.test(m[1] ?? ""))) return false;
  return [...body.matchAll(/<([a-zA-Z]+)[\s>/]/g)].every((m) => isOneOf(["g", "path", "circle", "a"], m[1]));
}

/** The CC BY-SA layer's payload: its licence, its stations, its credit block. */
export function isSaLayer(body: string): boolean {
  const o = objectOf(body);
  if (o === null || o["license"] !== SA_LICENCE || !isText(o["credits"]) || UNSAFE.test(o["credits"])) return false;
  return Array.isArray(o["stations"]) && o["stations"].every(isDelayRow);
}

/** The home's figure: one live map, under the home's id, nothing that runs. */
export const isHomeFigure = (body: string): boolean =>
  body.startsWith('<figure class="motorway__map motorway-overview lmap" id="lmap-home"') && body.endsWith("</figure>") && !UNSAFE.test(body);
