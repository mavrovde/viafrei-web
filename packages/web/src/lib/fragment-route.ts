/**
 * The two fragment routes the location island calls (#564 § 7), as plain
 * functions of a request so a test can drive them without Astro.
 *
 * POST with a small JSON body, never a query string: the edge's access log
 * records the request line for seven days (the edge configuration `vf_visits`),
 * so a place or a typed town in the URL would sit there beside the address.
 * The body is read up to 512 bytes, the answer is the digest's HTML fragment
 * (checked by `lib/place.ts`) and `no-store`; anything else is a 400, a 404
 * or a 503 with an empty body (#1224: the digest did not answer, so the page asks again). The visitor's address is not read here at all.
 */
import { isLang, t } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import { placeFill } from "./fill.js";
import { askRefresh, fillCounter, FUEL_FILL_HEAD_STEPS, FUEL_FILL_POLLS_SEEN, FUEL_FILL_RETRY_MS, FUEL_REFRESH_BG_MS, fillOf, fragmentAsks, type PostLike, type RefreshTarget } from "./fuel-refresh.js";
import { FUEL_PRIVATE_HEADERS } from "./fuel-fragment.js";
import { farPlaceHtml } from "./place.js";
import { placeAnswerFromApi } from "./place-api.js";
import { isPickKey } from "../location/ladder.js";
import { placePointOfPickFromApi, type PickApiOptions } from "../blocks/place-pick.js";
import { PLACE_ASKS_FILL_MS, PLACE_ASKS_SSR_MS } from "./place-asks.js";
import { fetchTile, isEmbeddedTile, type TileFetchOptions } from "./tiles.js";
import { fetchStationSuggest } from "./suggest.js";
import { renderResults, siteSearch } from "./site-search.js";
import { headerSuggest } from "./header-suggest.js";
import type { ApiSearchOptions } from "../blocks/site-search.js";
import { SETTINGS } from "./settings.js";

const MAX_BODY = SETTINGS.fragmentMaxBodyBytes;

/**
 * At most `MAX_BODY` BYTES of the body, read from the stream and no further:
 * a larger body is refused after byte 513 is seen and the rest is never read
 * (review N3 — `req.text()` buffered the whole upload before the check). A
 * declared `content-length` above the cap is refused before any read.
 */
async function capped(req: Request): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY) return null;
  if (req.body === null) return "";
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.byteLength;
      if (n > MAX_BODY) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      parts.push(value);
    }
  } catch {
    return null;
  }
  const all = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(all);
}

export async function bodyOf(req: Request): Promise<Record<string, unknown> | null> {
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return null;
  const text = await capped(req);
  if (text === null) return null;
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const NO_STORE: Readonly<Record<string, string>> = { "cache-control": "no-store" };
/**
 * #1065 (steward C2 / PF4): every answer of `/fragment/place` — it can hand a person's script the fuel card's
 * Tankerkönig rows — carries the fuel fragments' `private, no-store` and the full `X-Robots-Tag`, a 4xx and a 5xx too.
 */
export const PLACE_FRAGMENT_HEADERS: Readonly<Record<string, string>> = FUEL_PRIVATE_HEADERS;
const empty = (status: number, base: Readonly<Record<string, string>> = NO_STORE): Response => new Response(null, { status, headers: { ...base } });
const html = (body: string, extra: Record<string, string> = {}, base: Readonly<Record<string, string>> = NO_STORE): Response =>
  new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...base, ...extra } });

const langOf = (b: Record<string, unknown>): Lang | null => (typeof b["lang"] === "string" && isLang(b["lang"]) ? b["lang"] : null);

/** Where the fuel refresh is asked (viafrei-api, the main app's 2.6.60), and an injectable fetch for the tests. */
export type RefreshOptions = {
  readonly refreshUrl?: RefreshTarget | undefined;
  readonly refreshFetch?: PostLike;
};

/** #1184: how long the placeholder of a refused fill waits before it asks again (the filler's own floor). */
export const PLACE_BUSY_REFILL_MS = SETTINGS.placeBusyRefillMs;

/**
 * #1198 review: a read that did not ARRIVE (the deadline, a refused connection, a 5xx other than the 503 refusal) is the
 * expensive case — a digest that is slow or away — so its placeholder backs off: 2 s on the first miss (the first ask of
 * an unread place answered the next time in 1.6 s on prod), doubling per miss, never beyond the filler's 30 s retry.
 */
export function placeLateRefillMs(polls: number): number {
  return Math.min(PLACE_BUSY_REFILL_MS * 2 ** Math.max(0, polls), FUEL_FILL_RETRY_MS);
}

/**
 * The island's place request. Since #564 it carries `how` — how the place was
 * obtained (`manual`, `browser`, `saved`, `auto`, `page`, `ip`, or `fill`, the
 * background re-read of a first render whose fuel prices were on their way) —
 * and a person's request with a known `how` asks the fuel refresh for the
 * place first (`lib/fuel-refresh.ts`; every limit is the live-ingestor's, asked through viafrei-api, the main app's 2.6.60).
 * A missing or unknown `how`, `held` (the island on a page the meta refresh
 * reloaded), a crawler, a prefetch, a request the browser does not mark as
 * coming from this origin's page: the cards from held prices, no refresh. `snap: true` answers a point as its Gemeinde (the IP rung's fill).
 * The answer is the digest's section; while the prices are STILL on their way
 * (the request runs or waits in the MCP queue) it is wrapped to be filled
 * again (`lib/fill.ts`), for as long as they are pending — no count, no clock
 * (owner 2026-10-15: no lost requests). Every fill asks the refresh again, so a
 * request an MCP restart lost is submitted again (#712).
 */
export async function placeRoute(req: Request, o: RefreshOptions & { readonly timeoutMs: number }, api: PickApiOptions): Promise<Response> {
  if (req.method !== "POST") return empty(405, PLACE_FRAGMENT_HEADERS);
  const b = await bodyOf(req);
  const lang = b === null ? null : langOf(b);
  if (b === null || lang === null || typeof b["at"] !== "string") return empty(400, PLACE_FRAGMENT_HEADERS);
  const at = b["at"];
  const how = b["how"];
  const snap = b["snap"] === true;
  const person = fragmentAsks(req, how);
  // a person's request asks the fuel refresh first (#564), beside the cards' read, where the cards carry prices: a point
  // as it is, a pick at its point (`pickFuelHtml` reads the prices with its cards). A Gemeinde's cards carry a fuel
  // slot instead, whose own fragment (`/fragment/place-fuel`, #1065) asks the refresh — never twice for one view.
  const refreshAt = async (): Promise<string | null> => {
    if (/^pt:-?\d{1,2}(?:\.\d{1,6})?,-?\d{1,3}(?:\.\d{1,6})?$/u.test(at)) return at;
    if (!isPickKey(at)) return null;
    const p = await placePointOfPickFromApi(at, lang, api);
    return p.kind === "point" ? p.at : null;
  };
  const fuelAsk = person
    ? refreshAt().then((point) => (point === null ? null : askRefresh(point, { url: o.refreshUrl, timeoutMs: FUEL_REFRESH_BG_MS, snap, ...(o.refreshFetch === undefined ? {} : { fetchImpl: o.refreshFetch }) })))
    : null;
  // #745: the cards' live answers, for the same person's request only: a person's own request waits the first render's
  // short deadline; only the background fill (`how: "fill"`, which nobody is watching load) waits longer.
  const asksMs = how === "fill" ? PLACE_ASKS_FILL_MS : PLACE_ASKS_SSR_MS;
  const a = await placeAnswerFromApi(at, lang, { ...api, request: req, view: "fragment", asksMs, ...(snap ? { snap: true } : {}) });
  // #1070: a position far from Germany is answered with "all of Germany" — the island shows it and remembers nothing.
  if (a.kind === "far") return html(farPlaceHtml(lang), { "place-outside": "far", "place-label": encodeURIComponent(t(lang, "place.germany")) }, PLACE_FRAGMENT_HEADERS);
  // #1198: "no such place" is the 404 and nothing else.
  if (a.kind === "missing") return empty(404, PLACE_FRAGMENT_HEADERS);
  // #1224: cards whose read did not arrive are a 503, private and no-store, which the island and the filler ask again
  // (`lib/fragment-retry.ts`); never another place
  if (a.kind !== "place") return empty(503, PLACE_FRAGMENT_HEADERS);
  const p = a.place;
  const fuel = fuelAsk === null ? null : await fuelAsk;
  // No lost requests (owner 2026-10-15): a pending card is wrapped again for as long as it is pending (#712 `fillOf`).
  const next = person ? fillOf(fuel, how, fillCounter(b["polls"], FUEL_FILL_POLLS_SEEN), fillCounter(b["head"], FUEL_FILL_HEAD_STEPS)) : null;
  const body = next !== null ? placeFill(p.html, { at, lang, how: next.how, polls: next.polls, head: next.head, ...(snap ? { snap: true as const } : {}) }, fuelFailText(lang), lang, next.delayMs) : p.html;
  // #1143: the place page's slug beside its name, so the pill links to the place it names (a point has none)
  return html(body, { "place-key": p.at, "place-label": encodeURIComponent(p.label), ...(p.slug === undefined ? {} : { "place-slug": p.slug }), ...(p.outside === "border" ? { "place-outside": "border" } : {}) }, PLACE_FRAGMENT_HEADERS);
}

/**
 * The sentence the fuel card's pending note becomes when its background fill
 * fails: the digest's own "could not be asked" words, carried by the shell
 * because the shell is what saw the failure. Kept identical to
 * `packages/digest` `PLACE_COPY[lang].fuel.refresh.unavailable` by a test.
 */
export function fuelFailText(lang: Lang): string {
  return t(lang, "place.fuelUnavailable");
}

/** GET `/fragment/tile?id=…&lang=…` — one live tile, for a placeholder the first render could not fill in time (#564). */
export async function tileRoute(req: Request, o: TileFetchOptions): Promise<Response> {
  if (req.method !== "GET") return empty(405);
  const u = new URL(req.url);
  const id = u.searchParams.get("id");
  const lang = u.searchParams.get("lang");
  if (!isEmbeddedTile(id) || lang === null || !isLang(lang)) return empty(400);
  const r = await fetchTile(id, lang, o);
  // The shell's error tile is not an answer here: the placeholder turns itself into it.
  return r.fetched === "ok" ? html(r.html) : empty(502);
}

/** POST `/fragment/station-suggest` (2.4.6) — the station search's suggestions for what was typed, `{ q, lang }`. */
export async function stationSuggestRoute(req: Request, o: TileFetchOptions): Promise<Response> {
  if (req.method !== "POST") return empty(405);
  const b = await bodyOf(req);
  const lang = b === null ? null : langOf(b);
  if (b === null || lang === null || typeof b["q"] !== "string") return empty(400);
  const s = await fetchStationSuggest(b["q"], lang, o);
  return s === null ? empty(502) : html(s);
}

/**
 * POST `/fragment/search` (#1111) — the header box's suggestions for what was typed, `{ q, lang }`: the digest's groups
 * and the shell's own (pages, News), merged. What was typed travels in the body, never in an address, and is kept by
 * nobody (no-store; nothing logs it).
 */
/** `api`: viafrei-web#13 (`WEB_API_SOURCES` `search`), the digest's kinds written from viafrei-api. */
export async function siteSearchRoute(req: Request, o: TileFetchOptions, api?: ApiSearchOptions): Promise<Response> {
  if (req.method !== "POST") return empty(405);
  const b = await bodyOf(req);
  const lang = b === null ? null : langOf(b);
  if (b === null || lang === null || typeof b["q"] !== "string") return empty(400);
  const q = b["q"];
  const r = await siteSearch(lang, q, o, { mode: "suggest" }, api);
  return r === null ? empty(400) : html(renderResults(lang, q, r, { mode: "suggest" }));
}

/**
 * POST `/fragment/suggest` — the header's one search (#1153): the places and the site search's other kinds in one list
 * (`lib/header-suggest.ts`), `{ q, lang }`. 2.5.8 (#1111 AC 7): a query it accepts is always a 200 — a digest that is
 * late or down leaves its groups out and the box says so; a 400 is what is no question (2–80 characters).
 */
/** `api`: as `siteSearchRoute`'s; the places part stays the place fragment's. */
export async function suggestRoute(req: Request, o: TileFetchOptions, api?: ApiSearchOptions): Promise<Response> {
  if (req.method !== "POST") return empty(405);
  const b = await bodyOf(req);
  const lang = b === null ? null : langOf(b);
  if (b === null || lang === null || typeof b["q"] !== "string") return empty(400);
  const s = await headerSuggest(lang, b["q"], o, api);
  return s === null ? empty(400) : html(s);
}
