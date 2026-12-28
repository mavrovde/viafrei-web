/** Small inputs for the tests of the fuel cards' decisions: an answer with the ruling's line and note, a station, and a cache that answers by path. Every station is SYNTHETIC. */
import type { ApiCache } from "../../src/api/cache.js";
import type { BlockRead } from "../../src/blocks/common.js";
import { MTSK_NOTE, TANKERKOENIG_CREDIT, TANKERKOENIG_URL } from "../../src/blocks/place-fuel.js";
import { answer, credit, hours } from "./motorway-decisions.js";

export type Row = Readonly<Record<string, unknown>>;
/** The ruling's own line. */
export const TK = { ...credit("tankerkoenig", TANKERKOENIG_CREDIT), sourceUrl: TANKERKOENIG_URL as never };
export const NOTES = { condition: [MTSK_NOTE], purpose: [] };
export const price = (fuel: unknown, priceEur: unknown, o: Row = {}): Row => ({ fuel, priceEur, reportedAt: hours(-1), current: true, ...o });
export const station = (id: string, o: Row = {}): Row => ({ id, slug: null, brand: id, name: null, address: null, distanceM: 1_000, openingState: "open", prices: [price("e5", 1.799)], ...o });
/** A fuel answer as it was read, with the ruling's line and note. */
export const fuelRead = (data: unknown, meta: Row = {}): BlockRead => answer(data, [TK], { meta: { notes: NOTES, ...meta } });

/** What the API says to a read: a whole read, or its state alone. */
/** `not-found`: the API's own word that it holds none. */
export type Said = BlockRead | "error" | "not-found";
/** A cache that answers by path and keeps what it was asked. */
export function cacheOf(says: (path: string, params: Row) => Said): { readonly cache: ApiCache; readonly asked: { readonly path: string; readonly params: Row; readonly opt: Row }[] } {
  const asked: { path: string; params: Row; opt: Row }[] = [];
  const get = (path: string, params: Row, opt: Row): Promise<unknown> => {
    asked.push({ path, params, opt });
    const r = says(path, params);
    return Promise.resolve(typeof r === "string" ? { state: r, ...(r === "not-found" ? { said: true } : {}) } : { state: r.stale ? "stale" : "fresh", ageMs: r.heldMs, envelope: { data: r.data, meta: r.meta, osmWithoutPrice: (r as unknown as Row)["osm"] } });
  };
  return { cache: { get } as unknown as ApiCache, asked };
}

/** The headers of a person's page asking for a fragment. */
export const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" };
/** How a card says it is to be asked again: the wait, the count and the head's step; "-" for none. */
export const refill = (html: string): string[] => ["refill", "polls", "head"].map((k) => new RegExp(`data-vf-${k}="(\\d+)"`, "u").exec(html)?.[1] ?? "-");
