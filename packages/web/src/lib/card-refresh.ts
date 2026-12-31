/**
 * #939: a place card (and, since #1042, a station page's live card) refreshed in place — the ↻ in every card's head and, for a live card, a quiet refresh at its
 * own cadence, without reloading the page. Only the card's own fragment is asked again: `/fragment/card` re-reads
 * viafrei-api (rows #13 and #26 of the move off the digest) and renders the card exactly as its page does, from the
 * same API cache (no provider call), with the card's hash as the validator: `If-None-Match` on an unchanged card is a
 * 304 with no body. The answer is never indexed (`noindex`), `/fragment/` is disallowed in every robots.txt, and the
 * page rate limit covers it (nginx, every non-asset path).
 *
 * The cadence of each card is the table of `lib/card-hooks.ts`, carried on the card as `data-refresh`. This is the
 * server's half; the browser's is `lib/card-refresh/`.
 */
import { createHash } from "node:crypto";
import { isLang } from "../i18n/index.js";
import { INLINE_SCRIPTS } from "./inline-scripts.js";
import { isPlaceSlug } from "../site/places.js";
import { isStationSlug } from "../site/stations.js";
import type { Lang } from "../site/pages.js";
import type { ApiCache } from "../api/cache.js";
import { stationLiveChoice } from "../features/station/choice.js";
import { chargingFilterTail } from "./charging-filter.js";
import { articleOf, cardAnchorOf, placeRefreshSeconds, STATION_REFRESH_SECONDS, type CardOrigin } from "./card-hooks.js";
import { slugCardsFromApi } from "./place-api.js";
import { resolveStationPageFromApi } from "../features/station/resolve.js";
import { SETTINGS } from "./settings.js";

export { CARD_REFRESH_ROUTE } from "./card-hooks.js";

/** Headers of every answer: one person's card, revalidated on every ask, never indexed. */
export const CARD_REFRESH_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-cache",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * #1042 caching criterion: a station's live card with none of the person's choices is a minute's public data, kept by a
 * cache (the digest's `stationLiveCacheControl` for a value read this instant); a choice is one person's board, and a
 * place card, or a place card of a station page, stays `private, no-cache`.
 */
export const STATION_CARD_PUBLIC = `public, max-age=${String(SETTINGS.stationCardMaxAgeS)}, stale-while-revalidate=${String(SETTINGS.stationCardSwrS)}, stale-if-error=${String(SETTINGS.stationCardSieS)}`;
const isPublicCard = (origin: CardOrigin): boolean => "station" in origin && origin.area !== true && (origin.choice ?? "") === "";

/** The validator the route sends: the card's HTML hashed (`"cd-<24 hex>"`). */
const ETAG = /^"cd-[0-9a-f]{24}"$/;

/**
 * The validator a browser sends back, as the route sent it: an edge that compresses the answer (nginx's gzip) weakens
 * a strong ETag to `W/"…"` (seen on production 2.4.6, 2026-10-28), and `If-None-Match` compares weakly (RFC 9110
 * § 13.1.2), so the `W/` is dropped before the shape is checked — else every refresh was a full 200.
 */
export function validatorOf(asked: string | null): string | null {
  if (asked === null) return null;
  const v = asked.trim().replace(/^W\//u, "");
  return ETAG.test(v) ? v : null;
}

/** #1042: the station page's live cards, refreshed in place like a place card. */
const STATION_LIVE_CARDS = Object.keys(STATION_REFRESH_SECONDS);

/** The place cards a refresh may ask for (every one of the cadence table, the Ampel's too: the fuel card never, #1065). */
const isPlaceCard = (card: string): boolean => card in placeRefreshSeconds();

/** What a refresh asks: the card's origin, the card, the language, the page's own choices (a station board's filters, a charging filter). */
type CardRefreshAsk = { readonly origin: CardOrigin; readonly card: string; readonly lang: Lang; readonly params: URLSearchParams };

/**
 * A public request read, or null when it is malformed. A station card (`station=<slug>`) carries the person's choices of
 * the page it is on (`stationLiveChoice`: the board's filters, the step-free view), so a refresh keeps the filtered
 * board; a place card of a station page is `station=<slug>&area=1` (#1084); a charging card keeps its filter (#1081).
 */
export function cardRefreshAsk(params: URLSearchParams): CardRefreshAsk | null {
  const station = params.get("station");
  const card = params.get("card") ?? "";
  const lang = params.get("lang") ?? "";
  const pages = params.get("pages");
  if (!isLang(lang) || (pages !== null && (card === "ampel" || !/^(?:[1-9]|[1-9][0-9])$/u.test(pages)))) return null;
  const ev = new URLSearchParams(card === "charging" ? chargingFilterTail(params).replace(/^&/u, "") : "");
  if (station !== null && params.get("area") === "1") {
    if (!isStationSlug(station) || !isPlaceCard(card) || params.has("place")) return null;
    return { origin: { station, area: true }, card, lang, params: ev };
  }
  if (station !== null) {
    if (!isStationSlug(station) || params.has("area") || !STATION_LIVE_CARDS.includes(card) || params.has("place") || pages !== null) return null;
    const choice = stationLiveChoice(params);
    const own = new URLSearchParams(choice);
    if (own.get("access") === "1" && !own.has("stepfree")) own.set("stepfree", "1");
    return { origin: { station, ...(choice === "" ? {} : { choice }) }, card, lang, params: own };
  }
  const place = params.get("place") ?? "";
  if (!isPlaceSlug(place) || !isPlaceCard(card)) return null;
  return { origin: { place }, card, lang, params: ev };
}

type CardRefreshOptions = { readonly cache: ApiCache; /** The place index the process holds: the pages of its own a town's card links. */ readonly towns?: ApiCache; readonly timeoutMs: number; readonly now?: () => Date };

/** The card's article re-read from viafrei-api with its hooks: null for a page that no longer shows it, undefined when a read failed. */
async function refreshedCard(ask: CardRefreshAsk, o: CardRefreshOptions): Promise<string | null | undefined> {
  const { origin, card, lang } = ask;
  if ("place" in origin) {
    const ev = ask.params.toString();
    const r = await slugCardsFromApi(lang, origin.place, { cache: o.cache, ...(o.towns === undefined ? {} : { towns: o.towns }), timeoutMs: o.timeoutMs, ...(o.now === undefined ? {} : { now: o.now }), ...(ev === "" ? {} : { ev }) });
    if (r.kind === "missing") return null;
    if (r.kind !== "place") return undefined;
    return articleOf(r.place.html, cardAnchorOf("pcard-", card));
  }
  const a = await resolveStationPageFromApi(lang, origin.station, { cache: o.cache, timeoutMs: o.timeoutMs, ...(o.now === undefined ? {} : { now: o.now }) }, ask.params);
  if (a.state !== "current") return a.state === "untold" ? undefined : null;
  if (origin.area === true) return a.area.kind === "ok" ? articleOf(a.area.html, cardAnchorOf("pcard-", card)) : a.area.kind === "none" ? null : undefined;
  return articleOf(a.html, `pcard-station-${card}`);
}

/** The card's validator: its HTML hashed, so an unchanged card is a 304. */
export const cardEtagOf = (html: string): string => `"cd-${createHash("sha256").update(html).digest("hex").slice(0, 24)}"`;

/** The public route's answer: 200 with the article, 304 for an unchanged card, 404 for one no longer shown, 502 for a failed read. */
export async function cardRefreshRoute(request: Request, o: CardRefreshOptions): Promise<Response> {
  const refuse = (status: number): Response => new Response("", { status, headers: { ...CARD_REFRESH_HEADERS, "Cache-Control": "no-store" } });
  const ask = cardRefreshAsk(new URL(request.url).searchParams);
  if (ask === null) return refuse(400);
  const html = await refreshedCard(ask, o);
  if (html === null) return refuse(404);
  if (html === undefined) return refuse(502);
  const etag = cardEtagOf(html);
  const own: Record<string, string> = { ...CARD_REFRESH_HEADERS, ETag: etag, "X-Fragment-As-Of": (o.now?.() ?? new Date()).toISOString() };
  if (isPublicCard(ask.origin)) own["Cache-Control"] = STATION_CARD_PUBLIC;
  if (validatorOf(request.headers.get("if-none-match")) === etag) {
    // no body, so no type: the middleware must not take it for a page
    delete own["Content-Type"];
    return new Response(null, { status: 304, headers: own });
  }
  return new Response(html, { status: 200, headers: own });
}

/** A failed card's backoff doublings at most, and the share of automatic refreshes told to the consent island. */
const REFRESH_BACKOFF_STEPS = SETTINGS.cardRefreshBackoffSteps;
const REFRESH_EVENT_SAMPLE = SETTINGS.cardRefreshEventSample;

/** The refresh script (`lib/card-refresh/`) for a page whose cards carry their fragment address, as the build joined and minified it. */
export function cardRefreshScript(): string {
  return `(${INLINE_SCRIPTS.refresh})(${JSON.stringify({ backoff: REFRESH_BACKOFF_STEPS, sample: REFRESH_EVENT_SAMPLE })});`;
}

/** Whether a fragment carries a card that refreshes in place. */
export const carriesRefresh = (html: string): boolean => / data-card="\/fragment\/card\?/.test(html);
