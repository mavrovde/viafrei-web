/**
 * The motorway page's "around you" block, written here from viafrei-api's `getMotorwayAround` answer and the road's
 * junctions of `listMotorways`. A port of the platform's renderer (`presentation/motorway-around-html.ts`): the same
 * markup — the head line, the position, the way to the road, the radius map with its context, legend and twin line,
 * the count, the line of which view the lists below follow, and the list — from the same figures, which the API now
 * computes and this file only writes. Its words are the platform's (`copy/motorway-around.json`, a generated copy).
 *
 * What the answer gives and this file draws, never judges: the anchor, the items within the radius (nearest first),
 * the radius as a stretch, the Ampel's lamp and reasons, the map's frame and line, and the frame's context (towns,
 * other motorways, streets, small-radius borders), each already cut to the frame. Pure; every value is escaped here.
 */
import { isWarningsFamily } from "../site/summary-credit.js";
import { esc } from "@viafrei/design";
import AROUND_COPY from "./copy/motorway-around.json" with { type: "json" };
import { VG2500_CREDIT_DE } from "../generated/vg2500.js";
import { SETTINGS } from "../lib/settings.js";
import type { Attribution } from "../home/germany-now.js";
import { creditLine } from "../home/tiles-render.js";
import { MOTORWAY_REGISTER, motorwayExitPath, motorwayPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { withEntryLink } from "../site/source-entry.js";
import { exitSlug } from "../site/slug.js";
import { typedJunction } from "./junction-name.js";
import { atOf, berlinWhen, contextOf, staleSourcesHtml, type BlockRead, readAt } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { familiesOfSituation, greenText, lampedNow, titleHtml, whatLine, whereHtml, type Situation } from "./entry.js";
import { mapLink } from "./map-app.js";
import { clipPolyline, contextSources, frameNum, pointBox, renderContext, safe, type MapContext, type Pt, type Rect, type ShieldLink } from "./map-context.js";
import { distanceText } from "./place-fuel.js";
import { ampelHowHtml, ampelSvgHtml } from "./motorway-ampel-parts.js";
import { frameOf } from "./state-map.js";
import { eventHtml } from "./weather-words.js";
import { showsOriginal } from "../i18n/original.js";

type Copy = (typeof AROUND_COPY.langs)["de"];
const COPY = AROUND_COPY.langs as Readonly<Record<Lang, Copy>>;

/** At most this many items listed; the count line counts every one (`WEB_AROUND_LIST_MAX`, the platform's 30 by default). */
export const AROUND_LIST_MAX = SETTINGS.aroundListMax;
/** The IP approximation is an area of this radius, never a pin (the platform's `IP_AREA_M`). */
export const IP_AREA_KM = 5;
/** The jam's reference speed for "Stauende in etwa …, rund … Min." (the platform's `REFERENCE_KMH`). */
export const REFERENCE_KMH = 100;

export type AroundHow = "browser" | "ip" | "manual" | "saved";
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

/** The view the block is written for: how the position was found, the radius asked, and what the lists below follow. */
export type AroundView = {
  readonly how: AroundHow;
  readonly radius: { readonly km: number; readonly fallback: boolean };
  readonly dir?: Sense | null;
  readonly chosen?: { readonly lo: number; readonly hi: number } | null;
  readonly mainFollows?: boolean;
  /**
   * #901 review 2: the radius holds no junction, so the lists below are the whole road's — the page's own, which the
   * island puts back (no main read: the whole-road main drawn with the position is Release B).
   */
  readonly wholeShown?: boolean;
  readonly chosenInside?: boolean;
  readonly reset?: boolean;
  /** The live reports could not be read now (the answer is stale or partial). */
  readonly liveUnavailable?: boolean;
};

// ---------------------------------------------------------------------------
// The answer, read
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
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
  return { hazard: HAZARDS.has(str(w["hazard"]) ?? "") ? (w["hazard"] as Hazard) : null, source: w["source"] };
}

/** An item's jam as the answer states it, its junctions by `jOf`; null for an item without one. */
function aroundJamOf(v: unknown, jOf: (exitId: unknown) => number | null): AroundJam | null {
  if (!isObj(v)) return null;
  return {
    where: JAM_PLACES.has(v["where"]) ? (v["where"] as AroundJam["where"]) : null,
    lastExit: jOf(v["lastExit"]),
    lastRest: str(v["lastRest"]),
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
    const id = str(x["id"]);
    const name = str(x["name"]);
    const at = ll(x);
    const type = TYPE[str(x["kind"]) ?? ""];
    return id === null || name === null || at === null || type === undefined ? [] : [{ id, type, no: str(x["number"]), name, ...at }];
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
  const otherRoad = isObj(otherV) ? str(otherV["road"]) : null;
  const otherM = isObj(otherV) ? num(otherV["distanceM"]) : null;
  const lampV = isObj(data["lamp"]) ? data["lamp"] : {};
  const lampOf = (v: unknown): "red" | "amber" | "green" => (v === "red" || v === "amber" ? v : "green");
  const items: AroundItem[] = arr(data["items"]).flatMap((x) => {
    if (!isObj(x)) return [];
    const named = str(x["kind"]) ?? "";
    const kind = KIND_OF_API[named] ?? (named === "weather" ? "" : named);
    const loc = ll(x["location"]);
    const metres = num(x["distanceM"]);
    if (!KINDS.has(kind) || loc === null || metres === null) return [];
    // a word of ViaFrei's own (API 2.22) only says the kind again, which the page says itself
    const name = x["nameBy"] === "viafrei" ? null : str(x["name"]);
    const side = x["side"] === "pos" || x["side"] === "neg" ? x["side"] : null;
    return [{ kind: kind as AroundItemKind, id: str(x["id"]), along: num(x["along"]), name, metres, side, j: jOf(x["exitId"]), ...loc, situation: isObj(x["situation"]) ? (x["situation"] as unknown as Situation) : null, jam: aroundJamOf(x["jam"], jOf) }];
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
    const r = str(x["road"]);
    const j = jOf(x["exitId"]);
    const o = isObj(x["otherExit"]) ? x["otherExit"] : null;
    const name = o === null ? null : str(o["name"]);
    if (r === null || j === null) return [];
    const lamp = LAMP3[str(x["lamp"]) ?? ""] ?? "grey";
    // the other road's page there, by the segment its own junction list writes (the type word is not part of it)
    return [{ road: r, j, segment: name === null ? null : exitSlug({ no: str(o?.["number"]) ?? null, name: typedJunction(name)?.name ?? name }), lamp, asOf: x["lampStale"] === true }];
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
            const name = isObj(t) ? str(t["name"]) : null;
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

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

/** The platform's `fillCopy`: every `{name}` filled, a missing one an error (a template without its value is a bug). */
function fillCopy(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = vars[name];
    if (v === undefined) throw new Error(`motorway-around: '${template}' needs {${name}} and none was given`);
    return String(v);
  });
}
/** A template with HTML slots: the words escaped, the slots put in as given. */
export const fillHtml = (t: string, vars: Record<string, string | number>, html: Record<string, string>): string => {
  let s = safe(fillCopy(t, { ...vars, ...Object.fromEntries(Object.keys(html).map((k, n) => [k, `\u0000${String(n)}`])) }));
  Object.values(html).forEach((h, n) => (s = s.replace(`\u0000${String(n)}`, () => h)));
  return s;
};
const nameHtml = (n: string): string => `<span translate="no">${safe(n)}</span>`;
/** A junction as the page names it: "AS Kassel-Nord" on the German page, the junction word in the page's language elsewhere. */
export function junctionHtml(lang: Lang, j: Pick<AroundJunction, "type" | "name">): string {
  // the API names a junction whole, as the LCL signs it ("AS Düren"): the type is said once, never "AS AS Düren"
  const name = typedJunction(j.name)?.name ?? j.name;
  if (showsOriginal(lang)) return nameHtml(`${j.type} ${name}`);
  const c = COPY[lang];
  return safe(j.type === "AS" ? c.exit : c.interchange).replace("{n}", () => nameHtml(name));
}
/** The same words without markup, from the junction's values (an SVG text, a mark's label): escaped where written. */
export function junctionText(lang: Lang, j: Pick<AroundJunction, "type" | "name">): string {
  const name = typedJunction(j.name)?.name ?? j.name;
  if (showsOriginal(lang)) return `${j.type} ${name}`;
  const c = COPY[lang];
  return (j.type === "AS" ? c.exit : c.interchange).replace("{n}", () => name);
}
/** A junction with its number, as the position's divider names it (today's `junctionNamed`): "AS Düren (5)". */
export const junctionNumberedHtml = (lang: Lang, j: Pick<AroundJunction, "type" | "name" | "no">): string =>
  `${junctionHtml(lang, j)}${j.no === null || j.no === "" ? "" : ` (${nameHtml(j.no)})`}`;
const r2 = (v: number): string => (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, "");
/** A circle as two exact half arcs (the platform's `circlePath`). */
const circle = (c: Pt, r: number): string => {
  const R = Math.round(r * 100) / 100;
  return `M${r2(c.x - R)} ${r2(c.y)}a${r2(R)} ${r2(R)} 0 1 0 ${r2(2 * R)} 0a${r2(R)} ${r2(R)} 0 1 0 ${r2(-2 * R)} 0Z`;
};
const dotsAt = (r1: (v: number) => string, ps: readonly Pt[]): string => ps.map((p) => `M${r1(p.x)} ${r1(p.y)}h0`).join("");
export const metresBetween = (aLat: number, aLon: number, bLat: number, bLon: number): number => {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};
const COMPASS = (from: LL, to: LL): number => {
  const dy = to.lat - from.lat;
  const dx = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  const deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  return Math.round(deg / 45) % 8;
};
const kindIcon = (k: string): string => {
  const id = (AROUND_COPY.icons as Readonly<Record<string, string>>)[k];
  return id === undefined ? "" : `<svg class="mwi" aria-hidden="true" focusable="false"><use href="#${id}"/></svg>`;
};
const hasMotorwayPage = (road: string): boolean => MOTORWAY_REGISTER.includes(road);
/** The row's kind class the shell's type filter hides it by (the platform's `AROUND_REF_KIND`); a rest area has none. */
const REF_KIND: Readonly<Record<AroundItemKind, string | null>> = {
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

/** The "you are here" mark: a pin with its ring and halo; the IP approximation an area. */
export function youMarkSvg(you: Pt, u: number, how: AroundHow, areaKm: number): string {
  if (how === "ip") return `<g class="mwa-you mwa-you--area"><path class="mwa-area" d="${circle(you, Math.max(areaKm, u * 2.5))}"/></g>`;
  return `<g class="mwa-you"><path class="mwa-halo" d="${circle(you, u * 4.5)}"/><path class="mwa-pin" d="${circle(you, u * 2.5)}" stroke-width="${frameNum(u)(u * 0.9)}"/></g>`;
}
/** The legend line of the position: chosen by the key it was asked with, never by `how`. */
export function youLegendHtml(lang: Lang, how: AroundHow, picked: boolean): string {
  const c = COPY[lang].around;
  const text = picked ? c.chosenLabel : how === "browser" ? `${c.youLabel} (${c.howExact})` : how === "ip" ? `${c.youLabel} (${c.howIp})` : c.youLabel;
  return `<p class="mwa__legend"><span class="mw-key mw-key--you${how === "ip" ? " mw-key--youarea" : ""}" aria-hidden="true"></span>${safe(text)}</p>`;
}

/** The mark class of each kind; a message and a bridge are listed, never drawn. */
const MARK: Readonly<Record<AroundItemKind, string>> = {
  closure: "mw-closure",
  roadworks: "mw-roadworks",
  jam: "mw-jam",
  warning: "mwa-warning",
  parking: "mw-parking",
  charging: "mw-charging",
  service: "mwa-service",
  camera: "mw-camera",
  weather: "mw-weather",
  dwd: "mwa-dwd",
  message: "",
  bridge: "",
};
/** The radius map's legend: its key, its words and its kind's icon per drawn mark class, in this order. */
const AROUND_KEYS: readonly { readonly kind: AroundItemKind; readonly key: string; readonly icon: string | null }[] = [
  { kind: "closure", key: "mw-key--closure", icon: "closures" },
  { kind: "jam", key: "mw-key--jam", icon: "jams" },
  { kind: "warning", key: "mw-key--msg", icon: "warnings" },
  { kind: "dwd", key: "mw-key--msg", icon: "weather" },
  { kind: "weather", key: "mw-key--weather", icon: "roadweather" },
  { kind: "roadworks", key: "mw-key--roadworks", icon: "roadworks" },
  { kind: "parking", key: "mw-key--parking", icon: "parking" },
  { kind: "service", key: "mw-key--service", icon: null },
  { kind: "charging", key: "mw-key--charging", icon: "charging" },
  { kind: "camera", key: "mw-key--camera", icon: "cameras" },
];
function aroundKeyText(lang: Lang, kind: AroundItemKind): string {
  const m = COPY[lang].map;
  const k = COPY[lang].around.kinds;
  switch (kind) {
    case "closure":
    case "roadworks":
    case "jam":
    case "parking":
    case "charging":
    case "camera":
    case "weather":
      return m[kind];
    case "warning":
    case "service":
    case "dwd":
      return k[kind];
    default:
      return "";
  }
}
/** The legend of the radius map: one entry per class the SVG draws (the line, then each mark kind in `AROUND_KEYS`). */
export function aroundLegendHtml(lang: Lang, line: boolean, kinds: ReadonlySet<string>, streets = false): string {
  const m = COPY[lang].map;
  const li = [
    ...(line ? [`<li><span class="mw-key mw-key--line" aria-hidden="true"></span>${safe(m.junction)}</li>`] : []),
    ...(streets ? [`<li><span class="mw-key mw-key--streets" aria-hidden="true"></span>${safe(m.streets)}</li>`] : []),
    ...AROUND_KEYS.filter((x) => kinds.has(x.kind)).map((x) => `<li><span class="mw-key ${x.key}" aria-hidden="true"></span>${x.icon === null ? "" : kindIcon(x.icon)}${safe(aroundKeyText(lang, x.kind))}</li>`),
  ];
  return li.length === 0 ? "" : `<ul class="motorway__legend mwa__keys" aria-label="${safe(m.legend)}">${li.join("")}</ul>`;
}

/** The linked shields: one at each of this road's interchanges (and related contacts) in the answer, to the other road's page there. */
function shieldLinksOf(lang: Lang, a: Around): ShieldLink[] {
  const c = COPY[lang].crossings;
  const out: ShieldLink[] = [];
  for (const s of a.shields) {
    const j = a.junctions[s.j];
    if (j === undefined || !hasMotorwayPage(s.road)) continue;
    const href = `${motorwayPath(lang, s.road)}${s.segment === null ? "" : `/${s.segment}`}`;
    if (out.some((x) => x.href === href)) continue;
    const word = s.lamp === "grey" ? (s.asOf ? COPY[lang].stale : c.grey) : COPY[lang].ampelLamp[s.lamp];
    const plain = junctionText(lang, j);
    out.push({ road: s.road, at: frameOf(j.lat, j.lon), href, lamp: s.lamp, label: fillCopy(c.shield, { road: s.road, junction: plain, lamp: fillCopy(c.lamp, { lamp: word }) }) });
  }
  return out;
}

/**
 * The zoomed SVG: the context under everything, the line inside the frame, one mark per listed item, the radius, the
 * way on, and the position on top. `sources`: the register ids of what the SVG draws.
 */
export function aroundMapSvg(lang: Lang, a: Around, v: Pick<AroundView, "how">): { readonly svg: string; readonly sources: ReadonlySet<string>; readonly legend: string } {
  const c = COPY[lang].around;
  const vb = a.frame;
  const u = Math.max(vb.w, vb.h) / 110;
  const r1 = frameNum(u);
  const dots = (ps: readonly Pt[]): string => dotsAt(r1, ps);
  const sources = new Set<string>();
  const frame = { x0: vb.x, y0: vb.y, x1: vb.x + vb.w, y1: vb.y + vb.h };
  const inBox = (q: Pt, pad: number): boolean => q.x >= vb.x - pad && q.x <= vb.x + vb.w + pad && q.y >= vb.y - pad && q.y <= vb.y + vb.h + pad;
  const runs: string[] = [];
  const jPts: Pt[] = [];
  const linePts: Pt[] = [];
  for (const ch of a.line) {
    let run: Pt[] = [];
    const flush = (): void => {
      if (run.length > 1 && clipPolyline(run, frame).length > 0) runs.push(`M${run.map((z) => `${r1(z.x)} ${r1(z.y)}`).join("L")}`);
      run = [];
    };
    for (const p of ch) {
      const q = frameOf(p.lat, p.lon);
      if (inBox(q, 15)) {
        run.push(q);
        if (inBox(q, 0)) linePts.push(q);
        if (p.junction && inBox(q, 0)) jPts.push(q);
      } else flush();
    }
    flush();
  }
  if (runs.length > 0 || jPts.length > 0) sources.add("bast_lcl");
  const parts: string[] = [];
  const centre = frameOf(a.anchor.lat, a.anchor.lon);
  const ctxUnderAt = parts.length;
  parts.push("");
  parts.push(`<path class="mwa-radius" d="${circle(centre, a.radiusKm)}"/>`);
  if (runs.length > 0) parts.push(`<path class="mw-line" d="${runs.join("")}" stroke-width="${r1(u * 0.7)}"/>`);
  if (jPts.length > 0) parts.push(`<path class="mw-junctions" d="${dots(jPts)}" stroke-width="${r1(u * 0.35)}"/>`);
  const ctxOverAt = parts.length;
  parts.push("");
  const byKind = new Map<AroundItemKind, Pt[]>();
  for (const i of a.items) {
    if (MARK[i.kind] === "") continue;
    const q = frameOf(i.lat, i.lon);
    if (!inBox(q, 0)) continue;
    const l = byKind.get(i.kind) ?? [];
    l.push(q);
    byKind.set(i.kind, l);
  }
  for (const [kind, ps] of byKind) parts.push(`<path class="mwa-mark ${MARK[kind]}" d="${dots(ps)}" stroke-width="${r1(u * 1.4)}"/>`);
  if (byKind.has("service")) sources.add("bast_lcl");
  const you = frameOf(a.at.lat, a.at.lon);
  const avoid: Rect[] = [...linePts.map((q) => pointBox(q, u * 0.6)), ...[...byKind.values()].flat().map((q) => pointBox(q, u * 1.2))];
  const entryJ = a.entry === null ? undefined : a.junctions[a.entry.j];
  if (!a.onRoad && entryJ !== undefined) {
    const e = frameOf(entryJ.lat, entryJ.lon);
    const n = frameOf(a.nearest.lat, a.nearest.lon);
    parts.push(`<path class="mwa-way" d="M${r1(you.x)} ${r1(you.y)}L${r1(e.x)} ${r1(e.y)}" stroke-width="${r1(u * 0.5)}" stroke-dasharray="${r1(u * 1.2)} ${r1(u * 0.8)}"/>`);
    parts.push(`<path class="mwa-nearest" d="${dots([n])}" stroke-width="${r1(u * 1.2)}"/>`);
    parts.push(`<path class="mwa-entry" d="${dots([e])}" stroke-width="${r1(u * 1.8)}"/>`);
    const name = junctionText(lang, entryJ);
    parts.push(`<text class="mwa-entry-t" x="${r1(e.x + u * 1.5)}" y="${r1(e.y + u * 0.6)}" font-size="${r1(u * 2)}" translate="no">${safe(name)}</text>`);
    sources.add("bast_lcl");
    avoid.push(pointBox(e, u * 1.5), pointBox(n, u * 1.2), { x0: e.x + u * 1.2, y0: e.y - u * 1.8, x1: e.x + u * 1.8 + name.length * u * 1.2, y1: e.y + u * 1.2 });
  }
  const roadLink = (road: string): { readonly href: string; readonly label: string } | null => (hasMotorwayPage(road) ? { href: motorwayPath(lang, road), label: fillCopy(COPY[lang].badge, { road }) } : null);
  const ctx = renderContext({
    vb,
    u,
    mode: "zoomed",
    radiusKm: a.radiusKm,
    road: a.road,
    context: a.context,
    vg250: a.vg250,
    avoid,
    shieldLinks: shieldLinksOf(lang, a),
    roadLink,
  });
  parts[ctxUnderAt] = ctx.under;
  parts[ctxOverAt] = ctx.over;
  for (const id of contextSources(ctx.drawn)) sources.add(id);
  const youMark = youMarkSvg(you, u, v.how, Math.min(IP_AREA_KM, a.radiusKm));
  const body = ctx.linkedShields === "" ? parts.join("") + youMark : `<g aria-hidden="true">${parts.join("")}</g>${ctx.linkedShields}<g aria-hidden="true">${youMark}</g>`;
  const svg =
    `<svg class="motorway__svg mwa__svg" viewBox="${r1(vb.x)} ${r1(vb.y)} ${r1(vb.w)} ${r1(vb.h)}" role="${ctx.linkedShields === "" ? "img" : "group"}" aria-labelledby="mwa-map-t mwa-map-d" preserveAspectRatio="xMidYMid meet">` +
    `<title id="mwa-map-t">${safe(fillCopy(c.mapTitle, { road: a.road, r: a.radiusKm }))}</title>` +
    `<desc id="mwa-map-d">${safe(fillCopy(c.mapDesc, { road: a.road, r: a.radiusKm }))}</desc>` +
    body +
    `</svg>`;
  return { svg, sources, legend: aroundLegendHtml(lang, runs.length > 0, new Set(byKind.keys()), ctx.drawn.includes("mwc-streets")) };
}

// A facility's listed name, as the platform lists it: a placeholder ("0", "-", "n/a", a bare number) is no name; a
// routing country prefix and a trailing internal id are dropped; off the German page the kind word goes, and what is
// left is shown only when it is a name and not German prose.
const NOT_AVAILABLE = /^(?:n\s*\/?\s*a|k\.?\s*a\.?|undefined|null|none|nan|unbekannt|ohne\s+name|kein\s+name)$/iu;
const ONLY_PUNCTUATION = /^[\s\-–—_.·*#?|/\\]*$/u;
const BARE_NUMBER = /^[+-]?\d+(?:[.,]\d+)?$/u;
const COUNTRY_PREFIX = /^(?:DE|AT|BE|CH|CZ|DK|FR|LU|NL|PL)\s+[-–]\s+/u;
const TRAILING_ID = /\s*\(\s*\d+\s*\)$/u;
const KIND_PREFIX = /^(?:Tank- und Rastanlage|Rastanlage|Raststätte|Rasthof|Rastplatz|Parkplatz|PWC)\s+/u;
const ROAD_WORDS =
  /(?<![\p{L}\p{N}])(?:gesperrt|Sperrung|Vollsperrung|Teilsperrung|Stau|Baustelle|Ende|Beginn|Parkplatz|Rastplatz|Rastanlage|Raststätte|Raststaette|Rasthof|Ausfahrt|Auffahrt|Abfahrt|Einfahrt|Zufahrt|Fahrstreifen|Fahrbahn|Höhe|Anschlussstelle|Unfall|Arbeiten|Richtung)(?![\p{L}\p{N}])/iu;
const SENTENCE_WORDS = /[,;]|\b(?:RF|RiFa|FR|zw|bis|und|nach|von|Richtung|km|beide)\b/u;
const isPlaceholder = (name: string): boolean => {
  const t = name.replace(/\s+/gu, " ").trim();
  return ONLY_PUNCTUATION.test(t) || NOT_AVAILABLE.test(t) || BARE_NUMBER.test(t);
};
export function facilityName(lang: Lang, name: string | null): string | null {
  if (name === null || isPlaceholder(name)) return null;
  const t = name.trim();
  const cut = t.replace(COUNTRY_PREFIX, "").replace(TRAILING_ID, "").trim();
  const listed = isPlaceholder(cut) ? t : cut;
  if (showsOriginal(lang)) return listed;
  const own = listed.replace(KIND_PREFIX, "").trim();
  return own !== "" && !ROAD_WORDS.test(own) && !SENTENCE_WORDS.test(own) ? own : null;
}

/** One item of the list: its own words, its distance and side along the road, its junction, its map link. */
function itemHtml(lang: Lang, a: Around, i: AroundItem, n: number): string {
  const c = COPY[lang].around;
  const first = a.junctions[0];
  const last = a.junctions.at(-1);
  const to = i.side === "pos" ? last : i.side === "neg" ? first : undefined;
  const where = to === undefined ? safe(c.here) : safe(fillCopy(c.towards, { km: distanceText(lang, i.metres), to: to.name }));
  const j = i.j === null ? undefined : a.junctions[i.j];
  const at = j === undefined ? "" : ` · ${junctionHtml(lang, j)}`;
  const own = (name: string | null): string => (name === null || name.trim() === "" ? "" : ` · <span translate="no">${safe(name)}</span>`);
  const map = (): string => {
    const m = mapLink(lang, i.lat, i.lon);
    return m === "" ? "" : ` · ${m}`;
  };
  let head: string;
  const s = i.situation;
  if ((i.kind === "closure" || i.kind === "roadworks" || i.kind === "jam" || i.kind === "warning") && s !== null) {
    const w = whereHtml(lang, s);
    const delay = s.delayMin !== null && s.delayMin >= 1 ? ` · ${esc(fill(BLOCKS_COPY[lang].motorwayTop.delay, { m: s.delayMin }))}` : "";
    const m = s.location === null ? "" : mapLink(lang, s.location.lat, s.location.lon);
    head = `<strong>${esc(whatLine(lang, s))}</strong>${w === "" ? "" : ` · ${w}`}${delay}${m === "" ? "" : ` · ${m}`}`;
  } else if (i.kind === "dwd") head = `<strong>${safe(c.kinds.dwd)}</strong>${i.name === null || i.name.trim() === "" ? "" : ` · ${eventHtml(lang, i.name.trim())}`}${map()}`;
  else if (i.kind in c.kinds) head = `<strong>${safe((c.kinds as Readonly<Record<string, string>>)[i.kind] ?? "")}</strong>${own(i.kind === "parking" || i.kind === "service" ? facilityName(lang, i.name) : i.name)}${map()}`;
  else if (i.kind === "message") {
    // the publisher's German title, in the page's words where it only names a road and its direction
    const title = titleHtml(lang, i.name);
    const kind = `<strong>${safe(BLOCKS_COPY[lang].entries.kinds.other)}</strong>`;
    head = [kind, title].filter((x) => x !== "").join(" · ") + map();
  } else head = `<strong>${safe(COPY[lang].map.junction)}</strong>${own(i.name)}${map()}`;
  let jam = "";
  const x = i.jam;
  if (x !== null && x.where !== null) {
    if (x.where === "in") jam = safe(c.jamIn);
    else if (x.where === "behind") jam = safe(c.jamBehind);
    else if (x.where === "other") jam = safe(c.jamOther);
    else {
      const lj = x.lastExit === null ? undefined : a.junctions[x.lastExit];
      const exit = lj === undefined ? safe(c.noExit) : safe(fillCopy(c.lastExit, { junction: "\u0000" })).replace("\u0000", () => junctionHtml(lang, lj));
      const rest = x.lastRest === null ? null : facilityName(lang, x.lastRest);
      jam = `${safe(fillCopy(c.jamAhead, { km: distanceText(lang, x.toEndM ?? 0), min: x.toEndMin ?? 0, v: REFERENCE_KMH }))} · ${exit}${rest === null ? "" : ` · ${safe(fillCopy(c.lastRest, { name: rest }))}`}`;
    }
    jam = `<br><span class="mwa__jam">${jam}</span>`;
  }
  if (x !== null && x.where !== "behind" && x.where !== "other") {
    const w = x.weather;
    if (w !== null) {
      const what = w.source === "road" ? c.hazards.slippery : c.hazards[w.hazard ?? "warning"];
      jam += `<br><span class="mwa__weather"><strong>${safe(fillCopy(c.weatherAt, { what }))}</strong>${w.hazard === "fog" ? ` ${safe(COPY[lang].fog)}` : ""}</span>`;
    }
    if (x.dark) jam += `<br><span class="mwa__dark">${safe(c.dark)}</span>`;
  }
  const kind = REF_KIND[i.kind];
  return `<li class="mwa__item${kind === null ? "" : ` mwa__item--${kind}`}" id="${aroundAnchor(n)}">${head}<br><span class="mwa__pos">${where}${at}</span>${jam}</li>`;
}

/** An around item's anchor: its index in the list. */
export const aroundAnchor = (n: number): string => `mwa-i${String(n)}`;

/** The count line, which follows the shell's type filter: the figure a span of its own, every kind's count in a `<data>` value. */
export function aroundCountHtml(lang: Lang, kinds: readonly (string | null)[] | ReadonlyMap<string, number>, radiusKm: number): string {
  const c = COPY[lang].around;
  const by = new Map<string, number>();
  if (Array.isArray(kinds)) for (const k of kinds as readonly (string | null)[]) by.set(k ?? "_", (by.get(k ?? "_") ?? 0) + 1);
  else for (const [k, n] of kinds as ReadonlyMap<string, number>) if (n > 0) by.set(k, n);
  const total = [...by.values()].reduce((x, n) => x + n, 0);
  const value = [...by].map(([k, n]) => `${k}:${String(n)}`).join(" ");
  const [before = "", after = ""] = fillCopy(c.count.replace("{n}", "\u0000"), { r: radiusKm }).split("\u0000");
  const text = (t: string): string => (t === "" ? "" : safe(t));
  return `<p class="mwa__count" aria-live="polite">${text(before)}<span class="mwa__n">${String(total)}</span>${text(after)}<data class="mwa__by" value="${value}"></data></p>`;
}

/** The position's Ampel (`motorway-ampel-around`): the lamp, its reasons grouped by code, the scope line of the radius. */
export function aroundAmpelHtml(lang: Lang, a: Around, dir: Sense | null, now: Date, asOf: Date, readAt: Date): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const word = { red: "red", amber: "yellow", green: "green" } as const;
  const card = { red: "attention", amber: "info", green: "clear" } as const;
  const why: Readonly<Record<string, string>> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", weather_warning: "warning" };
  // the answer is kept for minutes: a closure that has begun since turns the lamp red here too
  const situations = a.items.flatMap((i) => (i.situation === null ? [] : [i.situation]));
  const lit = lampedNow({ lamp: a.lamp.lamp, lampReasons: a.lamp.reasons, situations }, now, readAt);
  const w = word[lit.lamp];
  const rows = lit.lampReasons
    .filter((x) => x.count > 0)
    .map((x) => {
      // a source out of sight is no warning, and its count is of sources, not of reports
      if (x.reason === "limited_sight") return { lamp: x.lamp, head: `<strong>${esc(c.sight.word)}</strong>`, html: `<strong>${esc(c.sight.word)}</strong>` };
      const what = `<strong>${esc(c.why[(why[x.reason] ?? "warning") as keyof typeof c.why])}</strong>`;
      const first = a.items.findIndex((i) => reasonOf(i) === x.reason);
      const text = `${what} · ${esc(fill(c.grouped, { n: x.count }))}`;
      // the line says how far the reason's nearest row lies from the position (the API's `distanceM`, along the road)
      const at = a.items[first];
      const pos = at === undefined ? "" : ` · ${esc(at.metres < 500 ? c.pos.here : fill(dir !== null ? c.pos.ahead : c.pos.away, { km: distanceText(lang, at.metres) }))}`;
      return { lamp: x.lamp, head: `${what}${pos}`, html: first >= 0 && first < AROUND_LIST_MAX ? `<a href="#${aroundAnchor(first)}">${text}</a>` : text };
    });
  const line = rows.length === 0 ? `<strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${esc(fill(greenText(lang, situations, now), { t: berlinWhen(lang, asOf, now) }))}` : `<strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${rows[0]?.head ?? ""}`;
  const scope = `${fill(dir !== null ? c.scope.aroundDir : c.scope.aroundBoth, { r: a.radiusKm })}${a.onRoad ? "" : ` ${c.scope.offRoad}`}`;
  const list = rows.length === 0 ? "" : `<ol class="ampel__why" id="ampela-why" aria-label="${esc(c.reasonsLabel)}">${rows.map((x) => `<li class="ampel__reason ampel__reason--${word[x.lamp]}">${x.html}</li>`).join("")}</ol>`;
  const twin = rows.length === 0 ? "ampela-why" : "ampela-line";
  return `<section class="pcard pcard--${card[lit.lamp]} ampel ampel--${w}" id="motorway-ampel-around" aria-labelledby="ampela-h"><header class="pcard__head"><h2 class="pcard__title ampel__title" id="ampela-h">${esc(fill(c.head, { road: a.road }))}</h2></header><div class="ampel__body">${ampelSvgHtml(lang, w, "ampela", "ampela-why")}<div class="ampel__text"><p class="ampel__line" id="${twin}">${line}</p><p class="motorway__note ampel__scope">${esc(scope)}</p>${list}</div></div>${ampelHowHtml(lang)}</section>`;
}
/** The Ampel reason code an item stands for (the conditions' codes), or null. */
function reasonOf(i: AroundItem): string | null {
  if (i.kind === "closure") return i.situation?.closureScope === "ramp" ? "ramp_closed" : "road_closed";
  if (i.kind === "jam") return "jam";
  if (i.kind === "roadworks") return "narrowing";
  if (i.kind === "warning") return "warning";
  if (i.kind === "dwd") return "weather_warning";
  return null;
}

/** The credit lines of the map's drawn sources and the listed items' families, from the answer's attributions. */
function creditsHtml(lang: Lang, read: BlockRead, ids: ReadonlySet<string>): string {
  const ctx = contextOf(lang, read);
  const seen = new Set<string>();
  const lines = read.meta.attribution.filter((x: Attribution) => ids.has(x.family) && !seen.has(x.family) && (seen.add(x.family), true)).map((x) => creditLine(ctx, x)).filter((x, i, all) => all.indexOf(x) === i);
  return staleSourcesHtml(lang, read, read.meta.attribution.filter((x) => ids.has(x.family))) + (ids.has("bkg_vg2500") ? withEntryLink(lang, VG2500_CREDIT_DE) : "") + lines.join("");
}

/** The block with no course to show: its head line and the plain note. */
export function aroundNoCourseHtml(lang: Lang, road: string, v: Pick<AroundView, "radius">): string {
  const c = COPY[lang].around;
  const fallback = v.radius.fallback ? `<p class="motorway__note mwa__fallback">${safe(fillCopy(c.fallback, { r: v.radius.km }))}</p>` : "";
  return `<section class="mwa" id="motorway-around" aria-labelledby="mwa-h"><h2 class="motorway__h2" id="mwa-h">${safe(fillCopy(c.head, { road }))}</h2>${fallback}<p class="motorway__note">${safe(COPY[lang].noCourse)}</p></section>`;
}

/** The block. */
export function renderMotorwayAround(lang: Lang, a: Around, v: AroundView, read: BlockRead, now: Date): string {
  const c = COPY[lang].around;
  const road = a.road;
  const js = a.junctions;
  const fallback = v.radius.fallback ? `<p class="motorway__note mwa__fallback">${safe(fillCopy(c.fallback, { r: v.radius.km }))}</p>` : "";
  const entryJ = a.entry === null ? null : (js[a.entry.j] ?? null);
  const nearJ = a.near === null ? null : (js[a.near] ?? null);
  const head = a.onRoad || entryJ === null ? fillHtml(c.head, { road }, {}) : fillHtml(c.headFrom, { road }, { junction: junctionHtml(lang, entryJ) });
  const who = a.picked ? c.chosenLabel : c.youLabel;
  const whereText = a.onRoad ? (nearJ === null ? null : fillHtml(c.onRoad, { road }, { junction: junctionHtml(lang, nearJ) })) : safe(fillCopy(c.offRoad, { road, km: distanceText(lang, a.nearest.offM) }));
  const where = whereText === null ? "" : `<p class="mwa__where mwa__you"><span class="mw-key mw-key--you${v.how === "ip" ? " mw-key--youarea" : ""}" aria-hidden="true"></span><strong>${safe(who)}:</strong> ${whereText}</p>`;
  const link = (lat: number, lon: number): string => {
    const m = mapLink(lang, lat, lon);
    return m === "" ? "" : ` · ${m}`;
  };
  const entryName = (j: AroundJunction): string => `<span translate="no">${safe(j.name)}</span>${j.no === null || j.no === "" ? "" : ` (<span translate="no">${safe(j.no)}</span>)`}`;
  const way =
    a.onRoad || entryJ === null || a.entry === null
      ? ""
      : `<ul class="mwa__way"><li>${safe(fillCopy(c.nearestPoint, { road, km: distanceText(lang, a.nearest.offM) }))}${link(a.nearest.lat, a.nearest.lon)}</li>` +
        `<li>${fillHtml(c.entry, { km: distanceText(lang, a.entry.metres) }, { junction: entryName(entryJ) })}${link(entryJ.lat, entryJ.lon)}</li></ul>`;
  const nextJ = !a.onRoad || a.next === null ? null : (js[a.next.j] ?? null);
  const nextLine = nextJ === null || a.next === null ? "" : `<p class="mwa__next">${fillHtml(c.nextEntry, { km: distanceText(lang, a.next.metres) }, { junction: `<span translate="no">${safe(nextJ.name)}</span>${nextJ.no === null || nextJ.no === "" ? "" : ` (${safe(nextJ.no)})`}` })}${link(nextJ.lat, nextJ.lon)}</p>`;
  const jl = (j: number): string => {
    const x = js[j];
    return x === undefined ? "" : junctionHtml(lang, x);
  };
  const piece = a.piece === null ? "" : `<p class="mwa__piece">${fillHtml(c.piece, { road }, { a: jl(a.piece.lo), b: jl(a.piece.hi) })}</p>`;
  const abroadJ = a.outside ? (entryJ ?? nearJ) : null;
  const abroad = abroadJ === null ? "" : `<p class="mwa__outside">${fillHtml(c.outside, {}, { junction: junctionHtml(lang, abroadJ) })}${link(abroadJ.lat, abroadJ.lon)}</p>`;
  const other = a.other === null ? "" : `<p class="mwa__other">${safe(fillCopy(c.other, { road: a.other.road, km: distanceText(lang, a.other.metres) }))} <a href="${safe(motorwayPath(lang, a.other.road))}">${safe(a.other.road)}</a></p>`;
  const twinJ = entryJ ?? nearJ;
  const twin = twinJ === null ? "" : `<p class="mwa__twin">${fillHtml(c.twin, { km: distanceText(lang, metresBetween(twinJ.lat, twinJ.lon, a.at.lat, a.at.lon)), dir: c.compass[COMPASS({ lat: twinJ.lat, lon: twinJ.lon }, a.at)] ?? "" }, { junction: junctionHtml(lang, twinJ) })}</p>`;
  const drawnMap = aroundMapSvg(lang, a, v);
  const credits = new Set<string>(drawnMap.sources);
  // the block names a warning by its kind, counts it in its lamp and says which jam lies in one: our summary in every language
  const warned = read.meta.attribution.map((x) => x.family).filter(isWarningsFamily);
  const jamWarned = a.items.some((i) => i.jam?.weather?.source === "dwd");
  for (const i of a.items) for (const f of i.kind === "dwd" ? warned : i.situation === null ? [i.kind === "service" ? "bast_lcl" : "autobahn"] : familiesOfSituation(i.situation)) credits.add(f);
  if (jamWarned) for (const f of warned) credits.add(f);
  const map = `<figure class="mwa__map">${drawnMap.svg}<figcaption>${drawnMap.legend}${youLegendHtml(lang, v.how, a.picked)}${twin}<div class="motorway__mapsrc">${creditsHtml(lang, read, credits)}</div></figcaption></figure>`;
  const listed = a.items.slice(0, AROUND_LIST_MAX);
  const order = a.items.some((i) => i.jam !== null) ? `<p class="motorway__note mwa__order">${safe(a.trip === null ? c.order : c.orderDir)}</p>` : "";
  const trip = (() => {
    const t = a.trip;
    const toJ = t === null ? undefined : js[t.dir === "pos" ? js.length - 1 : 0];
    const e = t === null ? undefined : js[t.end];
    if (t === null || toJ === undefined || e === undefined) return "";
    return `<p class="mwa__trip">${fillHtml(t.jams === 0 ? c.tripNone : c.trip, { to: toJ.name, n: t.jams, m: Math.round(t.delayS / 60) }, { end: junctionHtml(lang, e) })}</p>`;
  })();
  // the main block following the radius: its kinds' counts, the API's (every item within the radius); else the list's own
  const whole = v.wholeShown === true && a.stretch === null;
  const count = (v.mainFollows === true || whole) && a.stretch === null ? "" : aroundCountHtml(lang, v.mainFollows === true && a.counts.size > 0 ? a.counts : a.items.map((i) => REF_KIND[i.kind]), a.radiusKm);
  const list = a.items.length === 0 ? `<p class="motorway__none">${safe(fillCopy(c.none, { r: a.radiusKm }))}</p>` : `<ol class="mwa__list">${listed.map((i, n) => itemHtml(lang, a, i, n)).join("")}</ol>`;
  const more = a.items.length > listed.length ? `<p class="motorway__note mwa__more">${safe(fillCopy(c.more, { n: a.items.length - listed.length }))}</p>` : "";
  const chosen = v.chosen ?? null;
  const named = chosen !== null && js[chosen.lo] !== undefined && js[chosen.hi] !== undefined;
  const reset = v.reset === true ? `<p class="motorway__note mwa__reset" role="status">${safe(fillCopy(COPY[lang].outsideRadius, { r: a.radiusKm }))}</p>` : "";
  const inForce =
    reset +
    (named && v.mainFollows === true && v.chosenInside === true
      ? `<p class="motorway__note mwa__inforce">${fillHtml(c.inForceStretchRadius, { r: a.radiusKm }, { a: jl(chosen.lo), b: jl(chosen.hi) })}</p>`
      : whole
        ? `<p class="motorway__note mwa__inforce">${safe(fillCopy(c.inForceRadiusNone, { road, r: a.radiusKm }))}</p>`
      : named && v.mainFollows !== true
        ? `<p class="motorway__note mwa__inforce">${fillHtml(c.inForceStretch, {}, { a: jl(chosen.lo), b: jl(chosen.hi) })}</p>`
        : v.mainFollows !== true
          ? `<p class="motorway__note mwa__inforce">${safe(fillCopy(c.inForceWhole, { road }))}</p>`
          : a.stretch === null
            ? `<p class="motorway__note mwa__inforce">${safe(fillCopy(c.inForceRadiusNone, { road, r: a.radiusKm }))}</p>`
            : a.stretch.lo === a.stretch.hi
              ? `<p class="motorway__note mwa__inforce">${fillHtml(c.inForceRadiusOne, { r: a.radiusKm }, { a: jl(a.stretch.lo) })}</p>`
              : `<p class="motorway__note mwa__inforce">${fillHtml(c.inForceRadius, { r: a.radiusKm }, { a: jl(a.stretch.lo), b: jl(a.stretch.hi) })}</p>`);
  const live = v.liveUnavailable === true ? `<p class="motorway__note">${safe(c.liveUnavailable)}</p>` : "";
  const ampel = aroundAmpelHtml(lang, a, v.dir ?? null, now, atOf(read), readAt(read));
  return `<section class="mwa" id="motorway-around" aria-labelledby="mwa-h"${whole ? " data-mw-whole" : ""}>${ampel}<h2 class="motorway__h2" id="mwa-h">${head}</h2>${fallback}${abroad}${where}${nextLine}${piece}${way}${other}${trip}${map}${count}${inForce}${live}${order}${list}${more}</section>`;
}

/** The exit page of junction `j` of the road (its slug), for a row that links one. */
export const aroundExitPath = (lang: Lang, road: string, j: AroundJunction): string => motorwayExitPath(lang, road, exitSlug({ no: j.no, name: j.name }));
