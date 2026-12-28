/**
 * The filling stations of a road page, asked for by a person's script as on the place and station pages (#1065, #1076):
 * the page's HTML holds none, no name, no link, no credit. `GET /fragment/road-fuel?road=<id>&lang=de` answers them,
 * without prices, when the slot is about to come into view, never on a hidden or prerendered page:
 *
 *  - its path is under `/fragment/`, `Disallow`ed in every robots.txt group (`FRAGMENT_DISALLOW`);
 *  - every answer carries `FUEL_FRAGMENT_HEADERS` (private, no-store; no index, archive or snippet);
 *  - the person gate (`personsFragment`): any other client gets the empty block, and nothing is read;
 *  - the read is the view's own and is never kept (`blocks/road-fuel.ts`).
 */
import { fuelLoaderJs } from "./fuel-fragment.js";

export const ROAD_FUEL_PATH = "/fragment/road-fuel";
/** The fragment's root class, the shape the page's loader checks. */
export const ROAD_FUEL_ROOT = "road-fuel";
/** The slot in the page: empty until a person's answer, so a road without a station shows no block. */
export const ROAD_FUEL_SLOT = "roadpage__fuel";
/** How far below the screen the slot may still be when it asks: the block grows out of view, not under the reader's eyes. */
const AHEAD_PX = 400;

/** The page's one script for the slot; a failure says so in it. No event is sent to analytics. */
export function roadFuelScript(): string {
  const loader = fuelLoaderJs({ path: ROAD_FUEL_PATH, root: ROAD_FUEL_ROOT, params: `const p=new URLSearchParams({road:rd,lang:lg});` });
  return `(()=>{const s=document.querySelector(".${ROAD_FUEL_SLOT}");if(!s)return;const o=s.querySelector(".${ROAD_FUEL_SLOT}out"),f=s.querySelector(".${ROAD_FUEL_SLOT}failed"),rd=s.getAttribute("data-road")||"",lg=(document.documentElement.getAttribute("lang")||"").slice(0,2);if(!o||!/^[a-z0-9/]{2,10}$/.test(rd)||!/^[a-z]{2}$/.test(lg))return;${loader}const go=async()=>{await shown();try{await load(0,0)}catch(x){if(f)f.hidden=false}};if(typeof IntersectionObserver!=="function"){go();return}const v=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){v.disconnect();go()}},{rootMargin:"${String(AHEAD_PX)}px"});v.observe(s)})();`;
}
