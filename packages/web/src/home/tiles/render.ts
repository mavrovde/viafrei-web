/**
 * The home's tiles, written by the site from viafrei-api's codes and numbers (viafrei-web#13): the nine live tiles and
 * the transit slot, each the shape and the words the main app's digest rendered them with (its
 * `presentation/tiles.ts` at release 2.6.57), so the page means what it meant.
 *
 * What changed is where the parts come from:
 *  - the state is the part's `outcome`: ok (current or, by its `seen`, no longer fresh), empty, and the three that
 *    show nothing — unavailable, timeout and withheld — each with its own word and sentence, never a figure;
 *  - every credit line is the part's `sources`, in their order, printed from `meta.attribution` as it arrives, with
 *    a licence-text link and, beside a share-alike source, the licence of our adapted figures; a source whose
 *    attribution is missing makes the tile show nothing (no figure without its source);
 *  - a licence note is printed in the credit line of the family it belongs to (`meta.notesByFamily`, on every data answer); an
 *    answer that does not split its notes has each of them printed on every credit line, never dropped;
 *  - every age is the part's `ageS` plus how long the site's cache has held the answer.
 */
import { esc } from "@viafrei/design";
import { tt } from "../copy.js";
import type { NowTiles } from "../germany-now.js";
import { section, type Rendered } from "./frame.js";
import { fuelWithheldTile } from "./fuel.js";
import { jamsTile } from "./jams.js";
import { liftsTile } from "./lifts.js";
import type { RenderContext } from "../../shared/render-context.js";
import { placesTile } from "./places.js";
import { punctualityTile } from "./punctuality.js";
import { reportsTile } from "./reports.js";
import { stationTile } from "./station.js";

/** The transit slot: "arriving" is the one state the API names; it states that, never a number. */
function transitTile(c: RenderContext, part: NowTiles["transit"]): Rendered | null {
  if (part?.state !== "arriving") return null;
  return section("transit", c, { title: tt(c.lang, "transit.heading"), outcome: "empty", state: "empty", seen: null, body: `<p class="tile__sub">${esc(tt(c.lang, "transit.arriving"))}</p>`, credits: [], note: "" });
}

/** The home's tiles in the order the page embeds them (the main app's MOMENT and EXTRA tiles). */
export const HOME_TILES = ["punctuality", "lifts", "reports", "jams", "lorry", "charging", "station", "fuel", "carparks"] as const;
type HomeTileId = (typeof HOME_TILES)[number];
/** What the home asks GET /v1/germany/now for: the tiles no released operation answers (`national.ts`). */
export const HOME_NEEDS = ["reports", "fuel", "punctuality", "jams", "station"] as const satisfies readonly (keyof NowTiles)[];
/**
 * The transit slot's part: the site's own. The digest's transit slot has one state, "arriving" (a feed being
 * connected), and states that without a figure or a source, so the site needs nothing from the API for it.
 */
export const TRANSIT_ARRIVING: NonNullable<NowTiles["transit"]> = { outcome: "empty", cadenceSeconds: 3600, seen: { at: null, ageS: null, staleAfterS: 3600, stale: true }, sources: [], missingSources: [], state: "arriving" };

/** One home tile from the answer; null where the tile is not shown at all (a places tile of status-only sources). */
export function renderTile(id: HomeTileId | "transit", tiles: NowTiles, c: RenderContext): Rendered | null {
  switch (id) {
    case "reports":
      return reportsTile(c, tiles.reports);
    case "charging":
    case "lorry":
    case "carparks":
      return placesTile(c, id, tiles[id]);
    case "lifts":
      return liftsTile(c, tiles.lifts);
    case "fuel":
      return fuelWithheldTile(c.lang);
    case "punctuality":
      return punctualityTile(c, tiles.punctuality);
    case "jams":
      return jamsTile(c, tiles.jams);
    case "station":
      return stationTile(c, tiles.station);
    case "transit":
      return transitTile(c, tiles.transit);
  }
}
