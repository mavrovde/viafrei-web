/** The live map's ids, sizes, limits and addresses. */
import { SETTINGS } from "../../lib/settings.js";

/** The figure's id: on the motorway index, on the home, on a Land's page and on a road's (one map a page). */
export const LIVE_MAP_INDEX_ID = "lmap";
export const HOME_LIVE_MAP_ID = "lmap-home";
export const STATE_LIVE_MAP_ID = "lmap-land";
export const ROAD_LIVE_MAP_ID = "lmap-road";
/** The home's slot for the national map, filled by the loader (never by the server: the home's byte budget). */
export const HOME_LIVE_MAP_SLOT = "lmap-home-slot";

/** How far a line is simplified, km. */
export const MAP_TOLERANCE_KM = 2;
/** The stroke of a line, and of one with a closure or a jam, in the map's units. */
export const MAP_LINE_W = 2.4;
export const MAP_HOT_W = 4;
/** A map cropped to points: its shortest side (km), its margin (a share of its longer side), and how far outside it a road is still drawn (km). */
export const LIVE_MAP_MIN_SIDE_KM = 60;
export const LIVE_MAP_CROP_PAD = 0.1;
export const LIVE_MAP_FRAME_MARGIN_KM = 15;
/** The most zoom: a twelfth of Germany's width (about 50 km). */
export const LIVE_MAP_MAX_ZOOM = 12;

/** How long a page waits for the live map's reads before it draws the base map instead. */
export const LIVE_MAP_READ_MS = SETTINGS.liveMapReadMs;
/** The overlay is asked again this often while the slider is at "now" and the tab is visible. */
export const LIVE_MAP_REFRESH_MS = SETTINGS.liveMapRefreshMs;
/** How long a browser keeps a past hour's overlay, and a geometry layer. */
export const OVERLAY_MAX_AGE_S = SETTINGS.liveMapOverlayMaxAgeS;
export const MAP_LAYER_MAX_AGE_S = SETTINGS.mapLayerMaxAgeS;
/** The script file's lifetime: its address names its body (`liveMapScriptVersion`), so it never changes under it. */
export const LIVE_MAP_SCRIPT_CACHE = "public, max-age=31536000, immutable";

/** The public routes: the overlay, the geometry layers and the CC BY-SA layer, the home's figure, the script as a file. */
export const LIVE_MAP_ROUTE = "/fragment/motorway-overlay";
export const MAP_LAYER_ROUTE = "/fragment/map-layer";
export const LIVE_MAP_FIGURE_ROUTE = "/fragment/live-map";
export const LIVE_MAP_SCRIPT_ROUTE = "/fragment/live-map.js";
/** Where a toggle's state is kept once a person has clicked one. */
export const LIVE_MAP_KEY = "viafrei.lmap";
