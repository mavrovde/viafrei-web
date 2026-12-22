/**
 * The fuel card's on-demand refresh, from the shell's side (#564).
 *
 * The owner's rulings, 2026-10-12: "we have precached values, but if we have
 * clear request from the user from the specific location - we must use this
 * location and ask the tankerkonig, this is completely legal", widened the
 * same day to "use any known user position, browser location, IP, provided
 * address but the data must be actual and close to this location!" — so a
 * PERSON opening the home (its IP rung included) or a place page, or the
 * island loading a place they chose, saved or were located at, is the user
 * action: Tankerkönig's own API page names it "Requests on Demand – auf
 * Useraktion".
 *
 * #981 C1 (data-steward ruling 2026-10-24): the ask is made by a FRAGMENT
 * request only — the island's or the page filler's POST `/fragment/place`.
 * A document render (a place page, the home's IP rung) asks nothing: a client
 * forging a browser's navigation headers walked the place pages and turned
 * every GET into a discovery. `personAsks(…, "document")` now decides only
 * whether the rendered page carries the FILL MARKER whose POST will ask.
 *
 * This file decides only that a PERSON is asking. It never decides how much:
 * the refresh runs in the live refresher, asked through viafrei-api (the old app's 2.6.60)
 * under every guard of the one Tankerkönig port — at most ten stations per
 * call, none priced inside the 30-minute cache window (#712), the same-place window, the
 * one queue and the key-wide 60 s spacing (the only rate bound since #781) — and
 * nothing the request says can widen them.
 *
 * Never for a crawler (every hit would be a provider call and the key would be
 * banned), a prefetch or prerender, a HEAD, a request with no user agent, or a
 * fragment request without the island's `how` field — and never for a request
 * a PERSON did not make (review of #564, the provider's terms: "Regelmäßige,
 * nicht explizit vom User initiierte Requests sind zu vermeiden"):
 *   - a page render carries the fill marker only for a top-level NAVIGATION,
 *     which a browser announces with `Sec-Fetch-Mode: navigate` and
 *     `Sec-Fetch-Dest: document` (every current engine; the last to add them, in 2023). curl,
 *     a smoke test, an uptime check, our own prod round send neither and get no
 *     marker; a browser too old to send them sees the held prices with their
 *     time, never a wrong answer — and even with the marker, nothing is asked
 *     until the page's own script POSTs it (#981 C1);
 *   - the home's own automatic reload (`<meta http-equiv="refresh">`, every 20
 *     minutes) is a navigation too, so it goes to a MARKED address
 *     (`?r=auto`, `AUTO_RELOAD_URL`) and a marked render asks nothing — nor
 *     does the island on that page until the person touches the place bar (it
 *     sends `how: "held"`, the one `how` that never asks);
 *   - a fragment request asks only when the browser says it came from THIS
 *     origin's page (`Sec-Fetch-Site: same-origin`): a script run elsewhere, a
 *     curl POST, a replayed request carry no such header. What leaves this process:
 * the AREA KEY, to viafrei-api inside the cluster (the old app's 2.6.60) — never the
 * address, never a header of the visitor's. What reaches Tankerkönig: station
 * ids for a price ask; and, only where we hold fewer than three stations within
 * 5 km of the place, ONE `list.php` about the centroid of the nearest Gemeinde
 * with a 5 km radius (a public place, the same for everyone in it — never the
 * ~500 m cell or the IP point), per area at most once in five minutes. Nothing
 * about the person, ever (data-steward ruling 2026-10-12, Datenschutz
 * `#ort-tanken`).
 */
import { CRAWLER } from "../location/server.js";
import { HOME_REFRESH_URL } from "../site/pages.js";
import { isAutomationAgent } from "../site/crawlers.js";
import { claimsPriority } from "../overload/verified-class.js";
import { logLine } from "./log.js";
import { SETTINGS } from "./settings.js";

/**
 * How the island says it got the place (`how` in the POST body); `fill` is the
 * background re-read of a pending refresh. A `fill` asks the refresh again, so
 * a request the refresher lost (a restart, #712) is
 * submitted again by the next fill rather than waited for for ever.
 */
export const HOWS = ["ip", "page", "manual", "browser", "saved", "auto", "fill"] as const;
/**
 * The `how` that shows the held prices and asks nothing: the island on a page
 * the meta refresh reloaded, and a placeholder of a first render that did not
 * ask. Deliberately NOT in `HOWS`.
 */
export const HELD = "held" as const;
/** The query parameter the home's automatic reload carries (`r=auto`): a marked render asks nothing. */
export const AUTO_RELOAD_PARAM = "r";
/** The meta refresh's target: the same page, marked. Relative, so it keeps the path (`site/pages.ts`, pinned equal by a test). */
export const AUTO_RELOAD_URL = HOME_REFRESH_URL;
/** Whether a URL is the home's automatic reload. */
export function isAutoReload(url: string | URL | undefined): boolean {
  if (url === undefined) return false;
  try {
    return new URL(url, "http://x").searchParams.get(AUTO_RELOAD_PARAM) === "auto";
  } catch {
    return false;
  }
}
export type How = (typeof HOWS)[number];
export const isHow = (v: unknown): v is How => typeof v === "string" && (HOWS as readonly string[]).includes(v);

/** How long a background request (the island's POST) waits for it: just over viafrei-api's own 1 200 ms deadline for the source. */
export const FUEL_REFRESH_BG_MS = SETTINGS.fuelRefreshBgMs;

/** A POST-capable fetch, injected by the tests (never a provider: viafrei-api, stubbed). */
export type PostLike = (url: string, init: { readonly method: "POST"; readonly signal: AbortSignal; readonly headers: Record<string, string>; readonly body: string }) => Promise<{ readonly status: number; json(): Promise<unknown> }>;

/**
 * The card's note: what the refresh did, and when its request settled (epoch
 * ms). `queue` (#712): on a `pending`, where the person's request stands in the
 * refresher's queue — `position` 1 is next, `etaMs` (when one is said) about how long until it
 * is sent. The card shows it, and the page's background fill re-reads the card
 * about then, until the request settles.
 */
/** `paused` (#1221): the site door's request budget is spent; no request was made and the card is the newest prices held, said so. */
export type FuelNote = { readonly state: "refreshed" | "pending" | "paused" | "unavailable"; readonly at: number | null; readonly queue?: { readonly position: number; readonly etaMs?: number }; readonly retry?: true };

/**
 * The queue place of an answer, or undefined when it carries none we can trust. viafrei-api says `position` (1 is
 * next, 0 while it runs: no place to show) and no ETA (the old app's 2.6.60); an `etaMs`, when one is sent, is kept.
 */
function queueOf(v: unknown): FuelNote["queue"] {
  if (typeof v !== "object" || v === null) return undefined;
  const { position, etaMs } = v as { position?: unknown; etaMs?: unknown };
  // The queue is uncapped (owner 2026-10-15, "No limit"): any place a page can print, any ETA under ten days.
  if (typeof position !== "number" || !Number.isInteger(position) || position < 1 || position > 99_999) return undefined;
  if (etaMs === undefined) return { position };
  if (typeof etaMs !== "number" || !Number.isFinite(etaMs) || etaMs < 0 || etaMs > 864_000_000) return undefined;
  return { position, etaMs: Math.round(etaMs) };
}

/**
 * No lost requests, info as soon as possible (#712, owner 2026-10-15): a
 * pending card is re-read for as long as the page is open — there is NO
 * poll-count cap and no time limit. Each re-read is scheduled at the queue's
 * reported ETA plus the request's own time (`FUEL_FILL_MARGIN_MS`), at least
 * `FUEL_FILL_MIN_MS` and at most `FUEL_FILL_MAX_MS` apart, so a long queue
 * costs few requests (an hour's queue: about a dozen re-reads) and the head
 * is on the card about two seconds after it settles. At the head (position 1,
 * an ETA of 0, or a request running with no place) the re-read backs off
 * 2 → 4 → 8 s … up to `FUEL_FILL_HEAD_MAX_MS`, or the ETA when that is later.
 * The filler (`lib/fill.ts`) carries the same bounds as literals (its text runs
 * alone in the page; `test/fill.test.ts` holds them equal), and the motorway
 * layer's script has them interpolated from these names.
 */
export const FUEL_FILL_MIN_MS = SETTINGS.fuelFillMinMs;
/** The longest wait between two re-reads of a pending card, ms. */
export const FUEL_FILL_MAX_MS = SETTINGS.fuelFillMaxMs;
/** The head's back-off ceiling: one key spacing, within which the head's own request is sent. */
export const FUEL_FILL_HEAD_MAX_MS = SETTINGS.fuelFillHeadMaxMs;
/** Our own process unreachable or answering 5xx (a restart): the re-read waits this long. */
export const FUEL_FILL_RETRY_MS = SETTINGS.fuelFillRetryMs;
/**
 * `polls` only counts (a page's re-reads so far); it saturates here and limits
 * nothing. It is also the bound a request's `polls` is read inside: a larger
 * one is not a count this shell wrote, and is read as 0.
 */
export const FUEL_FILL_POLLS_SEEN = SETTINGS.fuelFillPollsSeen;
/**
 * The head's back-off steps (`head`): the delay is `FUEL_FILL_MIN_MS × 2^head`
 * up to `FUEL_FILL_HEAD_MAX_MS`, which it reaches at
 * `ceil(log2(60 000 / 2 000))` = 5 steps; a larger step changes no delay, so
 * `head` saturates here, and a request's `head` above it is not one this shell
 * wrote and is read as 0.
 */
export const FUEL_FILL_HEAD_STEPS = Math.ceil(Math.log2(FUEL_FILL_HEAD_MAX_MS / FUEL_FILL_MIN_MS));
/** Added to the queue's ETA: the request's own time to be sent and stored. */
export const FUEL_FILL_MARGIN_MS = SETTINGS.fuelFillMarginMs;

/** A request that announces itself as a prefetch or prerender — never a person's action. */
function isPrefetch(h: { get(n: string): string | null }): boolean {
  const purpose = `${h.get("sec-purpose") ?? ""} ${h.get("purpose") ?? ""} ${h.get("x-purpose") ?? ""} ${h.get("x-moz") ?? ""}`;
  return /prefetch|prerender|preview/i.test(purpose);
}

/** The modes a page script's `fetch` is sent in (#981 review B1); never `navigate`, `no-cors` or `websocket`. */
const FETCH_MODES: ReadonlySet<string> = new Set(["cors", "same-origin"]);

/** The shape of a script's fetch from this origin's page: same-origin, `Sec-Fetch-Dest: empty`, a cors or same-origin mode. */
const isScriptFetch = (h: { get(n: string): string | null }): boolean =>
  h.get("sec-fetch-site") === "same-origin" && h.get("sec-fetch-dest") === "empty" && FETCH_MODES.has(h.get("sec-fetch-mode") ?? "");

export type AskingRequest = { readonly method: string; readonly headers: { get(n: string): string | null }; readonly url?: string };

/**
 * A person's own request, not a robot, a prefetch, a HEAD, a script or an
 * automatic reload. `document`: a page render (a top-level navigation, not
 * the marked reload) — since #981 C1 it decides only whether the page carries
 * the fill marker, and the render itself asks nothing; `fragment`: the
 * island's or the filler's POST from this origin's page, the one request that
 * asks. Not a security boundary — the refresher's guards are (#981 C2's cap).
 */
export function personAsks(req: AskingRequest, kind: "document" | "fragment"): boolean {
  const h = req.headers;
  if (req.method !== "GET" && req.method !== "POST") return false;
  const ua = h.get("user-agent") ?? "";
  // #1221: a client that declares automation (Lightpanda, HeadlessChrome, …) never starts a provider request
  if (ua.trim() === "" || CRAWLER.test(ua) || isAutomationAgent(ua)) return false;
  if (isPrefetch(h)) return false;
  // #981 review B1: a fragment is a script's fetch from this origin's page — same-origin AND the shape of a fetch
  // (`Sec-Fetch-Dest: empty`, a cors or same-origin mode), so a walk replaying a navigation's headers asks nothing.
  if (kind === "fragment") return isScriptFetch(h);
  if (h.get("sec-fetch-mode") !== "navigate" || h.get("sec-fetch-dest") !== "document") return false;
  return !isAutoReload(req.url);
}

/** The fetch metadata headers a browser that knows them sends with every request. */
const FETCH_METADATA = ["sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "sec-fetch-user"] as const;

/**
 * A request `personAsks(…, "fragment")` refuses ONLY because it carries no fetch metadata at all: a GET or POST from a
 * browser's agent that is no crawler and no declared automation, no prefetch, and none of the `Sec-Fetch-*` headers.
 * Safari before 16.4 and the in-app web views of those iOS versions send none, so the page's own script looks like
 * this there. It proves nothing by itself (any plain HTTP client looks the same): a route may take it for a person's
 * only beside a guard of its own that such a client cannot pass, as the place cards' signed query is
 * (`lib/place-cards-later.ts`). A request with any of the headers present is judged by them, never here.
 */
export function asksWithoutFetchMetadata(req: AskingRequest): boolean {
  const h = req.headers;
  if (req.method !== "GET" && req.method !== "POST") return false;
  const ua = h.get("user-agent") ?? "";
  if (ua.trim() === "" || CRAWLER.test(ua) || isAutomationAgent(ua) || isPrefetch(h)) return false;
  return FETCH_METADATA.every((n) => h.get(n) === null);
}

/**
 * A fragment request from a person's page of this site: the person gate (`personAsks`: a script's same-origin fetch,
 * no crawler's or declared automation's agent, no prefetch or prerender), or the same from a browser that sends no
 * fetch metadata at all (`asksWithoutFetchMetadata`). A present header of another value is neither. The gate of the
 * fuel fragments, so a program passes no more easily here than there. It starts no provider request: the fuel
 * refresh keeps `fragmentAsks`.
 */
export function asksFromPage(req: AskingRequest): boolean {
  return personAsks(req, "fragment") || asksWithoutFetchMetadata(req);
}

/** What PageSpeed Insights and Lighthouse name themselves: Google and we measure the pages with them. */
const LIGHTHOUSE = /chrome-lighthouse/i;

/**
 * The script of a page of this site in an approved agent's browser: a search engine's renderer, an AI assistant's, or
 * PageSpeed Insights and Lighthouse, by the agent's own word. It opens the place cards alone, never the fuel fragments
 * (`personAsks`, the data steward's rule) and no provider request. The word is not proved, and needs no proof here: the
 * shape asked for is the one a person's script has, so a client gains nothing by naming a crawler. A request without
 * that shape is judged by its verified class (`lib/fragment-ask.ts`).
 */
export function approvedAgentAsks(req: AskingRequest): boolean {
  const ua = req.headers.get("user-agent") ?? "";
  if (req.method !== "GET" && req.method !== "POST") return false;
  return (LIGHTHOUSE.test(ua) || claimsPriority(null, ua)) && !isPrefetch(req.headers) && isScriptFetch(req.headers);
}

/** The island's fragment request: a person on this origin's page AND one of the known ways a place was obtained (never `held`). */
export function fragmentAsks(req: AskingRequest, how: unknown): boolean {
  return isHow(how) && personAsks(req, "fragment");
}

/** the old app's 2.6.60: the live source viafrei-api records a fuel refresh for (the live refresher's `fuel-prices-de`). */
export const FUEL_REFRESH_SOURCE = "fuel-prices-de";
/** the old app's 2.6.60: where viafrei-api takes a refresh request (`POST`, one of ViaFrei's own keys). */
export const REFRESH_PATH = "/v1/refreshes";

/** Where a refresh is asked (the old app's 2.6.60): viafrei-api's origin and the site's own key, both from the web Secret. */
export type RefreshTarget = { readonly url: string; readonly key: string };

/** the live refresher's refusals for a spent budget (its `REASONS.budget` and `REASONS.cap`): the card says "paused" (#1221). */
export const BUDGET_REASONS = ["the provider's request budget is spent", "the daily cap is reached"] as const;

/** An ISO instant as epoch ms, or null. */
const msOf = (v: unknown): number | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};

/**
 * Ask for a refresh of the prices around `at` (the old app's 2.6.60: viafrei-api's `POST /v1/refreshes`, which the live refresher
 * serves under the one Tankerkönig key's guards — the guards the old MCP process held until 2.6.60). Null when no refresh is
 * configured (no VIAFREI_API_URL/VIAFREI_API_KEY — a laptop), when the key is not one (400), or when the answer is
 * not recognisably viafrei-api's. A deadline that passes is `pending`: the refresh runs on and stores its rows.
 */
export async function askRefresh(at: string, o: { readonly url: RefreshTarget | undefined; readonly timeoutMs: number; readonly fetchImpl?: PostLike; readonly snap?: boolean; readonly anchor?: boolean }): Promise<FuelNote | null> {
  if (o.url === undefined) return null;
  const fetchImpl: PostLike = o.fetchImpl ?? ((u, init) => fetch(u, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), o.timeoutMs);
  try {
    // `snap`: the page answers this point as its Gemeinde, so the refresh is asked around the same centroid (#564 review).
    // `anchor` (#775 W3): the point is a motorway page's public anchor, and a wide refresh is sent about it as it is.
    const subject = o.snap === true ? { at, snap: true } : o.anchor === true ? { at, anchor: true } : { at };
    const res = await fetchImpl(`${o.url.url}${REFRESH_PATH}`, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${o.url.key}` },
      body: JSON.stringify({ source: FUEL_REFRESH_SOURCE, subject }),
    });
    // 400: not a key the source admits; 404: the source switched off (feature-disabled) — final, no refresh.
    if (res.status === 400) return null;
    if (res.status === 404) return { state: "unavailable", at: null };
    // 2.6.60 review B3: 401/403 is viafrei-api refusing the site's own key (unset, revoked, or not allowed this
    // source). No re-read can change that, so it is final, and it is said: the status is logged, never the key.
    if (res.status === 401 || res.status === 403) {
      logLine(50, { kind: "fuel_refresh", key: REFRESH_PATH, status: res.status }, "viafrei-api refused the site's key for a fuel refresh");
      return { state: "unavailable", at: null };
    }
    // #712, no lost requests: any other answer (a restart, a 5xx, a 429) is NOT the provider's verdict — the card
    // stays pending and the next re-read asks again. 201: settled; 202: still open.
    if (res.status !== 201 && res.status !== 202) return { state: "pending", at: null, retry: true };
    const body = (await res.json()) as { data?: { state?: unknown; settledAt?: unknown; queue?: unknown; reason?: unknown } };
    const v = body.data ?? {};
    switch (v.state) {
      case "refreshed":
        return { state: "refreshed", at: msOf(v.settledAt) };
      case "pending": {
        const q = queueOf(v.queue);
        return q === undefined ? { state: "pending", at: null } : { state: "pending", at: null, queue: q };
      }
      case "none_due":
        // Every nearby price is inside the cache window (#712, 30 min): nothing to say, nothing to re-read.
        return null;
      case "refused":
        // #1221 (owner 2026-11-08: "if the limit is over we must show the last available data"): a spent request
        // budget or daily cap is said as such; any other refusal (no key, an area not covered) is final.
        return typeof v.reason === "string" && (BUDGET_REASONS as readonly string[]).includes(v.reason) ? { state: "paused", at: null } : { state: "unavailable", at: null };
      case "failed":
        // The provider's error after the refresher's retry: final.
        return { state: "unavailable", at: null };
      default:
        return null;
    }
  } catch (err) {
    // A deadline that passed, or viafrei-api unreachable (a restart): still pending, never "unavailable" —
    // the next re-read submits again (#712, no lost requests).
    return err instanceof Error && err.name === "AbortError" ? { state: "pending", at: null } : { state: "pending", at: null, retry: true };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A request's `polls` or `head` counter, read inside its bound (`max`): a whole
 * number from 0 to `max`, anything else 0 — not a count this shell wrote.
 */
export function fillCounter(v: unknown, max: number): number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : 0;
}

/**
 * THE FILL RULE (#712, the queue): what the cards are wrapped to be filled
 * with next, or null when nothing will fill them again.
 *
 * A pending refresh — the request runs, or waits its turn in the refresher's queue —
 * is re-read by `fill` about when the queue said it is sent (its ETA and a
 * margin, clamped to `FUEL_FILL_MIN_MS`…`FUEL_FILL_MAX_MS`), and again for as
 * long as it is still pending — for as long as the page is open, with no cap
 * (owner 2026-10-15: no lost requests). Only the refresher's own verdict
 * ends it: `refreshed`, or `failed`/`refused` (said "unavailable"). Every
 * `fill` asks the refresh again: an entry the refresher still holds is
 * joined (its waiters, no second request), and one a restart lost is
 * submitted again.
 */
export function fillOf(fuel: FuelNote | null, how: unknown, polls = 0, head = 0): { readonly how: "fill"; readonly delayMs?: number; readonly polls: number; readonly head: number } | null {
  if (fuel === null || fuel.state !== "pending") return null;
  const next = how === "fill" ? Math.min(polls + 1, FUEL_FILL_POLLS_SEEN) : 1;
  // Our own process did not answer: no ETA to go by, a slow retry (the next fill submits again).
  if (fuel.retry === true) return { how: "fill", delayMs: FUEL_FILL_RETRY_MS, polls: next, head: 0 };
  const eta = fuel.queue?.etaMs;
  // The first fill of a render with no queue place re-reads at once (the request runs; the filler waits on it).
  if (eta === undefined && how !== "fill") return { how: "fill", polls: next, head: 1 };
  const atEta = (eta ?? 0) + FUEL_FILL_MARGIN_MS;
  const atHead = fuel.queue === undefined || fuel.queue.position <= 1 || (eta ?? 0) <= 0;
  if (!atHead) return { how: "fill", delayMs: Math.min(FUEL_FILL_MAX_MS, Math.max(FUEL_FILL_MIN_MS, atEta)), polls: next, head: 0 };
  // The head: 2 → 4 → 8 s … while it is still pending, never before its ETA.
  const h = how === "fill" ? Math.min(Math.max(0, head), FUEL_FILL_HEAD_STEPS) : 0;
  const backoff = Math.min(FUEL_FILL_HEAD_MAX_MS, FUEL_FILL_MIN_MS * 2 ** h);
  return { how: "fill", delayMs: Math.min(FUEL_FILL_MAX_MS, Math.max(FUEL_FILL_MIN_MS, atEta, backoff)), polls: next, head: Math.min(h + 1, FUEL_FILL_HEAD_STEPS) };
}

/** The digest's query parameters for a note: `&fuel=…` and, after a stored refresh, `&fuelAt=…`. */
export function fuelQuery(n: FuelNote | null): string {
  if (n === null) return "";
  // the digest takes the place and the ETA together; a place with no ETA (viafrei-api sends none, the old app's 2.6.60) is the plain pending note
  const q = n.state === "pending" && n.queue?.etaMs !== undefined ? `&fuelPos=${String(n.queue.position)}&fuelEta=${String(Math.ceil(n.queue.etaMs / 1000))}` : "";
  return `&fuel=${n.state}${n.state === "refreshed" && n.at !== null ? `&fuelAt=${String(n.at)}` : ""}${q}`;
}
