import { clarityConfigOf } from "../analytics/clarity.js";
import { stagingOf } from "./staging.js";
import { fragmentKeysFrom } from "./fragment-token.js";
import { API_MAX_IN_FLIGHT } from "../api/cache.js";
import { readSettings, SETTING_SPECS, SETTINGS } from "./settings.js";
import { processEnv, type Env } from "./process-env.js";

/**
 * What this process is told, and nothing else (#375 A2): where viafrei-api is,
 * how long a read may take, and the one analytics tag. No database URL, no
 * provider key — `scripts/check_web_boundary.sh` asserts the compose service
 * carries none, and this file has no key for one, so a value the process is
 * never handed is a value no template can print.
 */
export type WebEnv = {
  /** The per-tile fetch deadline. 2 000 ms (#378), and at most that (#1166): a slow tile is an error tile, never a slow page. */
  readonly tileTimeoutMs: number;
  /**
   * The longest a page-sized read may take (#709, #1166): a place
   * page's slug key and name index, the energy and motorway pages, the
   * motorway fragments, the island's place fragment and the legacy redirects.
   * 2 000 ms by default and at most (owner 2026-10-26: no visitor waits above
   * two seconds). It was 8 000 ms, and a saturated source made a place page a
   * 503 after eight seconds; a place page now renders its cards as loading
   * when they are late (`lib/place-page.ts`), and the pages that cannot
   * (a fuel, charging or motorway page IS its fragment) answer a 503 with
   * Retry-After inside this deadline.
   */
  readonly placeTimeoutMs: number;
  /**
   * The site key's API calls in flight (`VIAFREI_API_MAX_IN_FLIGHT`, `api/cache.ts` `siteApiLimiter`), set only when it
   * differs from the default 4, the key's share. A value out of its range (1 to 40) is refused here, at boot.
   */
  readonly apiMaxInFlight?: number;
  readonly googleTag: string | undefined;
  /**
   * #717: the Microsoft Clarity project id the consent island starts after
   * accept — `CLARITY_PROJECT_ID`, unless `CLARITY_ENABLED` switches it off.
   * Absent: off. A malformed value is refused (`clarityConfigOf`).
   */
  readonly clarityProjectId?: string | undefined;
  /**
   * The IP rung's local file (#564 § 8): the VFGEO1 extract of DB-IP Lite on a
   * read-only mount, or undefined — the rung is then skipped and the home is
   * Germany-wide, never broken.
   */
  readonly geoipFile: string | undefined;
  /**
   * viafrei-api's base URL (`VIAFREI_API_URL`, an origin), where the shell reads the data it renders itself
   * (`api/client.ts`) and where the fuel card's on-demand refresh is asked (the old app's 2.6.60, `POST /v1/refreshes`, which the
   * live refresher serves under the Tankerkönig key's guards; `refreshTarget` in `api/client.ts`). The site's only
   * source: unset, the local origin (`LOCAL_API_URL`).
   * The site's API key is deliberately NOT a field here: `api/client.ts` reads `VIAFREI_API_KEY` itself and keeps it
   * inside its own request headers, so no template, island or log line can be handed it.
   */
  readonly apiUrl: string;
};

/** #1166: the ceiling (`WEB_READ_TIMEOUT_CEILING_MS`, two seconds) — the most `WEB_TILE_TIMEOUT_MS` may say, refused at startup above it. */
export const MAX_TILE_TIMEOUT_MS = SETTINGS.readTimeoutCeilingMs;
/** `WEB_TILE_TIMEOUT_MS`'s default (`lib/settings.ts`). */
export const DEFAULT_TILE_TIMEOUT_MS = SETTING_SPECS.tileTimeoutMs.def;
/** #1166: the ceiling — the most `WEB_PLACE_TIMEOUT_MS` may say. */
export const MAX_PLACE_TIMEOUT_MS = SETTINGS.readTimeoutCeilingMs;
/** `WEB_PLACE_TIMEOUT_MS`'s default (`lib/settings.ts`). */
export const DEFAULT_PLACE_TIMEOUT_MS = SETTING_SPECS.placeTimeoutMs.def;

/**
 * The least per-read deadline (`WEB_TILE_TIMEOUT_MS`, `WEB_PLACE_TIMEOUT_MS`): more than `LIMITER_MIN_START_MS`, as
 * the site's API reads run under these deadlines and the limiter starts none with that little left; a smaller one
 * would fail every API read of its pages, so it stops the start instead.
 */
export const MIN_READ_TIMEOUT_MS = SETTINGS.limiterMinStartMs + 1;

/** The API origin a site without `VIAFREI_API_URL` reads (a local stack's). */
export const LOCAL_API_URL = "http://127.0.0.1:8080";

export function readEnv(env: Env = processEnv()): WebEnv {
  // every operational setting (`lib/settings.ts`), validated here at boot with its cross-checks; the deadlines below
  // take their floor and ceiling from the same reading
  const settings = readSettings(env);
  // #1166: the tile's and the place's deadlines, above the start floor and at most the ceiling (`readSettings`)
  const { tileTimeoutMs, placeTimeoutMs } = settings;
  // #1235: the staging site configures no analytics, whatever the host's .env holds (`lib/staging.ts`).
  const staging = stagingOf(env);
  const tag = staging ? "" : (env["GOOGLE_TAG"] ?? "").trim();
  const clarity = staging ? undefined : clarityConfigOf(env);
  const geo = (env["GEOIP_FILE"] ?? "").trim();
  if (geo !== "" && !geo.startsWith("/")) throw new Error(`GEOIP_FILE must be an absolute path, got '${geo}'`);
  // the site's one source (it reads no digest, owner 2026-12-10): unset, the local API origin, as a compose stack names it
  const api = (env["VIAFREI_API_URL"] ?? "").trim() || LOCAL_API_URL;
  if (!/^https?:\/\/[^/\s]+$/.test(api)) throw new Error(`VIAFREI_API_URL must be an origin like http://api:8080, got '${api}'`);
  // the old app's 2.6.60: the site key is checked here and kept nowhere (`api/client.ts` reads it per call); a message names its length only
  const apiKey = (env["VIAFREI_API_KEY"] ?? "").trim();
  if (apiKey !== "" && !/^[\x21-\x7e]{16,512}$/u.test(apiKey)) throw new Error(`VIAFREI_API_KEY must be 16 to 512 visible ASCII characters (got ${String(apiKey.length)})`);
  // viafrei-web#287: the keys that sign a page's fragment queries are checked here by their shape and kept nowhere
  // (`lib/fragment-token.ts` reads them per call); a message names the variable only
  fragmentKeysFrom(env);
  const apiMaxInFlight = settings.apiMaxInFlight;
  return {
    tileTimeoutMs, placeTimeoutMs, googleTag: tag === "" ? undefined : tag, geoipFile: geo === "" ? undefined : geo,
    apiUrl: api,
    ...(clarity === undefined ? {} : { clarityProjectId: clarity }),
    ...(apiMaxInFlight === API_MAX_IN_FLIGHT ? {} : { apiMaxInFlight }),
  };
}
