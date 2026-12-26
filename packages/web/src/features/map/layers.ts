/**
 * A port of the platform's map context (`presentation/map-context.ts`), so the around map draws here what the platform
 * drew. Two changes: the small-radius borders (VG250) come in the answer, already cut to the frame (`vg250`), as the
 * 1.5 MB asset stays on the platform; and the towns arrive as frame points (no statement rows here).
 *
 * The motorway maps' CONTEXT (data-steward ruling 2026-10-24, layers 1–4 and amendment M32): what makes the two
 * server-rendered SVGs read as maps — towns with their names, the other motorways with their number shields, Land
 * borders with the Land names, a frame fill, a scale bar and a north arrow — drawn from data we already hold and from
 * nothing else. No tile, no script, no third-party reference.
 *
 * The one rule of what may be drawn is `MAP_CONTEXT_LAYERS`: every context group in an SVG is one of its keys, and the
 * figcaption carries a layer's register line EXACTLY when that layer has at least one element (`contextSources`).
 *  - towns → `bkg_gvisys` (GN250 Gemeinden, kind city; never GeoNames dots, never StaDa/zHV/autobahn rows);
 *  - other motorways and their shields → `bast_lcl` (chain order, a break wherever the chain breaks — M3; the shield
 *    text is the LCL road number only);
 *  - outline fill, Land borders and Land names → `bkg_vg2500` (the committed asset), on the zoomed map only at a
 *    radius of `VG2500_MIN_RADIUS_KM` or more, because VG2500 is heavily generalised; the overview always draws them;
 *  - (data-steward ruling 2026-10-25, M33): BELOW that radius, the national, Land and Kreis border LINES →
 *    `bkg_vg250` (the committed VG250 asset, `generated/vg250.ts`) — lines only, no fill, no names, credited exactly
 *    when a line of it is in the frame;
 *  - the frame fill, the scale bar and the north arrow → our own drawing, no source;
 *  - (owner 2026-10-28, "OpenStreetMap streets, drawn by us"): the STREETS → `osm_streets` (OpenStreetMap, ODbL
 *    1.0, a share-alike database of its own — `platform/odbl.ts`), thin muted strokes under everything but the ground,
 *    read per frame (`queries/map-streets.sql.ts`, never cached), cut to the frame, inside a byte budget, and credited
 *    exactly when a line of it is drawn. The map is a Produced Work (ODbL § 4.3): the credit names OpenStreetMap and
 *    its licence, and the database is offered whole (§ 4.6, `scripts/osm-streets-export.sh`). No other OpenStreetMap
 *    table is drawn (`osm_boundary_de` is a filter, M1/M4).
 *
 * Labels (M32): at most `ZOOM_LABELS_MAX` on the zoomed map and `OVERVIEW_LABELS_MAX` on the overview, chosen by
 * population alone (never by nearness to the person's pin — there is no "you are in X"), collision-free, in `<text>`
 * only, with no `data-*`, no AGS and no population in the markup. The frame is cut per request from a national cache
 * keyed by nothing finer than the data version (T5).
 */
import { VG2500 } from "../../generated/vg2500.js";
import type { Pt } from "./geometry.js";

/** Each context group's class → the register id whose line it needs (null: our own drawing, no source). */
const MAP_CONTEXT_LAYERS = {
  "mwc-fill": null,
  "mwc-land": "bkg_vg2500",
  "mwc-borders": "bkg_vg2500",
  "mwc-vg250": "bkg_vg250",
  "mwc-streets": "osm_streets",
  "mwc-lands": "bkg_vg2500",
  "mwc-roads": "bast_lcl",
  "mwc-shields": "bast_lcl",
  "mwc-links": "bast_lcl",
  "mwc-towns": "bkg_gvisys",
  "mwc-scale": null,
  "mwc-north": null,
} as const satisfies Readonly<Record<string, string | null>>;
export type MapContextLayer = keyof typeof MAP_CONTEXT_LAYERS;

/** The register ids a set of drawn context groups needs, each once, in `MAP_CONTEXT_LAYERS` order. */
export function contextSources(drawn: readonly MapContextLayer[]): string[] {
  const out: string[] = [];
  for (const k of Object.keys(MAP_CONTEXT_LAYERS) as MapContextLayer[]) {
    const id = MAP_CONTEXT_LAYERS[k];
    if (id !== null && drawn.includes(k) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** The zoomed map draws VG2500 (outline, borders, Land names) only from this radius on (ruling, layer 3). */
export const VG2500_MIN_RADIUS_KM = 25;

/** A Gemeinde in the asset's frame (km, y south), with its population for the RANK only. */
export type MapTown = { readonly name: string; readonly x: number; readonly y: number; readonly pop: number };

/**
 * The national context, held once (`MotorwayService.mapContext`): the towns largest first, and every motorway's LCL
 * chains. `streets`, the OpenStreetMap streets of ONE frame — never part of the held context: a request reads
 * them for its own frame and hands them in on a copy of it (`withStreets`), and they are forgotten with the render.
 */
export type MapContext = { readonly towns: readonly MapTown[]; readonly network: ReadonlyMap<string, readonly (readonly Pt[])[]>; readonly streets?: StreetLayer | null };

/** one frame's streets as read (`readStreets`): per class (1 motorway … 6 residential), absolute frame path data. */
export type StreetLayer = { readonly classes: readonly { readonly cls: number; readonly d: string }[] };

/** The base map the borders and Land names come from: the VG2500 asset, or a test's. */
export type BaseMap = {
  readonly outline: string;
  readonly borders: string;
  /** VG2500_LAN `GEN` at a label point inside each Land (the asset's build script, sha256 recorded). Absent: an asset built before the context layers. */
  readonly lands?: readonly { readonly name: string; readonly x: number; readonly y: number }[];
  /** Per border arc of `borders`, in its order: the index into `lands` of the Land on its left and on its right (−1: none). */
  readonly borderLands?: readonly (readonly [number, number])[];
};

/** The committed asset, read through the optional fields a build before the context layers does not carry. */
export const VG2500_BASE: BaseMap = VG2500;
