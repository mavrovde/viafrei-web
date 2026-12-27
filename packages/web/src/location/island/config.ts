/**
 * What the island is told: the page's own values (`IslandConfig`) and, beside them, every wait and limit from the
 * settings (`IslandRunConfig`), so the island holds no default of its own. The server writes it (`location/island.ts`),
 * the browser reads it; both take the shape from here.
 */
export type IslandLabels = {
  readonly exact: string;
  readonly approx: string;
  /** The pill for a browser fix coarser than ~1 km: "ungefähr (Browser)" */
  readonly rough: string;
  readonly chosen: string;
  readonly germany: string;
  readonly choose: string;
  /** "Karten für {place} geladen" */
  readonly loaded: string;
  readonly failed: string;
  readonly noGeo: string;
  /** The pill while an explicit "use my location" waits for the browser: "Standort wird ermittelt …" */
  readonly locating: string;
  /** The visible line after a click whose fix failed: `{why}` one of the three reasons below, `{place}` what stays shown. */
  readonly geoNo: string;
  /** The reasons, by GeolocationPositionError code: 1 blocked, 2 unavailable, 3 no fix in time. */
  readonly geoDenied: string;
  readonly geoUnavailable: string;
  readonly geoTimeout: string;
  /** After a click whose fix came back coarser than ~1 km: the browser's location is only approximate. */
  readonly geoApprox: string;
  /** #1112: the chip row's name while it holds the recent places ("Zuletzt"), and a chip's ×: "{place} entfernen". */
  readonly recent: string;
  readonly drop: string;
  /** #1112: the suggestion list's own status line, never the place's: "Vorschläge: {n}". */
  readonly found: string;
};

export type IslandConfig = {
  readonly lang: string;
  /** What the server rendered: the IP rung's place, a place page's place, or nothing. */
  readonly server: { readonly source: "ip" | "page" | "none" | "outside" | "chosen" | "germany"; readonly at: string | null; readonly label: string | null };
  readonly labels: IslandLabels;
  /**
   * #890: on a motorway page the island asks for "around you" on that road (`/fragment/motorway-around`) instead of
   * the place cards, with the radius the page's control sets (`vf:radius`); every load ends with `vf:loaded`.
   */
  readonly around?: { readonly road: string; r: number; readonly s?: string | null; readonly l?: readonly string[] | null; readonly follow?: boolean };
  /** #1182 (steward ruling 2026-11-08, point 2): false — the page asks no exact position (`/fragment/spot`); the cell sorts its list. */
  readonly spot?: false;
  /**
   * #1153: true — the header's own island (`Header.astro`, a page with no place island): it never takes a page's
   * `#place-slot` as its own. Said by the page, not read from the document: since the island is a file run after the
   * first paint, a station's cards (with their own slot, further down) are parsed by the time it runs, where the
   * inline island ran before them and found none.
   */
  readonly header?: true;
};

/**
 * The configuration the island runs with: the page's (`IslandConfig`) and the waits `islandScript` always renders
 * from the settings, so the island holds no default of its own: the hold's and the settle's longest waits
 * (`WEB_ISLAND_HOLD_MS`, `WEB_ISLAND_SETTLE_MS`) and how long the exact-position lookup may take (`WEB_ISLAND_SPOT_MS`);
 * the address field's rest before it asks (`WEB_ISLAND_SUGGEST_DEBOUNCE_MS`); the browser position's timeouts and the
 * age a coarse one may have (`WEB_ISLAND_GEO_*`) and when a locating is given up (`WEB_ISLAND_LOCATE_GIVE_UP_MS`); and
 * the surroundings' radius: its default (`WEB_AROUND_DEFAULT_KM`) and the API's range, km.
 */
export type IslandRunConfig = IslandConfig & {
  readonly holdMs: number;
  readonly settleMs: number;
  readonly spotMs: number;
  readonly suggestMs: number;
  readonly geoPreciseMs: number;
  readonly geoCoarseMs: number;
  readonly geoMaxAgeMs: number;
  readonly giveUpMs: number;
  readonly rd: number;
  readonly rMin: number;
  readonly rMax: number;
};
