/**
 * The shell's one road to viafrei-api: the data the site renders itself, instead of a digest fragment.
 *
 * Server side only. Nothing an island or the browser loads imports this module (`test/api-client.test.ts` holds
 * that), and the site's key never leaves it:
 *  - it is read here, from `VIAFREI_API_KEY`, per call, and only ever written into a request header of the site's own
 *    (`Authorization: Bearer …`, RFC 6750, the API's `bearerKey` scheme): this module's reads, and the fuel card's
 *    refresh POST, which `refreshTarget` hands it to (`lib/fuel-refresh.ts` `askRefresh`, the main app's 2.6.60);
 *  - it is not a field of `WebEnv`, never returned and never logged: a failure is reported by the path alone;
 *  - no key is no header: the API then answers as it answers a keyless read.
 *
 * The client is the contract's: a path is one of `API_GET_OPERATIONS` (generated from viafrei-api's `api/openapi.json`
 * at the newest released tag, the copy `test/fixtures/api-openapi.json`, `scripts/api-contract.ts`), its `{…}` parameters are filled from
 * `params`, and every other key of `params` must be one of the operation's query parameters. The answer's language is
 * the contract's `lang` query parameter, sent only to an operation that takes it.
 *
 * Every read has a deadline (the caller's, at most `API_MAX_TIMEOUT_MS`), and every outcome other than a 2xx JSON
 * envelope is `null`, noted with its reason (`lib/failed-reads.ts`), so a page shows its loading or error state and never a half-read answer.
 */
import { API_GET_OPERATIONS as RELEASED_GET_OPERATIONS } from "../generated/api-operations.js";
import { PENDING_GET_OPERATIONS, PENDING_GET_PARAMETERS } from "./pending-operations.js";
import { germanOrEnglish } from "../i18n/original.js";
import type { RefreshTarget } from "../lib/fuel-refresh.js";
import { noteFailedRead, type ReadFailure } from "../lib/failed-reads.js";
import { readDeadline } from "../lib/read-deadline.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { processEnv, type Env } from "../lib/process-env.js";

export { readDeadline };

export { API_CONTRACT, API_GET_OPERATIONS as RELEASED_GET_OPERATIONS } from "../generated/api-operations.js";
export { PENDING_GET_OPERATIONS, PENDING_GET_PARAMETERS } from "./pending-operations.js";

/** The released contract's GET operations, and the pending ones and pending parameters the site already renders from (`pending-operations.ts`). */
export const API_GET_OPERATIONS = { ...RELEASED_GET_OPERATIONS, ...PENDING_GET_OPERATIONS, ...PENDING_GET_PARAMETERS } as const;
export type ApiGetPath = keyof typeof API_GET_OPERATIONS;

export const API_KEY_ENV = "VIAFREI_API_KEY";
/** The site's two-second ceiling (#1166), the API's own hard deadline as well. */
export const API_MAX_TIMEOUT_MS = SETTINGS.apiMaxTimeoutMs;

/** The API's success envelope: `data`, plus `meta` (attribution, freshness, notes) and `links`. */
export type ApiEnvelope<T> = {
  readonly data: T;
  readonly meta?: Readonly<Record<string, unknown>>;
  readonly links?: Readonly<Record<string, unknown>>;
};

export type ApiResponse = { readonly status: number; readonly headers: { get(name: string): string | null }; json(): Promise<unknown>; /** the body's text (fetch's own): read whole before it is parsed (`api/cache.ts`) */ text?(): Promise<string> };
export type ApiFetch = (url: string, init: { readonly headers: Record<string, string>; readonly signal: AbortSignal }) => Promise<ApiResponse>;

type ApiOperation<P extends ApiGetPath> = (typeof API_GET_OPERATIONS)[P];
/** The parameters one operation takes, by the contract: its path parameters and its query parameters but `lang`. */
export type ApiParams<P extends ApiGetPath> = Readonly<Partial<Record<Exclude<ApiOperation<P>["path"][number] | ApiOperation<P>["query"][number], "lang">, string | number | boolean | undefined>>>;
/**
 * The API language of a read: `de` or `en` for most operations, any site language for the operations whose answers
 * carry provider message text (`MESSAGE_TEXT_PATHS`, Release A), which answer the texts translated where they can.
 */
export type ApiLang = Lang;
/**
 * Release A (§3 of the digest-to-API plan): the operations whose answers carry provider message text (police, Land and
 * city messages), which take every site language and answer each message in it where the API's translation cache holds
 * it, `translation` and the German original beside (`RoadSituation.translation`). The site asks these in its own
 * language (`apiTextLangOf`); the translation fill runs in the API, the site only passes `lang`.
 */
export const MESSAGE_TEXT_PATHS: ReadonlySet<string> = new Set([
  "/v1/place-cards",
  "/v1/road-conditions",
  "/v1/states/{state}/road-conditions",
  "/v1/motorways/{road}/conditions",
  "/v1/motorways/{road}/along",
  "/v1/roads/{road}/situations",
]);
/**
 * The other operations whose answers carry a translation beside a provider's text (a service alert, a lift's place, a
 * loading rule): asked in the page's own language too, while `WEB_API_OWN_LANGUAGE` is 1. Their own words (source notes,
 * rules, notices) are German for `de` and English for every other language, as with `en`. `/v1/motorways/{road}/parking-options`
 * takes every language too, but its answer has no translated field: 22 equal copies of a large list, so it stays at two.
 */
export const OWN_LANGUAGE_PATHS: ReadonlySet<string> = new Set([
  "/v1/germany/now",
  "/v1/motorways/{road}/around",
  "/v1/nearby",
  "/v1/parking-bays",
  "/v1/parking-options",
  "/v1/states/{state}/service-alerts",
  "/v1/stations/{stationId}/facilities",
  "/v1/stations/{stationId}/page",
  "/v1/stop-boards",
  "/v1/transit-disruptions",
  "/v1/watch",
] satisfies readonly ApiGetPath[]);
/** The language a message-text read asks in (`MESSAGE_TEXT_PATHS`): the page's own, any of the 22. */
export const apiTextLangOf = (lang: Lang): ApiLang => lang;
/** The language a read of `path` asks in: the page's own where the answer carries translations, else `apiLangOf`. */
export const apiLangFor = (path: string, lang: Lang, ownLanguage: boolean = SETTINGS.apiOwnLanguage === 1): ApiLang =>
  MESSAGE_TEXT_PATHS.has(path) || (ownLanguage && OWN_LANGUAGE_PATHS.has(path)) ? apiTextLangOf(lang) : apiLangOf(lang);
/**
 * The API language a page in the site language `lang` asks in: German for German, English for every other of the
 * site's languages, for an operation that answers in these two only. `apiLangFor` chooses by operation.
 */
export const apiLangOf = (lang: Lang): ApiLang => germanOrEnglish(lang);

export type ApiClientOptions = {
  readonly baseUrl: string;
  readonly fetchImpl?: ApiFetch;
  readonly env?: Env;
};

type ApiClient = {
  /** GET `path` (`/v1/…`) with `query`: the envelope, or null on any failure or a missed deadline. */
  readonly get: <T, P extends ApiGetPath = ApiGetPath>(path: P, params?: ApiParams<P>, o?: { readonly timeoutMs?: number; readonly lang?: ApiLang }) => Promise<ApiEnvelope<T> | null>;
};

/** The request headers of one read: JSON, and the key when there is one. */
export function apiHeaders(env: Env): Record<string, string> {
  const h: Record<string, string> = { accept: "application/json" };
  const key = (env[API_KEY_ENV] ?? "").trim();
  if (key !== "") h["authorization"] = `Bearer ${key}`;
  return h;
}

/**
 * the main app's 2.6.60: where the fuel card's on-demand refresh is asked — viafrei-api's origin (`apiUrl`, `VIAFREI_API_URL`) and the
 * site's own key, as the main app asks it since its 2.6.60 (`POST /v1/refreshes`). Undefined unless both are set (a
 * laptop): the card then answers from held prices. Server side only; the key goes into that POST's header and nowhere else.
 */
export function refreshTarget(apiUrl: string | undefined, env: Env = processEnv()): RefreshTarget | undefined {
  const key = (env[API_KEY_ENV] ?? "").trim();
  return apiUrl === undefined || key === "" ? undefined : { url: apiUrl, key };
}

/**
 * `baseUrl` + one of the contract's paths, its `{…}` parameters filled from `params` and the rest sent as its query
 * parameters, `lang` among them when the operation takes it. A path or a parameter the contract does not have, or a
 * missing path parameter, is refused: the client cannot be pointed at anything the API does not serve.
 */
export function apiUrlOf<P extends ApiGetPath>(baseUrl: string, path: P, params: ApiParams<P> = {} as ApiParams<P>, lang?: ApiLang): string {
  const op = (API_GET_OPERATIONS as Readonly<Record<string, { readonly path: readonly string[]; readonly query: readonly string[] }>>)[path];
  if (op === undefined) throw new Error(`api: ${path} is not a GET operation of the contract`);
  const given = params as Readonly<Record<string, string | number | boolean | undefined>>;
  for (const k of Object.keys(given)) {
    if (!op.path.includes(k) && (k === "lang" || !op.query.includes(k))) throw new Error(`api: ${path} takes no parameter ${k}`);
  }
  let filled: string = path;
  for (const name of op.path) {
    const v = given[name];
    if (v === undefined || v === "") throw new Error(`api: ${path} needs its path parameter ${name}`);
    filled = filled.replaceAll(`{${name}}`, () => encodeURIComponent(String(v)));
  }
  if (filled.includes("{")) throw new Error(`api: ${path} has a path parameter the contract does not list`);
  const u = new URL(filled, baseUrl);
  for (const k of op.query) {
    const v = k === "lang" ? lang : given[k];
    if (v !== undefined) u.searchParams.set(k, String(v));
  }
  return u.toString();
}

export function createApiClient(o: ApiClientOptions): ApiClient {
  const fetchImpl: ApiFetch = o.fetchImpl ?? ((url, init) => fetch(url, init));
  const env = o.env ?? processEnv();
  return {
    get: async <T, P extends ApiGetPath = ApiGetPath>(path: P, params?: ApiParams<P>, opt?: { readonly timeoutMs?: number; readonly lang?: ApiLang }): Promise<ApiEnvelope<T> | null> => {
      const timeoutMs = Math.min(opt?.timeoutMs ?? API_MAX_TIMEOUT_MS, API_MAX_TIMEOUT_MS);
      const deadline = readDeadline(timeoutMs);
      const failed = (why: ReadFailure): null => {
        noteFailedRead(path, why);
        return null;
      };
      try {
        const res = await fetchImpl(apiUrlOf(o.baseUrl, path, params, opt?.lang), { headers: apiHeaders(env), signal: deadline.signal });
        if (res.status < 200 || res.status > 299) return failed(`status ${res.status}`);
        if (!(res.headers.get("content-type") ?? "").includes("json")) return failed("unreadable");
        const body = await res.json();
        if (body === null || typeof body !== "object" || !("data" in body)) return failed("unreadable");
        return body as ApiEnvelope<T>;
      } catch {
        return failed(deadline.signal.aborted ? "deadline" : "unreachable");
      } finally {
        deadline.clear();
      }
    },
  };
}
