/**
 * The fixed facts the browser suites and the screenshots share, kept from the digest's fixture world when the site
 * left the digest (it reads viafrei-api alone; the suites run over the API stand-in, `api-stand-in.ts`):
 *  - `NOW`: the frozen clock the screenshots and the clock-bound suites read;
 *  - `BRESLAUER_ALERT`: the stop alert of Köln's Breslauer Platz the station suites look for.
 */
export const NOW = new Date("2026-10-03T08:00:00.000Z");
export const BRESLAUER_ALERT = "Breslauer Platz: Haltestelle der Linie 132 verlegt";
