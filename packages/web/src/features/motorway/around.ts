/**
 * The answer of `getMotorwayAround` read against the road's junctions of `listMotorways`: the anchor, the items within the
 * radius (nearest first), the lamp and its reasons, the map's frame and line with its context, each already cut to the frame.
 */
import { typedJunction } from "../../blocks/junction-name.js";
import { anyText, arr, isObj, num } from "../../shared/json.js";
import { exitSlug } from "../../site/slug.js";
import type { Pt } from "../map/geometry.js";
import type { MapContext } from "../map/layers.js";
import type { Situation } from "../situation/situation.js";

export type Sense = "pos" | "neg";

/** A junction of the road, in road order, as `listMotorways road=…` lists it. */
export type AroundJunction = { readonly id: string; readonly type: "AS" | "AK" | "AD"; readonly no: string | null; readonly name: string; readonly lat: number; readonly lon: number };

type LL = { readonly lat: number; readonly lon: number };

type Lamp3 = "red" | "yellow" | "green" | "grey";

export type AroundItemKind = "closure" | "roadworks" | "jam" | "warning" | "parking" | "charging" | "service" | "camera" | "weather" | "dwd" | "message" | "bridge";

type Hazard = "fog" | "ice" | "rain" | "gusts" | "warning";

const HAZARDS: ReadonlySet<string> = new Set(["fog", "ice", "rain", "gusts", "warning"]);

export type AroundJam = {
  /** in: the position lies in the jam; behind: the jam lies behind in its direction; other: the opposite carriageway; ahead: its end lies ahead. */
  readonly where: "in" | "behind" | "other" | "ahead" | null;
  readonly lastExit: number | null;
  readonly lastRest: string | null;
  readonly toEndM: number | null;
  readonly toEndMin: number | null;
  readonly weather: { readonly hazard: Hazard | null; readonly source: "dwd" | "road" } | null;
  readonly dark: boolean;
};

export type AroundItem = {
  readonly kind: AroundItemKind;
  /** The row's key as the page's own reads name it (a parking or charging site id, a situation id); null when the API names none. */
  readonly id: string | null;
  /** Signed metres along the road from the anchor, positive towards the road's last junction (`along`). */
  readonly along: number | null;
  readonly name: string | null;
  readonly metres: number;
  readonly side: Sense | null;
  readonly j: number | null;
  readonly lat: number;
  readonly lon: number;
  readonly situation: Situation | null;
  readonly jam: AroundJam | null;
};

/** The answer, its exit ids resolved to the junctions' places in road order. */
export type Around = {
  readonly road: string;
  readonly onRoad: boolean;
  readonly radiusKm: number;
  readonly at: LL;
  readonly anchor: LL;
  readonly nearest: LL & { readonly offM: number };
  readonly entry: { readonly j: number; readonly metres: number } | null;
  readonly near: number | null;
  readonly next: { readonly j: number; readonly metres: number } | null;
  readonly piece: { readonly lo: number; readonly hi: number } | null;
  readonly stretch: { readonly lo: number; readonly hi: number } | null;
  readonly other: { readonly road: string; readonly metres: number } | null;
  readonly trip: { readonly dir: Sense; readonly end: number; readonly jams: number; readonly delayS: number } | null;
  readonly lamp: { readonly lamp: "red" | "amber" | "green"; readonly reasons: readonly { readonly reason: string; readonly lamp: "red" | "amber" | "green"; readonly count: number }[] };
  readonly items: readonly AroundItem[];
  /** The answer's counts by the filter's kinds (`REF_KIND`; a kind the filter has none of, `_`). */
  readonly counts: ReadonlyMap<string, number>;
  readonly picked: boolean;
  readonly outside: boolean;
  readonly junctions: readonly AroundJunction[];
  readonly shields: readonly { readonly road: string; readonly j: number; readonly segment: string | null; readonly lamp: Lamp3; readonly asOf: boolean }[];
  readonly frame: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly line: readonly (readonly (LL & { readonly junction: boolean })[])[];
  readonly context: MapContext | null;
  /** Below a radius of 25 km: VG250's border lines that meet the frame, by kind (frame km); [] from 25 km. */
  readonly vg250: readonly { readonly kind: string; readonly runs: readonly (readonly Pt[])[] }[];
};

const ll = (v: unknown): LL | null => {
  if (!isObj(v)) return null;
  const lat = num(v["lat"]);
  const lon = num(v["lon"]);
  return lat === null || lon === null ? null : { lat, lon };
};

const pt = (v: unknown): Pt | null => {
  if (!isObj(v)) return null;
  const x = num(v["x"]);
  const y = num(v["y"]);
  return x === null || y === null ? null : { x, y };
};

const pts = (v: unknown): Pt[] => arr(v).flatMap((p) => pt(p) ?? []);

const TYPE: Readonly<Record<string, AroundJunction["type"]>> = { junction: "AS", interchange: "AK", triangle: "AD" };

const KINDS: ReadonlySet<string> = new Set(["closure", "roadworks", "jam", "warning", "parking", "charging", "service", "camera", "weather", "dwd", "message", "bridge"]);

/** The API's kind names where the block's own differ: a road-weather station is `roadWeather` there, `weather` here. */
const KIND_OF_API: Readonly<Record<string, AroundItemKind>> = { roadWeather: "weather" };

const LAMP3: Readonly<Record<string, Lamp3>> = { red: "red", amber: "yellow", green: "green" };

const JAM_PLACES: ReadonlySet<unknown> = new Set(["in", "behind", "other", "ahead"]);

/** The weather a jam lies in, by its source (the DWD's warning or the road's station); null for any other. */
function jamWeatherOf(w: unknown): AroundJam["weather"] {
  if (!isObj(w) || (w["source"] !== "dwd" && w["source"] !== "road")) return null;
  return { hazard: HAZARDS.has(anyText(w["hazard"]) ?? "") ? (w["hazard"] as Hazard) : null, source: w["source"] };
}

/** An item's jam as the answer states it, its junctions by `jOf`; null for an item without one. */
function aroundJamOf(v: unknown, jOf: (exitId: unknown) => number | null): AroundJam | null {
  if (!isObj(v)) return null;
  return {
    where: JAM_PLACES.has(v["where"]) ? (v["where"] as AroundJam["where"]) : null,
    lastExit: jOf(v["lastExit"]),
    lastRest: anyText(v["lastRest"]),
    toEndM: num(v["toEndM"]),
    toEndMin: num(v["toEndMin"]),
    weather: jamWeatherOf(v["weather"]),
    dark: v["dark"] === true,
  };
}

/** The road's junctions of `listMotorways road=…` (its `exits`), in road order; [] when the answer holds none. */
export function aroundJunctionsOf(list: unknown, road: string): AroundJunction[] {
  const row = arr(list).find((x) => isObj(x) && x["road"] === road);
  return arr(isObj(row) ? row["exits"] : null).flatMap((x) => {
    if (!isObj(x)) return [];
    const id = anyText(x["id"]);
    const name = anyText(x["name"]);
    const at = ll(x);
    const type = TYPE[anyText(x["kind"]) ?? ""];
    return id === null || name === null || at === null || type === undefined ? [] : [{ id, type, no: anyText(x["number"]), name, ...at }];
  });
}

/**
 * The answer's `data` with its exit ids resolved against the road's junctions; null when it is not one (a missing
 * required field, or an exit id the road does not list where one is required).
 */
export function aroundOf(road: string, data: unknown, junctions: readonly AroundJunction[], dir: Sense | null = null): Around | null {
  if (!isObj(data)) return null;
  const at = ll(data["at"]);
  const anchor = ll(data["anchor"]);
  const nearest = ll(data["nearest"]);
  const offM = isObj(data["nearest"]) ? num(data["nearest"]["offM"]) : null;
  const radiusM = num(data["radiusM"]);
  if (at === null || anchor === null || nearest === null || offM === null || radiusM === null || typeof data["onRoad"] !== "boolean") return null;
  const idx = new Map(junctions.map((j, i) => [j.id, i]));
  const jOf = (v: unknown): number | null => (typeof v === "string" ? (idx.get(v) ?? null) : null);
  const span = (v: unknown): { lo: number; hi: number } | null => {
    if (!isObj(v)) return null;
    const a = jOf(v["fromExit"]);
    const b = jOf(v["toExit"]);
    return a === null || b === null ? null : { lo: Math.min(a, b), hi: Math.max(a, b) };
  };
  const withM = (v: unknown): { j: number; metres: number } | null => {
    if (!isObj(v)) return null;
    const j = jOf(v["exitId"]);
    const metres = num(v["metres"]);
    return j === null || metres === null ? null : { j, metres };
  };
  const tripV = data["trip"];
  const tripEnd = isObj(tripV) ? jOf(tripV["endExit"]) : null;
  const tripDir = isObj(tripV) ? tripV["direction"] : null;
  // the trip's direction is the address's (asked as a compass, answered as asked): its sense on this road is `dir`
  const tripSense: Sense | null = tripDir === "pos" || tripDir === "neg" ? tripDir : dir;
  const trip =
    isObj(tripV) && tripEnd !== null && tripSense !== null
      ? { dir: tripSense, end: tripEnd, jams: num(tripV["jams"]) ?? 0, delayS: num(tripV["delayS"]) ?? 0 }
      : null;
  const otherV = data["other"];
  const otherRoad = isObj(otherV) ? anyText(otherV["road"]) : null;
  const otherM = isObj(otherV) ? num(otherV["distanceM"]) : null;
  const lampV = isObj(data["lamp"]) ? data["lamp"] : {};
  const lampOf = (v: unknown): "red" | "amber" | "green" => (v === "red" || v === "amber" ? v : "green");
  const items: AroundItem[] = arr(data["items"]).flatMap((x) => {
    if (!isObj(x)) return [];
    const named = anyText(x["kind"]) ?? "";
    const kind = KIND_OF_API[named] ?? (named === "weather" ? "" : named);
    const loc = ll(x["location"]);
    const metres = num(x["distanceM"]);
    if (!KINDS.has(kind) || loc === null || metres === null) return [];
    // a word of ViaFrei's own (API 2.22) only says the kind again, which the page says itself
    const name = x["nameBy"] === "viafrei" ? null : anyText(x["name"]);
    const side = x["side"] === "pos" || x["side"] === "neg" ? x["side"] : null;
    return [{ kind: kind as AroundItemKind, id: anyText(x["id"]), along: num(x["along"]), name, metres, side, j: jOf(x["exitId"]), ...loc, situation: isObj(x["situation"]) ? (x["situation"] as unknown as Situation) : null, jam: aroundJamOf(x["jam"], jOf) }];
  });
  const counts = new Map<string, number>();
  // by the filter's kinds, as the count line's `<data>` names them (the API's `closure` is the filter's `closures`)
  if (isObj(data["counts"]))
    for (const [k, n] of Object.entries(data["counts"])) {
      if (typeof n !== "number" || n <= 0) continue;
      const kind = KIND_OF_API[k] ?? (k === "weather" ? "" : k);
      const ref = KINDS.has(kind) ? (REF_KIND[kind as AroundItemKind] ?? "_") : "_";
      counts.set(ref, (counts.get(ref) ?? 0) + n);
    }
  const place = isObj(data["place"]) ? data["place"] : {};
  const shields = [...arr(data["crossings"]), ...arr(data["related"])].flatMap((x) => {
    if (!isObj(x)) return [];
    const r = anyText(x["road"]);
    const j = jOf(x["exitId"]);
    const o = isObj(x["otherExit"]) ? x["otherExit"] : null;
    const name = o === null ? null : anyText(o["name"]);
    if (r === null || j === null) return [];
    const lamp = LAMP3[anyText(x["lamp"]) ?? ""] ?? "grey";
    // the other road's page there, by the segment its own junction list writes (the type word is not part of it)
    return [{ road: r, j, segment: name === null ? null : exitSlug({ no: anyText(o?.["number"]) ?? null, name: typedJunction(name)?.name ?? name }), lamp, asOf: x["lampStale"] === true }];
  });
  const map = isObj(data["map"]) ? data["map"] : {};
  const fr = isObj(map["frame"]) ? map["frame"] : {};
  const frame = { x: num(fr["x"]), y: num(fr["y"]), w: num(fr["w"]), h: num(fr["h"]) };
  if (frame.x === null || frame.y === null || frame.w === null || frame.h === null || frame.w <= 0 || frame.h <= 0) return null;
  const line = arr(map["line"]).map((ch) => arr(ch).flatMap((p) => {
    const q = ll(p);
    return q === null ? [] : [{ ...q, junction: isObj(p) && p["junction"] === true }];
  }));
  const cx = isObj(map["context"]) ? map["context"] : null;
  const context =
    cx === null
      ? null
      : {
          towns: arr(cx["towns"]).flatMap((t) => {
            const q = pt(t);
            const name = isObj(t) ? anyText(t["name"]) : null;
            return q === null || name === null ? [] : [{ name, ...q, pop: (isObj(t) ? num(t["pop"]) : null) ?? 0 }];
          }),
          network: new Map(arr(cx["network"]).flatMap((n) => (isObj(n) && typeof n["road"] === "string" ? [[n["road"], arr(n["chains"]).map(pts)] as const] : []))),
          streets: isObj(cx["streets"]) ? { classes: arr(cx["streets"]["classes"]).flatMap((c) => (isObj(c) && typeof c["cls"] === "number" && typeof c["d"] === "string" ? [{ cls: c["cls"], d: c["d"] }] : [])) } : null,
        };
  const vg250 = arr(map["vg250"]).flatMap((b) => (isObj(b) && typeof b["kind"] === "string" ? [{ kind: b["kind"], runs: arr(b["runs"]).map(pts) }] : []));
  return {
    road,
    onRoad: data["onRoad"],
    radiusKm: radiusM / 1000,
    at,
    anchor,
    nearest: { ...nearest, offM },
    entry: withM(data["entry"]),
    near: isObj(data["near"]) ? jOf(data["near"]["exitId"]) : null,
    next: withM(data["next"]),
    piece: span(data["piece"]),
    stretch: span(data["stretch"]),
    other: otherRoad === null || otherM === null ? null : { road: otherRoad, metres: otherM },
    trip,
    lamp: { lamp: lampOf(lampV["lamp"]), reasons: arr(lampV["reasons"]).flatMap((r) => (isObj(r) && typeof r["reason"] === "string" && typeof r["count"] === "number" ? [{ reason: r["reason"], lamp: lampOf(r["lamp"]), count: r["count"] }] : [])) },
    items,
    counts,
    picked: place["picked"] === true,
    outside: place["outside"] === true,
    junctions,
    shields,
    frame: frame as Around["frame"],
    line,
    context,
    vg250,
  };
}

/** The row's kind class the shell's type filter hides it by (the platform's `AROUND_REF_KIND`); a rest area has none. */
export const REF_KIND: Readonly<Record<AroundItemKind, string | null>> = {
  closure: "closures",
  roadworks: "roadworks",
  jam: "jams",
  warning: "warnings",
  parking: "parking",
  charging: "charging",
  service: null,
  camera: "cameras",
  weather: "roadweather",
  dwd: "weather",
  message: "messages",
  bridge: "bridges",
};
