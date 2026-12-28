/**
 * What the site may keep of a road's facts (`GET /v1/roads/{road}/facts`): all but its filling stations. The answer is
 * `private, no-store` for them alone (they come from a fuel source, whose answers are never stored); the towns, the
 * junctions, the charging sites, the car parks and the stored messages change with the road network. The kept answer
 * is written from the names below, so a field the API adds later is not kept before somebody has read it.
 */
import { arr, isObj, objs, strs } from "../shared/json.js";
import type { ApiEnvelope } from "./client.js";

type Row = Readonly<Record<string, unknown>>;
const DATA = ["road", "state", "permanent", "states", "towns", "junctionCount", "firstJunction", "lastJunction", "motorwayJunctions", "messages", "charging", "parking"] as const;
const META = ["requestId", "generatedAt", "language"] as const;
const NOTES = ["condition", "purpose"] as const;
/** The domain of the fuel sources, and of the charging ones: such a source is kept for the rows shown of it alone. */
const ENERGY = "energy";

const picked = (o: Row, names: readonly string[]): Row => Object.fromEntries(names.filter((k) => k in o).map((k) => [k, o[k]]));
const rowOf = (v: unknown): Row => (isObj(v) ? v : {});

/** The answer without its filling stations, their sources, those sources' notes and data times; one that is no such answer has no data. */
export function withoutFuel(e: ApiEnvelope<unknown>): ApiEnvelope<unknown> {
  const { data } = e;
  const meta = rowOf((e as { readonly meta?: unknown }).meta);
  if (!isObj(data)) return { data: null, meta: picked(meta, META) };
  const rows = new Set([data["charging"], data["parking"]].flatMap((v) => objs(rowOf(v)["nearest"])).map((x) => x["sourceFamily"]));
  const attribution = objs(meta["attribution"]).filter((a) => a["domain"] !== ENERGY || rows.has(a["family"]));
  // a kind's count is over all its sources: with one left out that may be among them, only a count of the rows listed stays
  const leftOut = attribution.length < objs(meta["attribution"]).length;
  const counted = Object.fromEntries(
    (["charging", "parking"] as const).flatMap((k) => {
      const v = data[k];
      return leftOut && isObj(v) && Number(v["total"]) > objs(v["nearest"]).length ? [[k, { ...v, total: null }]] : [];
    }),
  );
  const kept = new Set(attribution.map((a) => a["family"]));
  const byFamily = Object.entries(rowOf(meta["notesByFamily"]));
  // a note only a source left out states goes with it; one no source is named for stays
  const notesOf = (kind: string): readonly string[] => {
    const said = (of: boolean): ReadonlySet<string> => new Set(byFamily.filter(([f]) => kept.has(f) === of).flatMap(([, n]) => strs(rowOf(n)[kind])));
    const [stays, goes] = [said(true), said(false)];
    return strs(rowOf(meta["notes"])[kind]).filter((n) => stays.has(n) || !goes.has(n));
  };
  return {
    data: { ...picked(data, DATA), ...counted },
    meta: {
      ...picked(meta, META),
      asOf: null,
      attribution,
      freshness: arr(meta["freshness"]).filter((f) => kept.has(rowOf(f)["family"])),
      notes: Object.fromEntries(NOTES.map((k) => [k, notesOf(k)])),
      notesByFamily: Object.fromEntries(byFamily.filter(([f]) => kept.has(f))),
      warnings: [],
    },
  };
}
