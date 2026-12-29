/**
 * The road list the road sitemap and the road pages' robots BOTH read (viafrei-web#358): the API's road catalogue
 * (`GET /v1/catalogue/roads`), so that a road page is never `noindex` while the file lists it, nor indexable while it
 * does not.
 *
 * The list holds the lasting roads alone (`permanent`: a course of junctions and towns, or a message ever stored that
 * names a place), so no address of the file drops out when the traffic changes. A road the catalogue lists only while
 * something is reported on it has a page, but is in neither. An answer without one lasting road is no list.
 */
import type { ApiCache } from "../api/cache.js";
import { readCatalogue, roadEntriesOf, SITEMAP_API_TIMEOUT_MS } from "./sitemap-api.js";
import { sitemapOutdated } from "./sitemap-held.js";

type RoadEntries = NonNullable<ReturnType<typeof roadEntriesOf>>;
/** The road list, `held` when the catalogue gave none now and this is the last one this process read whole. */
type RoadList = { readonly entries: RoadEntries; readonly held: boolean };

/** The last road list this process read whole. */
let heldRoads: RoadEntries | null = null;

/** Whether two lists name the same roads in the same order. */
const sameRoads = (a: RoadEntries, b: RoadEntries): boolean => a.length === b.length && a.every((e, i) => e.id === b[i]?.id);

/** The catalogue's road list, else the last one this process read; null when it never read one. */
export async function readRoads(cache: ApiCache, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<RoadList | null> {
  const rows = await readCatalogue(cache, "roads", timeoutMs);
  const entries = rows === null ? null : roadEntriesOf(rows);
  if (entries === null) return heldRoads === null ? null : { entries: heldRoads, held: true };
  // the road file and the pages say one thing: another list is another file
  if (heldRoads === null || !sameRoads(heldRoads, entries)) sitemapOutdated("sitemap-roads");
  heldRoads = entries;
  return { entries, held: false };
}

/** Whether the list holds a road's page (`b51`, `nw/l249`); null while no list was read. */
export async function roadIsLasting(cache: ApiCache, id: string, timeoutMs?: number): Promise<boolean | null> {
  const list = await readRoads(cache, timeoutMs);
  return list === null ? null : list.entries.some((e) => e.id === id);
}

/** Forget the held road list (tests: each starts from an empty process). */
export function clearHeldRoads(): void {
  heldRoads = null;
}
