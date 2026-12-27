/**
 * The road list the road sitemap and the road pages' robots BOTH read (viafrei-web#358): the API's road catalogue
 * (`GET /v1/catalogue/roads`), so that a road page is never `noindex` while the file lists it, nor indexable while it
 * does not.
 *
 * What a road page holds is its messages alone: the API knows no lasting fact of a Bundes- or Landesstraße (no towns
 * along it, no fuel, charging or parking), so its catalogue, a road with something in force or ended in the last seven
 * days, is still what decides. Once it lists a road for what lasts, the page and the file follow with no change here.
 */
import type { ApiCache } from "../api/cache.js";
import { readCatalogue, roadEntriesOf, SITEMAP_API_TIMEOUT_MS } from "./sitemap-api.js";

type RoadEntries = NonNullable<ReturnType<typeof roadEntriesOf>>;
/** The road list, `held` when the catalogue gave none now and this is the last one this process read whole. */
type RoadList = { readonly entries: RoadEntries; readonly held: boolean };

/** The last road list this process read whole. */
let heldRoads: RoadEntries | null = null;

/** The catalogue's road list, else the last one this process read; null when it never read one. */
export async function readRoads(cache: ApiCache, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<RoadList | null> {
  const rows = await readCatalogue(cache, "roads", timeoutMs);
  const entries = rows === null ? null : roadEntriesOf(rows);
  if (entries === null) return heldRoads === null ? null : { entries: heldRoads, held: true };
  heldRoads = entries;
  return { entries, held: false };
}

/** Whether the list holds a road's page (`b51`, `nw/l249`); null while no list was read. */
export async function roadIsListed(cache: ApiCache, id: string, timeoutMs?: number): Promise<boolean | null> {
  const list = await readRoads(cache, timeoutMs);
  return list === null ? null : list.entries.some((e) => e.id === id);
}

/** Forget the held road list (tests: each starts from an empty process). */
export function clearHeldRoads(): void {
  heldRoads = null;
}
