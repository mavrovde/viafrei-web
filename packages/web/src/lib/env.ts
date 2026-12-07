import { clarityConfigOf } from "../analytics/clarity.js";
import { stagingOf } from "./staging.js";
import { API_MAX_IN_FLIGHT, maxInFlightOf } from "../api/cache.js";
import { readSettings, SETTINGS } from "./settings.js";

/**
 * What this process is told, and nothing else (#375 A2): where the digest is,
 * how long a tile may take, and the one analytics tag. No database URL, no
 * provider key — `scripts/check_web_boundary.sh` asserts the compose service
 * carries none, and this file has no key for one, so a value the process is
 * never handed is a value no template can print.
 */
export type WebEnv = {
  /** The digest's base URL on the compose network (`http://digest:8791`); loopback for a laptop. */
  readonly digestUrl: string;
  /**
   * #936 D: the fragment cache in front of the digest (`DIGEST_FRAGMENT_URL`,
   * `http://fragcache:8793`), for the place cards and the motorway pages
   * (`lib/fragment-cache.ts`). Undefined — the default, and when it names the
   * digest itself — means every fragment is asked of `digestUrl`, as before.
   */
  readonly fragmentUrl?: string | undefined;
  /** The per-tile fetch deadline. 2 000 ms (#378), and at most that (#1166): a slow tile is an error tile, never a slow page. */
  readonly tileTimeoutMs: number;
  /**
   * The longest a page-sized digest read may take (#709, #1166): a place
   * page's slug key and name index, the energy and motorway pages, the
   * motorway fragments, the island's place fragment and the legacy redirects.
   * 2 000 ms by default and at most (owner 2026-10-26: no visitor waits above
   * two seconds). It was 8 000 ms, and a saturated digest made a place page a
   * 503 after eight seconds; a place page now renders its cards as loading
   * when they are late (`lib/place-page.ts`), and the pages that cannot
   * (a fuel, charging or motorway page IS its fragment) answer a 503 with
   * Retry-After inside this deadline.
   */
  readonly placeTimeoutMs: number;
  /**
   * The site key's API calls in flight (`VIAFREI_API_MAX_IN_FLIGHT`, `api/cache.ts` `siteApiLimiter`), set only when it
   * differs from the default 4, the key's share. A value that is no positive integer is refused here, at boot.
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
   * (`api/client.ts`) and where the fuel card's on-demand refresh is asked (the main app's 2.6.60, `POST /v1/refreshes`, which the
   * live-ingestor serves under the Tankerkönig key's guards; `refreshTarget` in `api/client.ts`). Undefined: every
   * such read is asked of the digest, as before, and no refresh is asked (a laptop): the fuel card answers from held
   * prices. The site's live assistant answers (the main app's 2.6.60) are the digest's (`digestUrl`), as in the main app since 2.6.60.
   * The site's API key is deliberately NOT a field here: `api/client.ts` reads `VIAFREI_API_KEY` itself and keeps it
   * inside its own request headers, so no template, island or log line can be handed it.
   */
  readonly apiUrl?: string | undefined;
  /**
   * viafrei-web#13: `api` when `WEB_API_SOURCES` holds `home` (or, as before, `WEB_HOME_SOURCE=api`): the site writes
   * the home's tiles, facts and blocks from viafrei-api's answers (`home/from-api.ts`), which needs `VIAFREI_API_URL`.
   * Absent: the digest's, as today.
   */
  readonly homeSource?: "api";
  /**
   * viafrei-web#13: the page groups the site writes from viafrei-api's answers instead of the digest's fragments, from
   * `WEB_API_SOURCES` (a comma list of `API_SOURCE_GROUPS`; empty by default, so every group stays the digest's).
   * Each needs `VIAFREI_API_URL`; each group switches its own pages alone.
   */
  readonly apiSources?: ReadonlySet<ApiSourceGroup>;
};

/**
 * The page groups that can be written from viafrei-api's answers (`WEB_API_SOURCES`), each switching only its own pages:
 * `home` the home's tiles, facts and blocks; `news` the News page's long closures; `state` the Land pages and their
 * index; `motorway` the road pages; `exit` the exit pages; `station` the station pages; `charging` the charging pages;
 * `fuel` the fuel page and the place fuel card; `place` the place pages; `sitemaps` the sitemaps; `search` the search;
 * `map` the live map's routes (the home's figure, the overlay, the rail and Kreis layers; the CC BY-SA delay layer stays the digest's).
 * `exit` and `sitemaps` are refused one without the other (`readEnv`): the exit pages' robots and the exit sitemap read
 * one list, the API's exit catalogue or the digest's exit register.
 */
export const API_SOURCE_GROUPS = ["home", "fuel", "motorway", "exit", "station", "place", "state", "charging", "sitemaps", "news", "search", "map"] as const;
export type ApiSourceGroup = (typeof API_SOURCE_GROUPS)[number];
/** Whether `group` is written from the API on this instance (its URL known and the group switched on). */
export const fromApi = (env: Pick<WebEnv, "apiUrl" | "apiSources">, group: ApiSourceGroup): env is WebEnv & { readonly apiUrl: string } => env.apiUrl !== undefined && env.apiSources?.has(group) === true;

/** #1166: the ceiling (`WEB_READ_TIMEOUT_CEILING_MS`, two seconds) for a tile too — the most `WEB_TILE_TIMEOUT_MS` may say, refused at startup above it. */
export const MAX_TILE_TIMEOUT_MS = SETTINGS.readTimeoutCeilingMs;
export const DEFAULT_TILE_TIMEOUT_MS = Math.min(2_000, MAX_TILE_TIMEOUT_MS);
/** #1166: the ceiling — the default and the most `WEB_PLACE_TIMEOUT_MS` may say. */
export const MAX_PLACE_TIMEOUT_MS = SETTINGS.readTimeoutCeilingMs;
export const DEFAULT_PLACE_TIMEOUT_MS = Math.min(2_000, MAX_PLACE_TIMEOUT_MS);

/**
 * The least per-read deadline (`WEB_TILE_TIMEOUT_MS`, `WEB_PLACE_TIMEOUT_MS`): more than `LIMITER_MIN_START_MS`, as
 * the site's API reads run under these deadlines and the limiter starts none with that little left; a smaller one
 * would fail every API read of its pages, so it stops the start instead.
 */
export const MIN_READ_TIMEOUT_MS = SETTINGS.limiterMinStartMs + 1;

export function readEnv(env: Readonly<Record<string, string | undefined>> = process.env): WebEnv {
  // every operational setting (`lib/settings.ts`), validated here at boot with its cross-checks; the deadlines below
  // take their floor and ceiling from the same reading
  const settings = readSettings(env);
  const minRead = settings.limiterMinStartMs + 1;
  const ceiling = settings.readTimeoutCeilingMs;
  const defaultRead = Math.min(2_000, ceiling);
  const digestUrl = (env["DIGEST_URL"] ?? "").trim() || "http://127.0.0.1:8791";
  if (!/^https?:\/\/[^/\s]+$/.test(digestUrl)) throw new Error(`DIGEST_URL must be an origin like http://digest:8791, got '${digestUrl}'`);
  const frag = (env["DIGEST_FRAGMENT_URL"] ?? "").trim();
  if (frag !== "" && !/^https?:\/\/[^/\s]+$/.test(frag)) throw new Error(`DIGEST_FRAGMENT_URL must be an origin like http://fragcache:8793, got '${frag}'`);
  const raw = (env["WEB_TILE_TIMEOUT_MS"] ?? "").trim();
  const tileTimeoutMs = raw === "" ? defaultRead : Number(raw);
  if (!Number.isInteger(tileTimeoutMs) || tileTimeoutMs < minRead || tileTimeoutMs > ceiling) {
    throw new Error(`WEB_TILE_TIMEOUT_MS must be an integer between ${String(minRead)} and ${String(ceiling)}, got '${raw}'`);
  }
  const rawPlace = (env["WEB_PLACE_TIMEOUT_MS"] ?? "").trim();
  const placeTimeoutMs = rawPlace === "" ? defaultRead : Number(rawPlace);
  if (!Number.isInteger(placeTimeoutMs) || placeTimeoutMs < minRead || placeTimeoutMs > ceiling) {
    // #1166: the two-second ceiling; nginx's proxy_read_timeout (the edge shell proxy rules) outlasts it by far.
    throw new Error(`WEB_PLACE_TIMEOUT_MS must be an integer between ${String(minRead)} and ${String(ceiling)}, got '${rawPlace}'`);
  }
  // #1235: the staging site configures no analytics, whatever the host's .env holds (`lib/staging.ts`).
  const staging = stagingOf(env);
  const tag = staging ? "" : (env["GOOGLE_TAG"] ?? "").trim();
  const clarity = staging ? undefined : clarityConfigOf(env);
  const geo = (env["GEOIP_FILE"] ?? "").trim();
  if (geo !== "" && !geo.startsWith("/")) throw new Error(`GEOIP_FILE must be an absolute path, got '${geo}'`);
  const api = (env["VIAFREI_API_URL"] ?? "").trim();
  if (api !== "" && !/^https?:\/\/[^/\s]+$/.test(api)) throw new Error(`VIAFREI_API_URL must be an origin like http://api:8080, got '${api}'`);
  // the main app's 2.6.60: the site key is checked here and kept nowhere (`api/client.ts` reads it per call); a message names its length only
  const apiKey = (env["VIAFREI_API_KEY"] ?? "").trim();
  if (apiKey !== "" && !/^[\x21-\x7e]{16,512}$/u.test(apiKey)) throw new Error(`VIAFREI_API_KEY must be 16 to 512 visible ASCII characters (got ${String(apiKey.length)})`);
  if (apiKey !== "" && api === "") throw new Error("VIAFREI_API_KEY needs VIAFREI_API_URL");
  const homeOwn = (env["WEB_HOME_SOURCE"] ?? "").trim() || "digest";
  if (homeOwn !== "digest" && homeOwn !== "api") throw new Error(`WEB_HOME_SOURCE must be digest or api, got '${homeOwn}'`);
  if (homeOwn === "api" && api === "") throw new Error("WEB_HOME_SOURCE=api needs VIAFREI_API_URL");
  const sources = (env["WEB_API_SOURCES"] ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "");
  for (const g of sources) if (!(API_SOURCE_GROUPS as readonly string[]).includes(g)) throw new Error(`WEB_API_SOURCES: unknown group '${g}' (one of ${API_SOURCE_GROUPS.join(", ")})`);
  if (sources.length > 0 && api === "") throw new Error("WEB_API_SOURCES needs VIAFREI_API_URL");
  // `exit` and `sitemaps` switch together: an exit page's robots follow the API's exit catalogue under `exit`
  // (`exitListed`) and the digest's exit rule without it, and the exit file lists the API's catalogue under `sitemaps`
  // and the digest's register without it. The two lists differ (viafrei-api #357: 22 exits only the API lists), so one
  // without the other would serve noindex pages the sitemap lists, or indexable ones it leaves out.
  if (sources.includes("exit") !== sources.includes("sitemaps")) throw new Error("WEB_API_SOURCES: exit and sitemaps switch together (an exit page's robots and the exit sitemap read one list)");
  const homeSource = homeOwn === "api" || sources.includes("home") ? "api" : "digest";
  const apiMaxInFlight = maxInFlightOf(env);
  return {
    digestUrl, tileTimeoutMs, placeTimeoutMs, googleTag: tag === "" ? undefined : tag, geoipFile: geo === "" ? undefined : geo,
    ...(frag === "" || frag === digestUrl ? {} : { fragmentUrl: frag }),
    ...(api === "" ? {} : { apiUrl: api }),
    ...(homeSource === "api" ? { homeSource } : {}),
    ...(sources.length === 0 ? {} : { apiSources: new Set(sources as ApiSourceGroup[]) }),
    ...(clarity === undefined ? {} : { clarityProjectId: clarity }),
    ...(apiMaxInFlight === API_MAX_IN_FLIGHT ? {} : { apiMaxInFlight }),
  };
}
