/** Every motorway's path from the lines answer (`/v1/map/layers/motorways`: chains of BASt LCL points at full resolution). */
import { arr, isNum, isObj, objs } from "../../shared/json.js";
import { simplifyPts } from "../map/geometry.js";
import { frameOf } from "../map/projection.js";
import { MAP_TOLERANCE_KM } from "./rules.js";

/** One chain of `[lon, lat]` positions as a path in whole kilometres; "" when fewer than two points remain. */
function chainPath(coords: unknown): string {
  const full = arr(coords).flatMap((c) => (Array.isArray(c) && isNum(c[0]) && isNum(c[1]) ? [frameOf(c[1], c[0])] : []));
  const whole = simplifyPts(full, MAP_TOLERANCE_KM).map((p) => `${String(Math.round(p.x))} ${String(Math.round(p.y))}`);
  const steps = whole.filter((p, i) => p !== whole[i - 1]);
  return steps.length < 2 ? "" : `M${steps.join("L")}`;
}

const pathMemo = new WeakMap<object, ReadonlyMap<string, string>>();

/** Every motorway's path by its number, built once per answer the site holds. A road with no chain to draw is left out. */
export function pathsOf(data: unknown): ReadonlyMap<string, string> {
  if (!isObj(data)) return new Map();
  const held = pathMemo.get(data);
  if (held !== undefined) return held;
  const out = new Map<string, string>();
  for (const { properties, geometry } of objs(data["features"])) {
    if (!isObj(properties) || !isObj(geometry) || geometry["type"] !== "MultiLineString") continue;
    const road = properties["road"];
    if (typeof road !== "string" || !/^A\d{1,3}$/u.test(road)) continue;
    const d = arr(geometry["coordinates"]).map(chainPath).join("");
    if (d !== "") out.set(road, (out.get(road) ?? "") + d);
  }
  pathMemo.set(data, out);
  return out;
}
