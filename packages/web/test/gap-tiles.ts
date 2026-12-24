/** The home's reports and jams tiles with rows, with none and with an empty outcome, `missing` sources unanswered. */
import { asGermanyNow, type NowTiles } from "../src/home/germany-now.js";
import { renderTile as tileOf } from "../src/home/tiles-render.js";
import type { Lang } from "../src/site/pages.js";
import { UNRECORDED } from "./api-mock.js";

export function renderTile(lang: Lang, tile: "reports" | "jams", kind: "rows" | "none" | "empty", missing: readonly string[]): string {
  const now = asGermanyNow(UNRECORDED.answers["getGermanyNow"]?.["example"]?.value);
  if (now === null) throw new Error("the example does not read");
  const reports = now.data.tiles?.reports;
  const family = now.meta.attribution[0]!.family;
  const city = { key: "berlin", placeId: "11000000", count: kind === "rows" ? 2 : 0 };
  const figures = tile === "reports" ? { items: kind === "rows" ? (reports?.figures?.items ?? []) : [] } : { current: true, radiusKm: 15, rvwd: false, cities: [city], longest: [] };
  const part = { ...reports, sources: tile === "reports" ? reports?.sources : [family], missingSources: missing, outcome: kind === "empty" ? "empty" : "ok", ...(kind === "empty" ? { figures: undefined } : { figures }) };
  return tileOf(tile, { [tile]: part } as unknown as NowTiles, { lang, meta: now.meta, heldS: 0 })?.html ?? "";
}
