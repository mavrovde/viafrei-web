/**
 * The "around you" parts of a motorway page (#890) that outlive the digest: the radius chips the motorways-near block
 * offers, the switch, and the shapes the page's position bar is typed with. The block itself was the digest's
 * fragment; the API's road page renders none.
 */
/** The radius chips (km) and the default. */
export const AROUND_CHIPS_KM = [5, 10, 25, 50, 100] as const;
export const AROUND_DEFAULT_KM = 25;
export const AROUND_MIN_KM = 1;
export const AROUND_MAX_KM = 100;

/**
 * OFF until the data steward reopens G1/G5 (data-sources skill, the #716 ruling: "the motorway pages carry no
 * location ladder … a later feature that adds one reopens G1, because the place pages are unmeasured for exactly
 * that reason") and § 5 of the Datenschutzerklärung changes with it (G6). While off, the motorway page renders no
 * position bar. `VF_MOTORWAY_AROUND=1`
 * turns it on (the e2e server sets it; production's `.env` does not until that ruling).
 */
export function motorwayAroundOn(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env["VF_MOTORWAY_AROUND"] === "1";
}

/** The around block, the page's main block for the radius's stretch (or null), and the place it was placed at. */
export type AroundFragment = { readonly html: string; readonly main: string | null; readonly key: string; readonly label: string };

/**
 * What the motorway page's first HTML held for the position bar (#890): the radius, the rung that placed the block and
 * the block. The API's road page renders none (`layouts/MotorwayPage.astro`), so the page's slot stays empty.
 */
export type AroundFirst = {
  readonly radiusKm: number;
  readonly ip: { readonly source: "ip" | "none" | "outside" | "germany" | "chosen"; readonly at: string | null; readonly usedGeoIp: boolean };
  readonly block: AroundFragment | null;
  readonly layers: readonly string[] | null;
};

/**
 * The page's own scripts (the fuel layer's view, the copy button) bind to elements of the main block; when the island swaps
 * that block for the radius's (#890, 2.3.8) they are run again on `vf:main`, so the new buttons work too.
 */
export function rebindOnMainSwap(js: string): string {
  return js === "" ? "" : `(()=>{const f=()=>{${js}};f();document.addEventListener("vf:main",f)})();`;
}
