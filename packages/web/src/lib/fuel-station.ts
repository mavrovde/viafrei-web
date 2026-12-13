/**
 * #1076: one fuel station's deferred prices, the place card's pattern (#1065, steward ruling M14–M22, PF1–PF5) for
 * one station. The station's page (`/<lang>/fuel/<slug>`) prints the frame and heading with NO price and no MTS-K
 * figure; the prices come from `GET /fragment/fuel-station?station=<slug>&lang=de`, asked by the page's one script
 * when the slot comes into VIEW — never on a hidden or prerendered page, never from a prefetch:
 *
 *  - (a) its path is under `/fragment/`, `Disallow`ed in EVERY robots.txt group (`FRAGMENT_DISALLOW`);
 *  - (b) every answer carries `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` and
 *    `Cache-Control: private, no-store` (`FUEL_FRAGMENT_HEADERS`);
 *  - (c) the D4 gate (`personAsks(req, "fragment")`) AND no user-agent class from nginx (`X-VF-Agent-Class`, #1141):
 *    otherwise the answer is the sentence and no data, nothing is read and NO refresh is ever
 *    asked — a crawler never spends a Tankerkönig request (`test/fuel-station.test.ts`);
 *  - (f) HTML only, the site's own render of viafrei-api's answer (`blocks/fuel-page.ts`);
 *  - (h) `FUEL_STATION_FRAGMENT_ON`, the off switch.
 *
 * #712 for one station: a person's view whose held prices are all outside the cache window asks a refresh for the
 * station's own point, and an answer still pending is wrapped to be re-read (`data-vf-refill`) until it settles.
 */
import { fuelLoaderJs } from "./fuel-fragment.js";

/** The off switch (h): false answers every request with the sentence, and no page carries the script. */
export const FUEL_STATION_FRAGMENT_ON = true;

/** The fragment's path on this origin; the robots.txt rule covers `/fragment/` as a whole. */
export const FUEL_STATION_PATH = "/fragment/fuel-station";

/** The prices block's root class, the shape the page's loader checks. */
export const FUEL_STATION_ROOT = "fuel-station";

/**
 * The page's one script: the prices slot (`.energypage__prices`) asks for its prices when it comes into view — never
 * while the page is hidden or prerendering, never from a prefetch. The station is the slot's own `data-station`. A
 * failure says so in the slot. No event is sent to analytics.
 */
export function fuelStationScript(): string {
  const loader = fuelLoaderJs({ path: FUEL_STATION_PATH, root: FUEL_STATION_ROOT, params: `const p=new URLSearchParams({station:st,lang:lg});` });
  return `(()=>{const s=document.querySelector(".energypage__prices");if(!s)return;const o=s.querySelector(".energypage__pricesout"),l=s.querySelector(".energypage__pricesloading"),f=s.querySelector(".energypage__pricesfailed"),j=s.querySelector(".energypage__pricesjs"),st=s.getAttribute("data-station")||"",lg=(document.documentElement.getAttribute("lang")||"").slice(0,2);if(!o||!/^[a-z0-9-]{1,80}$/.test(st)||!/^[a-z]{2}$/.test(lg)){if(f)f.hidden=false;return}if(j)j.hidden=true;${loader}const go=async()=>{await shown();if(l)l.hidden=false;try{await load(0,0)}catch(x){if(f)f.hidden=false}finally{if(l)l.hidden=true}};if(typeof IntersectionObserver!=="function"){go();return}const v=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){v.disconnect();go()}});v.observe(s)})();`;
}
