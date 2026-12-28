/**
 * A motorway page's choice (#892), read in the web from the API's junctions (`/v1/motorways?road=`, each exit with its
 * `order` and `km`) as the main app's digest read it from its own register (`filterOf`, `filterPath`): the stretch and
 * the direction are PATH segments (`nesselwang-to-kempten`, `exit-138-nesselwang`, `towards-wuerzburg`), or the form's
 * fields (`from`, `to`: junction slugs; `dir`: pos/neg), answered with the stretch's own path. A segment that names no
 * junction of this road is ignored, never guessed (`nothing`: none does); the whole road is no stretch.
 *
 * The API's stretch is `from_exit`/`to_exit` (exit ids) and its carriageway a compass `direction`: the sense "pos"
 * (towards the road's last junction) is the compass of the line from its first junction to its last, by the larger of
 * the two differences (north/south by latitude, east/west by longitude); "neg" its opposite.
 */
import { junctionSlugs, exitSlug, readStretch, stretchSlug, towardsSlug } from "../site/slug.js";
import { isObj, num } from "../shared/json.js";

/** One junction of the API's register, in the road's order (`MotorwayExit`). */
export type ChoiceJunction = { readonly id: string; readonly number: string | null; readonly name: string; readonly lat: number; readonly lon: number; readonly km: number | null; readonly order: number };

export type Sense = "pos" | "neg";
type Compass = "north" | "east" | "south" | "west";

export type MotorwayChoice = {
  /** The stretch, as junction indexes in the road's order (lo ≤ hi); null: the whole road. */
  readonly stretch: { readonly lo: number; readonly hi: number } | null;
  readonly dir: Sense | null;
  /** The address has segments and not one of them names anything on this road. */
  readonly nothing?: true;
  /** The choice's path tail below the road's page: "" for none, `/a-to-b`, `/exit-…`, `/towards-…` after it. */
  readonly path: string;
  /** The API's query of the choice (`getMotorwayConditions`; `listMotorwayFuelOptions` takes its stretch alone). */
  readonly query: { readonly from_exit?: string; readonly to_exit?: string; readonly direction?: Compass };
};

/** The junction's name as the exit pages slug it (`junctionSlug`): the AS/AK/AD prefix left out. */
const bare = (name: string): string => name.replace(/^(?:AS|AK|AD|AD\.|AK\.)\s+/u, "");

/** The register's junctions of one road from a `/v1/motorways?road=` answer, in the road's order; null for another shape. */
export function choiceJunctionsOf(data: unknown, road: string): readonly ChoiceJunction[] | null {
  if (!Array.isArray(data)) return null;
  const row: unknown = (data as readonly unknown[]).find((x) => isObj(x) && x["road"] === road);
  if (!isObj(row) || !Array.isArray(row["exits"])) return null;
  const out = row["exits"].flatMap((j): ChoiceJunction[] => {
    if (!isObj(j) || typeof j["id"] !== "string" || typeof j["name"] !== "string") return [];
    const order = num(j["order"]);
    const lat = num(j["lat"]);
    const lon = num(j["lon"]);
    // a junction the road's register does not hold (no order) is on no stretch
    if (order === null || lat === null || lon === null) return [];
    return [{ id: j["id"], number: typeof j["number"] === "string" ? j["number"] : null, name: bare(j["name"]), lat, lon, km: num(j["km"]), order }];
  });
  return out.sort((a, b) => a.order - b.order);
}

/** The slugs of the road's junctions and each one's own segment, in the road's order (the digest's `routeSlugs`). */
export function routeSlugs(js: readonly ChoiceJunction[]): { readonly slugs: readonly string[]; readonly exits: readonly string[] } {
  const input = js.map((j) => ({ no: j.number, name: j.name }));
  return { slugs: junctionSlugs(input), exits: input.map(exitSlug) };
}

/** The direction segment of each sense: towards the last junction (pos) or the first (neg). */
export function towardsOf(slugs: readonly string[]): Readonly<Record<Sense, string>> | null {
  const first = slugs[0];
  const last = slugs[slugs.length - 1];
  return first === undefined || last === undefined || first === last ? null : { pos: towardsSlug(last), neg: towardsSlug(first) };
}

/** The compass of a sense on this road (see the module's note); null for a road of fewer than two junctions. */
function compassOf(js: readonly ChoiceJunction[], sense: Sense): Compass | null {
  const a = js[0];
  const b = js[js.length - 1];
  if (a === undefined || b === undefined || a === b) return null;
  const dLat = b.lat - a.lat;
  // a degree of longitude is about two thirds of a degree of latitude at Germany's latitudes
  const dLon = (b.lon - a.lon) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const pos: Compass = Math.abs(dLat) >= Math.abs(dLon) ? (dLat >= 0 ? "north" : "south") : dLon >= 0 ? "east" : "west";
  const opposite: Readonly<Record<Compass, Compass>> = { north: "south", south: "north", east: "west", west: "east" };
  return sense === "pos" ? pos : opposite[pos];
}

/** What the address asks: the path segments (`stretch`, `towards`) or the form's fields (`from`, `to`, `dir`). */
export type ChoiceAsk = { readonly stretch?: string | null; readonly towards?: string | null; readonly from?: string | null; readonly to?: string | null; readonly dir?: string | null };

/** The choice an address names on this road's junctions (the digest's `filterOf` and `filterPath`). */
export function choiceOf(js: readonly ChoiceJunction[], q: ChoiceAsk): MotorwayChoice {
  const { slugs, exits } = routeSlugs(js);
  const idx = (v: string | null | undefined): number | null => {
    if (v === undefined || v === null) return null;
    // LEGACY (#898): a BASt location code of a pre-#892 address, the last part of the register's exit id
    const i = /^\d{1,6}$/u.test(v) ? js.findIndex((j) => j.id.endsWith(`:${v}`)) : slugs.indexOf(v);
    return i < 0 ? null : i;
  };
  const read = q.stretch === undefined || q.stretch === null ? null : readStretch(q.stretch, slugs, exits);
  const a = read !== null ? read.a : idx(q.from);
  const b = read !== null ? read.b : idx(q.to);
  const last = js.length - 1;
  const span = a === null && b === null ? null : { lo: Math.min(a ?? 0, b ?? last), hi: Math.max(a ?? 0, b ?? last) };
  const whole = span === null || (span.lo === 0 && span.hi === last);
  const stretch = whole ? null : span;
  const ends = towardsOf(slugs);
  const t = q.towards ?? null;
  const dir: Sense | null = t !== null && ends !== null ? (t === ends.pos ? "pos" : t === ends.neg ? "neg" : null) : q.dir === "pos" || q.dir === "neg" ? q.dir : null;
  const parts: string[] = [];
  if (stretch !== null) {
    const seg = stretch.lo === stretch.hi ? exits[stretch.lo] : slugs[stretch.lo] !== undefined && slugs[stretch.hi] !== undefined ? stretchSlug(slugs[stretch.lo]!, slugs[stretch.hi]!) : undefined;
    if (seg !== undefined) parts.push(seg);
  }
  if (dir !== null && ends !== null) parts.push(ends[dir]);
  const nothing = dir === null && read === null && ((q.stretch ?? null) !== null || t !== null);
  const compass = dir === null ? null : compassOf(js, dir);
  const from = stretch === null ? undefined : js[stretch.lo]?.id;
  const to = stretch === null ? undefined : js[stretch.hi]?.id;
  return {
    stretch,
    dir,
    ...(nothing ? { nothing } : {}),
    path: parts.map((p) => `/${p}`).join(""),
    query: { ...(from === undefined ? {} : { from_exit: from }), ...(to === undefined ? {} : { to_exit: to }), ...(compass === null ? {} : { direction: compass }) },
  };
}

/** The address's segments below the road (`rest`): a stretch or an exit first, a direction after it or alone. */
export function segmentsAsk(segments: readonly string[]): ChoiceAsk {
  const [s0, s1] = segments;
  if (s0 === undefined) return {};
  if (s1 === undefined && s0.startsWith("towards-")) return { towards: s0 };
  return { stretch: s0, ...(s1 === undefined ? {} : { towards: s1 }) };
}
