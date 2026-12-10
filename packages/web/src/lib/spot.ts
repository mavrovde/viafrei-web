/**
 * `POST /fragment/spot` (#1171): the location island's one request that carries a PRECISE position — after a click
 * on "use my location", to ask whether the person stands at one of our objects with a page (a station, a fuel
 * station, a charging site, a motorway service area). It is forwarded to viafrei-api's `POST /v1/spot` (proposed,
 * `test/fixtures/api-proposed.json` `x-proposed-operations`) with the site key, and answered with that object's
 * page, or 204.
 *
 * The position is in the BODY both ways, never in an address (the edge's access log records the request line), and
 * nothing here keeps it: not stored, not cached (`no-store`), not logged — a failure is logged as
 * `logFragmentFailure` logs every fragment, by the API's PATH alone (`/v1/spot`), with the status and the time. Asked
 * of the API itself, never of the site's API cache: that is a GET cache.
 *
 * Only a page of one of the four kinds in the visitor's own language is passed on; anything else is 204, and so is
 * every failure, an API slower than `SPOT_TIMEOUT_MS` and no API configured — the island then shows the cell's cards.
 *
 * A person's lookup only (#1171 C3, data-steward 2026-11-04): any coordinate answers a station's name, street and page,
 * so a sweep over a grid would rebuild the list of every station's page the #1076 ruling forbids. Before the body is
 * read, the request must be what `personAsks(req, "fragment")` calls a person's (same-origin, `Sec-Fetch-Dest:
 * empty`, a fetch mode, no crawler user agent, no prefetch) and carry no user-agent class from nginx (`X-VF-Agent-Class`,
 * #1141) — the gate of the fuel station fragment. Anything else is 204, and the API is never asked.
 */
import { isLang } from "../i18n/index.js";
import { apiHeaders } from "../api/client.js";
import { energyPath } from "../site/energy.js";
import { motorwayPath, MOTORWAY_NUMBER } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { stationPath } from "../site/stations.js";
import { AGENT_CLASS_HEADER } from "./agent-class.js";
import { esc } from "./answer-html.js";
import { bodyOf } from "./fragment-route.js";
import { personAsks } from "./fuel-refresh.js";
import { logFragmentFailure } from "./log.js";
import { readDeadline } from "./read-deadline.js";
import { SETTINGS } from "./settings.js";

/** Under the island's 2 s, with the API's own deadline inside it. */
export const SPOT_TIMEOUT_MS = SETTINGS.spotTimeoutMs;
/** The four page kinds an object lookup may open: `/<lang>/<kind>/<slug>`. */
export const SPOT_HREF = /^\/([a-z]{2})\/(?:station|fuel|charging|autobahn)\/[a-z0-9][a-z0-9-]*$/;

export type SpotFetch = (url: string, init: { readonly method: "POST"; readonly headers: Record<string, string>; readonly body: string; readonly signal: AbortSignal }) => Promise<{ readonly status: number; readonly headers: { get(name: string): string | null }; json(): Promise<unknown> }>;
/** `baseUrl`: viafrei-api's origin (`VIAFREI_API_URL`), undefined when none is configured; `env`: where the site key is read. */
export type SpotOptions = { readonly baseUrl: string | undefined; readonly timeoutMs?: number; readonly fetch?: SpotFetch; readonly env?: Readonly<Record<string, string | undefined>> };

const HEADERS = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } as const;
const none = (status = 204): Response => new Response(null, { status, headers: { ...HEADERS } });
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** C3: a person's fetch from this origin's page, and no class nginx gave a robot. */
export function spotAsks(req: Request): boolean {
  if ((req.headers.get(AGENT_CLASS_HEADER) ?? "").trim() !== "") return false;
  return personAsks({ method: req.method, headers: req.headers, url: req.url }, "fragment");
}

export async function spotRoute(req: Request, o: SpotOptions): Promise<Response> {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { ...HEADERS, allow: "POST" } });
  if (!spotAsks(req)) return none();
  const b = await bodyOf(req);
  const lang = typeof b?.["lang"] === "string" && isLang(b["lang"]) ? b["lang"] : null;
  const lat = num(b?.["lat"]);
  const lon = num(b?.["lon"]);
  const acc = num(b?.["acc"]);
  if (lang === null || lat === null || lon === null || acc === null) return none(400);
  if (o.baseUrl === undefined) return none();
  const url = `${o.baseUrl}/v1/spot`;
  const t0 = Date.now();
  const f: SpotFetch = o.fetch ?? ((u, init) => fetch(u, init));
  const deadline = readDeadline(o.timeoutMs ?? SPOT_TIMEOUT_MS);
  try {
    const headers = { ...apiHeaders(o.env ?? process.env), "content-type": "application/json" };
    const res = await f(url, { method: "POST", headers, body: JSON.stringify({ lat, lon, acc, lang: lang === "de" ? "de" : "en" }), signal: deadline.signal });
    if (res.status === 200) {
      const hit = spotOf(lang, await res.json());
      if (hit !== null && SPOT_HREF.exec(hit.href)?.[1] === lang) {
        return new Response(`<a class="vf-spot" href="${esc(hit.href)}">${esc(hit.label)}</a>`, { status: 200, headers: { ...HEADERS, "content-type": "text/html; charset=utf-8", "spot-href": hit.href, "spot-label": encodeURIComponent(hit.label) } });
      }
      logFragmentFailure(url, res.status, "spot answer not a page of ours", Date.now() - t0);
      return none();
    }
    // 204 no object; 400 a position the API does not look up (outside Germany, too vague): no failure either
    if (res.status >= 500 || res.status === 401 || res.status === 403 || res.status === 404) logFragmentFailure(url, res.status, "spot upstream", Date.now() - t0);
    return none();
  } catch (e) {
    logFragmentFailure(url, null, e instanceof Error && e.name === "TimeoutError" ? "timeout" : "spot unreachable", Date.now() - t0);
    return none();
  } finally {
    deadline.clear();
  }
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/**
 * The page of `POST /v1/spot`'s answer (`data: {kind, slug, road, label}`): a station's, a fuel station's, a charging
 * site's, or a service area's motorway page; null for an answer that names none of them.
 */
export function spotOf(lang: Lang, body: unknown): { readonly href: string; readonly label: string } | null {
  const d = typeof body === "object" && body !== null ? (body as { data?: unknown }).data : null;
  if (typeof d !== "object" || d === null) return null;
  const { kind, slug, road, label } = d as Record<string, unknown>;
  const text = typeof label === "string" ? label.trim().slice(0, 120) : "";
  if (kind === "motorway") return typeof road === "string" && MOTORWAY_NUMBER.test(road) ? { href: motorwayPath(lang, road), label: text } : null;
  if (typeof slug !== "string" || !SLUG.test(slug)) return null;
  if (kind === "station") return { href: stationPath(lang, slug), label: text };
  if (kind === "fuel" || kind === "charging") return { href: energyPath(kind, lang, slug), label: text };
  return null;
}
